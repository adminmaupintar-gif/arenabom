import { Room, Client } from 'colyseus';
import {
  ArenaRoomState,
  PlayerSchema,
  ProjectileSchema,
  FirePuddleSchema,
  PlayerSchemaType,
  ProjectileSchemaType,
  FirePuddleSchemaType,
} from './schema.ts';
import { WEAPONS } from '../../shared/weapons.ts';
import {
  ARENA_BOUNDS,
  GAME_CONSTANTS,
  SPAWN_POINTS,
  checkArenaCollision,
  isPointInGrassPatch,
} from '../../shared/arena.ts';
import { reflectVector2D, distance2D } from '../../shared/math.ts';
import { playerStorage } from '../storage.ts';
import { roomRegistry } from '../roomRegistry.ts';
import { WeaponType } from '../../shared/types.ts';

interface JoinOptions {
  deviceId: string;
  name: string;
  characterId: string;
  colorVariant: number;
  selectedWeapon: WeaponType;
}

interface PlayerCooldown {
  lastAttackTime: number;
  lastBurnTickTime: number;
  lastMudTickTime: number;
  freezeImmunityTimer: number;
  grassRevealUntil: number;
  lastInputAt: number;
  spawnX: number;
  spawnZ: number;
}

export class ArenaRoom extends Room<any> {
  maxClients = GAME_CONSTANTS.MAX_PLAYERS_PER_ROOM;

  private playerCooldowns: Map<string, PlayerCooldown> = new Map();
  private gracefulLeaves: Set<string> = new Set();
  private projectileIdCounter = 1;
  private puddleIdCounter = 1;
  private botIdCounter = 1;
  private emptyGraceTimeout: ReturnType<typeof setTimeout> | null = null;
  private roomCode = 'PUBLIK';
  private isPrivateRoom = false;

  async onCreate(options: any) {
    const state = new ArenaRoomState();
    this.isPrivateRoom = Boolean(options?.isPrivate);
    this.roomCode =
      typeof options?.roomCode === 'string' && options.roomCode.trim()
        ? options.roomCode.trim().toUpperCase()
        : 'PUBLIK';

    state.roomCode = this.roomCode;
    state.isPrivate = this.isPrivateRoom;
    this.setState(state);

    if (this.isPrivateRoom) {
      await this.setMatchmaking({
        private: true,
        metadata: {
          roomCode: this.roomCode,
          isPrivate: true,
          hostName: options?.hostName || 'Host',
        },
      });
      // Tahan room privat selama maksimal 5 menit agar host sempat memilih karakter & senjata
      this.autoDispose = false;
      this.emptyGraceTimeout = setTimeout(() => {
        if (this.clients.length === 0) {
          this.disconnect().catch(() => {});
        }
      }, 5 * 60 * 1000);
    } else {
      await this.setMatchmaking({
        private: false,
        metadata: {
          roomCode: 'PUBLIK',
          isPrivate: false,
        },
      });
    }

    // 25 Hz Authoritative Simulation Loop (40ms per tick)
    this.setSimulationInterval((deltaTime) => this.update(deltaTime), 1000 / 25);

    // Registrasi pesan dari klien
    this.onMessage('input', (client, input: any) => {
      this.handlePlayerInput(client.sessionId, input);
    });

    this.onMessage('emoji', (client, data: { emoji: string }) => {
      const player = this.state.players.get(client.sessionId);
      if (player && data.emoji) {
        player.activeEmoji = data.emoji;
        player.emojiTimer = 3.0; // Muncul 3 detik
      }
    });

    this.onMessage('ping', (client, timestamp: number) => {
      client.send('pong', timestamp);
    });

    this.onMessage('graceful_leave', (client) => {
      this.gracefulLeaves.add(client.sessionId);
    });

    // Sinkronkan jumlah bot awal sesuai tipe room (Privat = 1 bot, Publik = dinamis hingga 4 bot)
    this.syncBotsForRoom();

    console.log(
      `[ArenaRoom] Ruangan dibuat ID=${this.roomId} Kode=${this.roomCode} Privat=${this.isPrivateRoom}`
    );
  }

  onJoin(client: Client, options: JoinOptions) {
    if (this.emptyGraceTimeout) {
      clearTimeout(this.emptyGraceTimeout);
      this.emptyGraceTimeout = null;
    }
    // Setelah ada pemain masuk, biarkan autoDispose aktif normal saat semua pemain keluar
    this.autoDispose = true;

    const deviceId = options.deviceId || client.sessionId;
    // Ambil data profil tersimpan dari server agar anak tidak bisa curang
    const profile = playerStorage.getOrCreateProfile(
      deviceId,
      options.name || 'Jagoan',
      options.characterId || 'budi_petualang',
      options.colorVariant ?? 0,
      options.selectedWeapon || 'bom'
    );

    const spawn = this.getFarthestSpawnPoint(client.sessionId);

    const player = new PlayerSchema();
    player.id = client.sessionId;
    player.deviceId = deviceId;
    player.name = profile.nickname || 'Jagoan';
    player.characterId = profile.characterId || 'budi_petualang';
    player.colorVariant = profile.colorVariant || 0;
    player.x = spawn.x;
    player.z = spawn.z;
    player.rotation = 0;
    player.vx = 0;
    player.vz = 0;
    player.maxHp = GAME_CONSTANTS.MAX_HP;
    player.lives = profile.lives;
    player.selectedWeapon = profile.selectedWeapon || 'bom';
    player.kills = profile.kills || 0;
    player.ping = 25;
    player.isBot = false;
    player.isHiddenInGrass = false;

    // Jika nyawa 0 saat masuk: pemain masuk dalam mode penonton (harus isi potion)
    if (profile.lives <= 0) {
      player.hp = 0;
      player.isDead = true;
      player.isShielded = false;
      player.shieldTimer = 0;
      player.shieldActivated = false;
    } else {
      player.hp = GAME_CONSTANTS.MAX_HP;
      player.isDead = false;
      player.isShielded = true;
      player.shieldTimer = GAME_CONSTANTS.RESPAWN_SHIELD_SECONDS; // 2 detik kebal setelah mulai gerak
      player.shieldActivated = false;
    }

    this.state.players.set(client.sessionId, player);
    this.playerCooldowns.set(client.sessionId, {
      lastAttackTime: 0,
      lastBurnTickTime: 0,
      lastMudTickTime: 0,
      freezeImmunityTimer: 0,
      grassRevealUntil: 0,
      lastInputAt: Date.now(),
      spawnX: spawn.x,
      spawnZ: spawn.z,
    });

    // Sesuaikan jumlah bot: di arena publik, pemain asli menggantikan bot!
    this.syncBotsForRoom();

    console.log(
      `[ArenaRoom] Pemain bergabung: ${player.name} (${client.sessionId}) di ${this.roomCode}, Nyawa: ${player.lives}`
    );
  }

  async onLeave(client: Client, code?: number) {
    const player = this.state.players.get(client.sessionId);
    const isIntentional = this.gracefulLeaves.has(client.sessionId) || code === 1000 || code === 4000;
    this.gracefulLeaves.delete(client.sessionId);

    if (player && !isIntentional) {
      // Sinyal terputus mendadak: beri waktu 15 detik agar pemain bisa tersambung ulang tanpa kehilangan posisi/skor
      try {
        player.vx = 0;
        player.vz = 0;
        await this.allowReconnection(client, 15);
        console.log(`[ArenaRoom] Pemain tersambung kembali: ${player.name}`);
        return;
      } catch {
        // Timeout reconnection -> bersihkan pemain
      }
    }

    if (player) {
      playerStorage.setLives(player.deviceId, player.lives);
      this.state.players.delete(client.sessionId);
      this.playerCooldowns.delete(client.sessionId);
      this.syncBotsForRoom();
      console.log(`[ArenaRoom] Pemain keluar: ${player.name}`);
    }
  }

  onDispose() {
    if (this.emptyGraceTimeout) {
      clearTimeout(this.emptyGraceTimeout);
      this.emptyGraceTimeout = null;
    }
    roomRegistry.unregisterByRoomId(this.roomId);
    console.log(`[ArenaRoom] Ruangan ditutup: ${this.roomId} (${this.roomCode})`);
  }

  private handlePlayerInput(sessionId: string, input: any) {
    const player = this.state.players.get(sessionId);
    if (!player || player.isDead) return;

    // 1. Jika sedang beku, pemain TIDAK bisa bergerak dan TIDAK bisa menyerang
    if (player.statusEffect === 'frozen') {
      player.vx = 0;
      player.vz = 0;
      return;
    }

    const now = Date.now();
    const cooldownData = this.playerCooldowns.get(sessionId) || {
      lastAttackTime: 0,
      lastBurnTickTime: 0,
      lastMudTickTime: 0,
      freezeImmunityTimer: 0,
      grassRevealUntil: 0,
      lastInputAt: now,
      spawnX: player.x,
      spawnZ: player.z,
    };
    cooldownData.lastInputAt = now;
    if (typeof input.seq === 'number' && input.seq > player.lastProcessedSeq) {
      player.lastProcessedSeq = input.seq;
    }

    // 2. Kecepatan gerak (cek efek lumpur/slow)
    let speed = GAME_CONSTANTS.PLAYER_SPEED;
    if (player.statusEffect === 'slowed') {
      speed = GAME_CONSTANTS.PLAYER_SLOW_SPEED;
    }

    // Input arah gerak
    const mx = Number(input.moveX) || 0;
    const mz = Number(input.moveZ) || 0;
    const mag = Math.hypot(mx, mz);

    const rawAim = Number(input.aimAngle);
    const hasValidAim = Number.isFinite(rawAim);

    if (mag > 0.05) {
      const normX = mx / Math.max(1, mag);
      const normZ = mz / Math.max(1, mag);
      player.vx = normX * speed;
      player.vz = normZ * speed;
      player.rotation = hasValidAim ? rawAim : Math.atan2(normX, normZ);
      if (player.isShielded && !player.shieldActivated) {
        player.shieldActivated = true;
      }
    } else {
      player.vx = 0;
      player.vz = 0;
      if (hasValidAim) {
        player.rotation = rawAim;
      }
    }

    this.playerCooldowns.set(sessionId, cooldownData);

    // 3. Serangan sambil tetap bergerak bebas (melempar senjata dari dalam rumput menampakkan diri sejenak)
    if (input.attack && player.lives > 0) {
      const weapon = WEAPONS[player.selectedWeapon as WeaponType] || WEAPONS.bom;
      const cooldownMs = weapon.cooldown * 1000;

      if (now - cooldownData.lastAttackTime >= cooldownMs) {
        cooldownData.lastAttackTime = now;
        cooldownData.grassRevealUntil = now + GAME_CONSTANTS.GRASS_REVEAL_SECONDS * 1000;
        this.playerCooldowns.set(sessionId, cooldownData);

        const aim = hasValidAim ? rawAim : player.rotation;
        this.spawnProjectile(sessionId, player.selectedWeapon as WeaponType, player.x, player.z, aim);
      }
    }
  }

  public spawnProjectile(
    shooterId: string,
    weaponType: WeaponType,
    startX: number,
    startZ: number,
    aimAngle: number
  ) {
    const weapon = WEAPONS[weaponType] || WEAPONS.bom;
    const proj = new ProjectileSchema();
    proj.id = `proj_${this.projectileIdCounter++}`;
    proj.shooterId = shooterId;
    proj.weaponType = weaponType;
    proj.x = startX + Math.sin(aimAngle) * 1.5;
    proj.y = 1.2;
    proj.z = startZ + Math.cos(aimAngle) * 1.5;

    // Kecepatan
    const spd = weapon.kecepatan;
    proj.vx = Math.sin(aimAngle) * spd;
    proj.vz = Math.cos(aimAngle) * spd;

    // Bom dilempar dengan lintasan melengkung parabola (vy awal positif)
    if (weaponType === 'bom') {
      proj.vy = 9.2;
      proj.lifetime = 2.6;
    } else {
      proj.vy = 0;
      proj.lifetime = weapon.jarakMaksimal / weapon.kecepatan;
    }

    proj.hasBounced = false;
    proj.bounceCount = 0;
    proj.createdAt = Date.now();

    this.state.projectiles.set(proj.id, proj);
  }

  private update(deltaTime: number) {
    const dt = deltaTime / 1000;
    const now = Date.now();
    this.state.serverTime = now;

    // 1. Update Pemain
    this.state.players.forEach((player: PlayerSchemaType, sessionId: string) => {
      // Update timer emoji
      if (player.emojiTimer > 0) {
        player.emojiTimer -= dt;
        if (player.emojiTimer <= 0) player.activeEmoji = '';
      }

      const cooldownData = this.playerCooldowns.get(sessionId);

      // Update timer kebal (shield): hitungan mundur 2 detik BARU dimulai setelah pemain bergerak atau berpindah tempat!
      if (player.isShielded) {
        if (!player.shieldActivated) {
          const movedFromSpawn = cooldownData
            ? distance2D(player.x, player.z, cooldownData.spawnX, cooldownData.spawnZ) > 0.25
            : false;
          const isMovingNow = Math.hypot(player.vx, player.vz) > 0.2;
          if (movedFromSpawn || isMovingNow) {
            player.shieldActivated = true;
          }
        }
        if (player.shieldActivated) {
          player.shieldTimer -= dt;
          if (player.shieldTimer <= 0) {
            player.isShielded = false;
            player.shieldTimer = 0;
            player.shieldActivated = false;
          }
        }
      }

      // Update efek status (beku, terbakar, lumpur)
      if (cooldownData && cooldownData.freezeImmunityTimer > 0) {
        cooldownData.freezeImmunityTimer -= dt;
      }

      if (player.statusEffectTimer > 0) {
        player.statusEffectTimer -= dt;

        // Efek bakar: damage berkala sampai batas darah tertentu (20 HP)
        if (player.statusEffect === 'burning') {
          if (player.hp <= GAME_CONSTANTS.BURN_MIN_HP_FLOOR) {
            player.statusEffect = 'none';
            player.statusEffectTimer = 0;
          } else if (cooldownData && now - cooldownData.lastBurnTickTime >= 1000) {
            cooldownData.lastBurnTickTime = now;
            const burnDmg = Math.min(8, player.hp - GAME_CONSTANTS.BURN_MIN_HP_FLOOR);
            if (burnDmg > 0) {
              this.applyDamage(player, burnDmg, 'api', null);
            }
            if (player.hp <= GAME_CONSTANTS.BURN_MIN_HP_FLOOR) {
              player.statusEffect = 'none';
              player.statusEffectTimer = 0;
            }
          }
        }

        if (player.statusEffectTimer <= 0) {
          // Jika baru saja cair dari beku, beri kekebalan beku selama 3 detik
          if (player.statusEffect === 'frozen' && cooldownData) {
            cooldownData.freezeImmunityTimer = GAME_CONSTANTS.FREEZE_IMMUNITY_SECONDS;
          }
          player.statusEffect = 'none';
          player.statusEffectTimer = 0;
        }
      }

      // Gerak pemain dengan toleransi jeda sinyal hingga 350ms + deteksi tabrakan dinding
      if (!player.isDead && player.statusEffect !== 'frozen') {
        if (!player.isBot && cooldownData && now - cooldownData.lastInputAt > 350) {
          player.vx *= 0.6;
          player.vz *= 0.6;
          if (Math.hypot(player.vx, player.vz) < 0.25) {
            player.vx = 0;
            player.vz = 0;
          }
        }

        const nextX = player.x + player.vx * dt;
        const nextZ = player.z + player.vz * dt;

        const col = checkArenaCollision(nextX, nextZ, GAME_CONSTANTS.PLAYER_RADIUS);
        if (!col.collided) {
          player.x = nextX;
          player.z = nextZ;
        } else {
          // Meluncur di sepanjang permukaan dinding jika ada sudut gerak
          player.x = nextX + col.normalX * col.penetration;
          player.z = nextZ + col.normalZ * col.penetration;
        }
      }

      // Status bersembunyi di semak rumput tinggi
      const revealUntil = cooldownData?.grassRevealUntil ?? 0;
      player.isHiddenInGrass =
        !player.isDead &&
        player.statusEffect !== 'burning' &&
        now > revealUntil &&
        isPointInGrassPatch(player.x, player.z) !== null;

      // Update bot behavior jika bot
      if (player.isBot && !player.isDead) {
        this.updateBot(player, sessionId, dt);
      }
    });

    // 2. Update Genangan Api & Lumpur Hisap (Fire & Mud Puddles)
    const expiredPuddles: string[] = [];
    this.state.firePuddles.forEach((puddle: FirePuddleSchemaType, id: string) => {
      if (now > puddle.expiresAt) {
        expiredPuddles.push(id);
        return;
      }

      this.state.players.forEach((player: PlayerSchemaType, pid: string) => {
        if (player.isDead || player.isShielded) return;
        if (puddle.ownerId && puddle.ownerId === pid) return;
        const dist = distance2D(player.x, player.z, puddle.x, puddle.z);
        if (dist <= puddle.radius + GAME_CONSTANTS.PLAYER_RADIUS) {
          if (puddle.puddleType === 'mud') {
            // Lumpur Hisap: memperlambat gerak & menguras sedikit nyawa (HP) berkala
            if (player.statusEffect !== 'frozen') {
              player.statusEffect = 'slowed';
              player.statusEffectTimer = Math.max(player.statusEffectTimer, 1.0);
            }
            const cd = this.playerCooldowns.get(pid);
            if (cd && now - cd.lastMudTickTime >= GAME_CONSTANTS.MUD_PUDDLE_TICK_MS) {
              cd.lastMudTickTime = now;
              this.applyDamage(player, GAME_CONSTANTS.MUD_PUDDLE_DAMAGE, 'lumpur', puddle.ownerId || null);
            }
          } else {
            // Genangan Api: membakar sampai batas HP tertentu
            if (
              player.hp > GAME_CONSTANTS.BURN_MIN_HP_FLOOR &&
              player.statusEffect !== 'frozen' &&
              player.statusEffect !== 'burning'
            ) {
              player.statusEffect = 'burning';
              player.statusEffectTimer = 3.5;
            }
          }
        }
      });
    });
    for (const id of expiredPuddles) {
      this.state.firePuddles.delete(id);
    }

    // 3. Update Proyektil Senjata
    const deadProjectiles: string[] = [];

    this.state.projectiles.forEach((proj: ProjectileSchemaType, id: string) => {
      proj.lifetime -= dt;
      if (proj.lifetime <= 0) {
        this.onProjectileExpire(proj);
        deadProjectiles.push(id);
        return;
      }

      // Update posisi
      proj.x += proj.vx * dt;
      proj.z += proj.vz * dt;

      // Parabola untuk Bom
      if (proj.weaponType === 'bom') {
        proj.vy -= 11.0 * dt; // Gravitasi agar melayang jelas & bisa dihindari
        proj.y += proj.vy * dt;

        // Bom menyentuh tanah -> MELEDAK LANGSUNG!
        if (proj.y <= 0.4) {
          this.explodeBomb(proj);
          deadProjectiles.push(id);
          return;
        }
      }

      // Cek tabrakan proyektil dengan dinding dan rintangan arena
      const col = checkArenaCollision(proj.x, proj.z, GAME_CONSTANTS.PROJECTILE_OBSTACLE_RADIUS);
      if (col.collided) {
        if (proj.weaponType === 'batu') {
          // Senjata BATU: MEMANTUL HINGGA 3 KALI saat mengenai tembok tebing/rintangan!
          const maxBounces = GAME_CONSTANTS.STONE_MAX_BOUNCES || 3;
          if ((proj.bounceCount || 0) < maxBounces) {
            const reflected = reflectVector2D(proj.vx, proj.vz, col.normalX, col.normalZ);
            proj.vx = reflected.vx;
            proj.vz = reflected.vz;
            proj.bounceCount = (proj.bounceCount || 0) + 1;
            proj.hasBounced = true;
            // Geser keluar dari permukaan dinding agar tidak menempel
            const pushOut = Math.max(0.7, col.penetration + 0.6);
            proj.x += col.normalX * pushOut;
            proj.z += col.normalZ * pushOut;
            this.broadcast('rock_bounce', {
              x: proj.x,
              z: proj.z,
              bounceCount: proj.bounceCount,
            });
          } else {
            // Sudah memantul 3 kali -> benturan ke-4 menghilang
            deadProjectiles.push(id);
            return;
          }
        } else if (proj.weaponType === 'bom') {
          // Bom menabrak dinding -> langsung meledak!
          this.explodeBomb(proj);
          deadProjectiles.push(id);
          return;
        } else if (proj.weaponType === 'api') {
          // Api menabrak dinding -> ciptakan genangan api di titik benturan
          this.createPuddle('fire', proj.x, proj.z, proj.shooterId);
          deadProjectiles.push(id);
          return;
        } else if (proj.weaponType === 'lumpur') {
          // Lumpur menabrak dinding -> pecah menjadi genangan lumpur hisap
          this.createPuddle('mud', proj.x, proj.z, proj.shooterId);
          deadProjectiles.push(id);
          return;
        } else {
          // Kristal es / petir menyentuh dinding -> hancur
          deadProjectiles.push(id);
          return;
        }
      }

      // Cek tabrakan proyektil dengan pemain lain (hitbox besar sesuai ukuran senjata)
      let hitPlayer = false;
      this.state.players.forEach((player: PlayerSchemaType, targetSessionId: string) => {
        if (hitPlayer) return;
        // Tidak melukai penembak sendiri atau pemain mati/kebal
        if (targetSessionId === proj.shooterId || player.isDead || player.isShielded) return;

        const dist = distance2D(proj.x, proj.z, player.x, player.z);
        if (dist <= GAME_CONSTANTS.PLAYER_RADIUS + GAME_CONSTANTS.PROJECTILE_HIT_RADIUS_BONUS) {
          hitPlayer = true;
          this.handleProjectileHitPlayer(proj, player, targetSessionId);
          deadProjectiles.push(id);
        }
      });
    });

    for (const id of deadProjectiles) {
      this.state.projectiles.delete(id);
    }
  }

  private onProjectileExpire(proj: ProjectileSchemaType) {
    if (proj.weaponType === 'bom') {
      this.explodeBomb(proj);
    } else if (proj.weaponType === 'api') {
      this.createPuddle('fire', proj.x, proj.z, proj.shooterId);
    } else if (proj.weaponType === 'lumpur') {
      this.createPuddle('mud', proj.x, proj.z, proj.shooterId);
    }
  }

  private explodeBomb(proj: ProjectileSchemaType) {
    const radius = WEAPONS.bom.radiusEfek || 6.2;
    const baseDamage = WEAPONS.bom.damage;

    // Siarkan efek ledakan blocky ke seluruh klien
    this.broadcast('bomb_explode', {
      x: proj.x,
      z: proj.z,
      radius,
    });

    // Damage area lebih kecil namun jangkauan luas & dorongan (knockback) aman dari tembok
    this.state.players.forEach((player: PlayerSchemaType) => {
      if (player.isDead || player.isShielded) return;
      const dist = distance2D(proj.x, proj.z, player.x, player.z);
      if (dist <= radius) {
        const factor = 1 - (dist / radius) * 0.35;
        const damage = Math.round(baseDamage * factor);

        if (dist > 0.1) {
          const knockX = player.x + ((player.x - proj.x) / dist) * 3.2;
          const knockZ = player.z + ((player.z - proj.z) / dist) * 3.2;
          const kCol = checkArenaCollision(knockX, knockZ, GAME_CONSTANTS.PLAYER_RADIUS);
          player.x = kCol.collided ? knockX + kCol.normalX * kCol.penetration : knockX;
          player.z = kCol.collided ? knockZ + kCol.normalZ * kCol.penetration : knockZ;
        }

        this.applyDamage(player, damage, 'bom', proj.shooterId);
      }
    });
  }

  private createPuddle(type: 'fire' | 'mud', x: number, z: number, ownerId: string) {
    const puddle = new FirePuddleSchema();
    puddle.id = `puddle_${this.puddleIdCounter++}`;
    puddle.x = x;
    puddle.z = z;
    puddle.puddleType = type;
    puddle.ownerId = ownerId || '';
    puddle.radius =
      type === 'mud' ? GAME_CONSTANTS.MUD_PUDDLE_RADIUS : GAME_CONSTANTS.FIRE_PUDDLE_RADIUS;
    puddle.expiresAt =
      Date.now() +
      (type === 'mud'
        ? GAME_CONSTANTS.MUD_PUDDLE_DURATION_MS
        : GAME_CONSTANTS.FIRE_PUDDLE_DURATION_MS);
    this.state.firePuddles.set(puddle.id, puddle);
  }

  private handleProjectileHitPlayer(
    proj: ProjectileSchemaType,
    target: PlayerSchemaType,
    targetSessionId: string
  ) {
    const weapon = WEAPONS[proj.weaponType as WeaponType] || WEAPONS.bom;

    if (proj.weaponType === 'bom') {
      this.explodeBomb(proj);
      return;
    }

    // 1. Efek ES (Beku 2.5s jika target tidak kebal beku)
    if (proj.weaponType === 'es') {
      const cooldownData = this.playerCooldowns.get(targetSessionId);
      if (!cooldownData || cooldownData.freezeImmunityTimer <= 0) {
        target.statusEffect = 'frozen';
        target.statusEffectTimer = weapon.durasiEfek || 2.5;
        this.broadcast('status_effect', {
          targetId: targetSessionId,
          type: 'frozen',
          duration: target.statusEffectTimer,
        });
      }
    }

    // 2. Efek API (Terbakar hingga batas darah 20 HP & buat genangan api)
    if (proj.weaponType === 'api') {
      if (target.hp - weapon.damage > GAME_CONSTANTS.BURN_MIN_HP_FLOOR) {
        target.statusEffect = 'burning';
        target.statusEffectTimer = weapon.durasiEfek || 4.0;
        this.broadcast('status_effect', {
          targetId: targetSessionId,
          type: 'burning',
          duration: target.statusEffectTimer,
        });
      }
      this.createPuddle('fire', target.x, target.z, proj.shooterId);
    }

    // 3. Efek LUMPUR (Pecah di tanah menjadi lumpur hisap & memperlambat lawan)
    if (proj.weaponType === 'lumpur') {
      target.statusEffect = 'slowed';
      target.statusEffectTimer = weapon.durasiEfek || 2.5;
      this.createPuddle('mud', target.x, target.z, proj.shooterId);
      this.broadcast('status_effect', {
        targetId: targetSessionId,
        type: 'slowed',
        duration: target.statusEffectTimer,
      });
    }

    // 4. Efek BATU (Knockback dorongan aman dari tembok)
    if (proj.weaponType === 'batu') {
      const len = Math.hypot(proj.vx, proj.vz);
      if (len > 0.1) {
        const knockX = target.x + (proj.vx / len) * 2.8;
        const knockZ = target.z + (proj.vz / len) * 2.8;
        const kCol = checkArenaCollision(knockX, knockZ, GAME_CONSTANTS.PLAYER_RADIUS);
        target.x = kCol.collided ? knockX + kCol.normalX * kCol.penetration : knockX;
        target.z = kCol.collided ? knockZ + kCol.normalZ * kCol.penetration : knockZ;
      }
    }

    // Terapkan damage utama
    this.applyDamage(target, weapon.damage, proj.weaponType as WeaponType, proj.shooterId);
  }

  private applyDamage(
    target: PlayerSchemaType,
    damage: number,
    weaponType: WeaponType | string,
    shooterId: string | null
  ) {
    if (target.isDead || target.isShielded) return;

    target.hp = Math.max(0, target.hp - damage);

    // Siarkan angka damage melayang
    this.broadcast('floating_damage', {
      targetId: target.id,
      damage,
      x: target.x,
      y: 1.8,
      z: target.z,
      weaponType,
    });

    // Jika HP habis -> Pemain Kalah (Kalah 1 Nyawa)
    if (target.hp <= 0) {
      this.onPlayerDefeated(target, shooterId);
    }
  }

  private onPlayerDefeated(victim: PlayerSchemaType, killerId: string | null) {
    victim.lives = Math.max(0, victim.lives - 1);
    victim.isDead = true;
    victim.statusEffect = 'none';
    victim.statusEffectTimer = 0;

    // Catat kill untuk penembak
    if (killerId && killerId !== victim.id) {
      const killer = this.state.players.get(killerId);
      if (killer) {
        killer.kills += 1;
        if (!killer.isBot) {
          playerStorage.recordKill(killer.deviceId);
        }
      }
    }

    // Simpan nyawa terbaru ke penyimpanan server
    if (!victim.isBot) {
      playerStorage.setLives(victim.deviceId, victim.lives);
    }

    // Efek kekalahan ramah anak: bintang-bintang lucu bermunculan, tanpa darah!
    this.broadcast('player_knockout', {
      victimId: victim.id,
      victimName: victim.name,
      killerId,
      x: victim.x,
      z: victim.z,
      livesRemaining: victim.lives,
    });

    // Jika masih ada nyawa (> 0): respawn setelah 1.8 detik dengan kebal 2 detik setelah gerak
    if (victim.lives > 0) {
      setTimeout(() => {
        if (!this.state.players.has(victim.id)) return;
        const spawn = this.getFarthestSpawnPoint(victim.id);
        victim.x = spawn.x;
        victim.z = spawn.z;
        victim.vx = 0;
        victim.vz = 0;
        victim.hp = GAME_CONSTANTS.MAX_HP;
        victim.isDead = false;
        victim.isShielded = true;
        victim.shieldTimer = GAME_CONSTANTS.RESPAWN_SHIELD_SECONDS;
        victim.shieldActivated = false;
        const cd = this.playerCooldowns.get(victim.id);
        if (cd) {
          cd.spawnX = spawn.x;
          cd.spawnZ = spawn.z;
        }
      }, 1800);
    } else {
      // Nyawa habis (0): tetap dalam mode penonton, beritahu klien untuk membuka menu Potion
      const client = this.clients.find((c) => c.sessionId === victim.id);
      if (client) {
        client.send('lives_depleted', {
          message: 'Nyawa kamu habis! Isi potion dulu yuk dengan menjawab kuis edukasi!',
        });
      }
    }
  }

  /**
   * Sinkronisasi jumlah bot sesuai jenis room:
   * - Room Privat (kode unik): selalu tepat 1 bot + hanya pemain yang bergabung.
   * - Arena Publik: mulai dengan 4 bot saat sepi, dan tiap pemain asli yang bergabung menggantikan bot hingga 0 bot!
   */
  public syncBotsForRoom() {
    let humanCount = 0;
    const botIds: string[] = [];

    this.state.players.forEach((p: PlayerSchemaType, id: string) => {
      if (p.isBot) botIds.push(id);
      else humanCount += 1;
    });

    const targetBots = this.isPrivateRoom
      ? GAME_CONSTANTS.PRIVATE_BOT_COUNT
      : Math.min(4, Math.max(0, GAME_CONSTANTS.PUBLIC_MIN_TOTAL_ACTORS - humanCount));

    while (botIds.length < targetBots) {
      const id = this.spawnBot();
      botIds.push(id);
    }

    while (botIds.length > targetBots) {
      // Hapus bot yang mati terlebih dahulu agar tidak memotong pertarungan aktif
      let removeIdx = botIds.findIndex((bid) => this.state.players.get(bid)?.isDead);
      if (removeIdx === -1) removeIdx = botIds.length - 1;
      const [removeId] = botIds.splice(removeIdx, 1);
      this.state.players.delete(removeId);
      this.playerCooldowns.delete(removeId);
    }
  }

  /**
   * Mengembalikan titik spawn yang tersebar di titik berbeda dan paling aman dari tabrakan
   */
  private getFarthestSpawnPoint(excludePlayerId?: string): { x: number; z: number } {
    const activePlayers: Array<{ x: number; z: number }> = [];
    this.state.players.forEach((p: PlayerSchemaType) => {
      if (p.id !== excludePlayerId && !p.isDead) {
        activePlayers.push({ x: p.x, z: p.z });
      }
    });

    if (activePlayers.length === 0) {
      const idx = Math.floor(Math.random() * SPAWN_POINTS.length);
      const chosen = SPAWN_POINTS[idx];
      return { x: chosen.x, z: chosen.z };
    }

    // Hitung jarak terdekat setiap titik spawn ke pemain mana pun yang sedang aktif
    const scoredPoints = SPAWN_POINTS.map((pt) => {
      let minDist = Infinity;
      for (const ap of activePlayers) {
        const d = distance2D(pt.x, pt.z, ap.x, ap.z);
        if (d < minDist) minDist = d;
      }
      return { pt, minDist };
    });

    // Urutkan dari yang paling aman (jarak terjauh dari pemain aktif)
    scoredPoints.sort((a, b) => b.minDist - a.minDist);

    // Ambil beberapa titik teraman (jarak minimal 14 meter dari pemain lain)
    // agar banyak siswa yang respawn atau masuk tidak terkumpul di 1 titik yang sama
    const safeCandidates = scoredPoints.filter((s) => s.minDist >= 14.0);
    const pool = safeCandidates.length >= 3 ? safeCandidates.slice(0, 5) : scoredPoints.slice(0, 3);
    const picked = pool[Math.floor(Math.random() * pool.length)].pt;

    // Tambahkan variasi jarak kecil (jitter 0.8 - 1.8m) agar pemain tidak persis menindih satu sama lain
    const jitterAngle = Math.random() * Math.PI * 2;
    const jitterDist = 0.8 + Math.random() * 1.0;
    const jx = picked.x + Math.cos(jitterAngle) * jitterDist;
    const jz = picked.z + Math.sin(jitterAngle) * jitterDist;
    const col = checkArenaCollision(jx, jz, GAME_CONSTANTS.PLAYER_RADIUS);

    return col.collided ? { x: picked.x, z: picked.z } : { x: jx, z: jz };
  }

  // BOT AI sederhana untuk meramaikan arena
  private spawnBot(): string {
    const botId = `bot_${this.botIdCounter++}`;
    const botWeapons: WeaponType[] = ['bom', 'es', 'api', 'batu', 'lumpur', 'petir'];
    const botWeapon = botWeapons[Math.floor(Math.random() * botWeapons.length)];
    const spawn = this.getFarthestSpawnPoint(botId);

    const botNames = ['Kancil Pintar', 'Gajah Lucu', 'Kucing Oren', 'Robo Bot', 'Ninja Bayang', 'Dino Mini'];
    const botName = botNames[Math.floor(Math.random() * botNames.length)] + ` #${this.botIdCounter}`;

    const bot = new PlayerSchema();
    bot.id = botId;
    bot.deviceId = botId;
    bot.name = botName;
    bot.characterId = 'robo_z';
    bot.colorVariant = Math.floor(Math.random() * 3);
    bot.x = spawn.x;
    bot.z = spawn.z;
    bot.rotation = Math.random() * Math.PI * 2;
    bot.vx = 0;
    bot.vz = 0;
    bot.maxHp = GAME_CONSTANTS.MAX_HP;
    bot.hp = GAME_CONSTANTS.MAX_HP;
    bot.lives = 2;
    bot.selectedWeapon = botWeapon;
    bot.kills = 0;
    bot.ping = 15;
    bot.isBot = true;
    bot.isDead = false;
    bot.isShielded = false;
    bot.shieldTimer = 0;
    bot.shieldActivated = false;

    this.state.players.set(botId, bot);
    this.playerCooldowns.set(botId, {
      lastAttackTime: Date.now() + Math.random() * 2000,
      lastBurnTickTime: 0,
      lastMudTickTime: 0,
      freezeImmunityTimer: 0,
      grassRevealUntil: 0,
      lastInputAt: Date.now(),
      spawnX: spawn.x,
      spawnZ: spawn.z,
    });
    return botId;
  }

  private updateBot(bot: PlayerSchemaType, botId: string, _dt: number) {
    if (bot.statusEffect === 'frozen') return;

    // Cari lawan terdekat dalam radius pandang 35 unit (pemain tersembunyi di rumput tidak terlihat dari jauh)
    let targetX = 0;
    let targetZ = 0;
    let hasTarget = false;
    let nearestDist = 35;

    this.state.players.forEach((target: PlayerSchemaType) => {
      if (target.id === botId || target.isDead || target.isShielded) return;
      const d = distance2D(bot.x, bot.z, target.x, target.z);
      if (target.isHiddenInGrass && d > GAME_CONSTANTS.GRASS_PROXIMITY_DETECT) return;
      if (d < nearestDist) {
        nearestDist = d;
        targetX = target.x;
        targetZ = target.z;
        hasTarget = true;
      }
    });

    const now = Date.now();
    const cooldownData = this.playerCooldowns.get(botId);

    if (hasTarget) {
      // Hadap ke lawan sambil melakukan gerak menghindar (strafing) agar pertarungan kompetitif
      const angle = Math.atan2(targetX - bot.x, targetZ - bot.z);
      bot.rotation = angle;

      const strafeDir = Math.sin(now * 0.0018 + (bot.colorVariant || 1) * 2.1) >= 0 ? 1 : -1;
      const perpX = Math.cos(angle) * strafeDir;
      const perpZ = -Math.sin(angle) * strafeDir;

      if (nearestDist > 16) {
        bot.vx = (Math.sin(angle) * 0.85 + perpX * 0.4) * (GAME_CONSTANTS.PLAYER_SPEED * 0.72);
        bot.vz = (Math.cos(angle) * 0.85 + perpZ * 0.4) * (GAME_CONSTANTS.PLAYER_SPEED * 0.72);
      } else if (nearestDist < 8) {
        bot.vx = (-Math.sin(angle) * 0.7 + perpX * 0.65) * (GAME_CONSTANTS.PLAYER_SPEED * 0.72);
        bot.vz = (-Math.cos(angle) * 0.7 + perpZ * 0.65) * (GAME_CONSTANTS.PLAYER_SPEED * 0.72);
      } else {
        // Jarak tempur ideal: terus strafing gesit sambil melempar senjata!
        bot.vx = perpX * (GAME_CONSTANTS.PLAYER_SPEED * 0.68);
        bot.vz = perpZ * (GAME_CONSTANTS.PLAYER_SPEED * 0.68);
      }

      // Lempar senjata sambil tetap bergerak jika siap
      const weapon = WEAPONS[bot.selectedWeapon as WeaponType] || WEAPONS.bom;
      if (cooldownData && now - cooldownData.lastAttackTime >= (weapon.cooldown + 0.75) * 1000) {
        cooldownData.lastAttackTime = now;
        cooldownData.grassRevealUntil = now + GAME_CONSTANTS.GRASS_REVEAL_SECONDS * 1000;
        this.spawnProjectile(botId, bot.selectedWeapon as WeaponType, bot.x, bot.z, angle);
      }
    } else {
      // Jalan santai acak
      if (Math.random() < 0.03) {
        bot.rotation += (Math.random() - 0.5) * 1.5;
        bot.vx = Math.sin(bot.rotation) * (GAME_CONSTANTS.PLAYER_SPEED * 0.5);
        bot.vz = Math.cos(bot.rotation) * (GAME_CONSTANTS.PLAYER_SPEED * 0.5);
      }
    }
  }

  // Callback dari REST API ketika pemain berhasil menambah nyawa lewat kuis Potion
  public onPlayerRefilledLife(deviceId: string, newLives: number) {
    this.state.players.forEach((player: PlayerSchemaType) => {
      if (player.deviceId === deviceId) {
        player.lives = newLives;
        if (player.isDead && newLives > 0) {
          const spawn = this.getFarthestSpawnPoint();
          player.x = spawn.x;
          player.z = spawn.z;
          player.vx = 0;
          player.vz = 0;
          player.hp = GAME_CONSTANTS.MAX_HP;
          player.isDead = false;
          player.isShielded = true;
          player.shieldTimer = GAME_CONSTANTS.RESPAWN_SHIELD_SECONDS;
          player.shieldActivated = false;
          const cd = this.playerCooldowns.get(player.id);
          if (cd) {
            cd.spawnX = spawn.x;
            cd.spawnZ = spawn.z;
          }
          console.log(`[ArenaRoom] Pemain ${player.name} dihidupkan kembali setelah isi potion!`);
        }
      }
    });
  }

  // Callback dari REST API ketika pemain berhasil ganti senjata lewat 3 kuis
  public onPlayerChangedWeapon(deviceId: string, newWeapon: WeaponType) {
    this.state.players.forEach((player: PlayerSchemaType) => {
      if (player.deviceId === deviceId) {
        player.selectedWeapon = newWeapon;
        console.log(`[ArenaRoom] Senjata pemain ${player.name} diganti menjadi ${newWeapon}`);
      }
    });
  }
}
