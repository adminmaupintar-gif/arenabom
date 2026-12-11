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
  freezeImmunityTimer: number;
  grassRevealUntil: number;
  lastInputAt: number;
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

    // Spawn bot pembantu agar arena selalu seru saat dicoba
    if (GAME_CONSTANTS.MIN_BOTS > 0) {
      for (let i = 0; i < GAME_CONSTANTS.MIN_BOTS; i++) {
        this.spawnBot();
      }
    }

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

    const spawn = this.getFarthestSpawnPoint();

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
    } else {
      player.hp = GAME_CONSTANTS.MAX_HP;
      player.isDead = false;
      player.isShielded = true;
      player.shieldTimer = GAME_CONSTANTS.RESPAWN_SHIELD_SECONDS; // 3 detik kebal
    }

    this.state.players.set(client.sessionId, player);
    this.playerCooldowns.set(client.sessionId, {
      lastAttackTime: 0,
      lastBurnTickTime: 0,
      freezeImmunityTimer: 0,
      grassRevealUntil: 0,
      lastInputAt: Date.now(),
    });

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
      freezeImmunityTimer: 0,
      grassRevealUntil: 0,
      lastInputAt: now,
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
      proj.vy = 8.5;
      proj.lifetime = 2.2;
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

      // Update timer kebal (shield)
      if (player.isShielded) {
        player.shieldTimer -= dt;
        if (player.shieldTimer <= 0) {
          player.isShielded = false;
          player.shieldTimer = 0;
        }
      }

      // Update efek status (beku, terbakar, lumpur)
      const cooldownData = this.playerCooldowns.get(sessionId);
      if (cooldownData && cooldownData.freezeImmunityTimer > 0) {
        cooldownData.freezeImmunityTimer -= dt;
      }

      if (player.statusEffectTimer > 0) {
        player.statusEffectTimer -= dt;

        // Efek bakar: damage berkala 8 HP setiap 1 detik
        if (player.statusEffect === 'burning') {
          if (cooldownData && now - cooldownData.lastBurnTickTime >= 1000) {
            cooldownData.lastBurnTickTime = now;
            this.applyDamage(player, 8, 'api', null);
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

    // 2. Update Genangan Api (Fire Puddles)
    const expiredPuddles: string[] = [];
    this.state.firePuddles.forEach((puddle: FirePuddleSchemaType, id: string) => {
      if (now > puddle.expiresAt) {
        expiredPuddles.push(id);
        return;
      }

      // Bakar pemain yang menginjak genangan api
      this.state.players.forEach((player: PlayerSchemaType) => {
        if (!player.isDead && !player.isShielded) {
          const dist = distance2D(player.x, player.z, puddle.x, puddle.z);
          if (dist <= puddle.radius + GAME_CONSTANTS.PLAYER_RADIUS) {
            if (player.statusEffect !== 'burning') {
              player.statusEffect = 'burning';
              player.statusEffectTimer = 3.0;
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
        proj.vy -= 9.8 * 1.5 * dt; // Gravitasi
        proj.y += proj.vy * dt;

        // Bom menyentuh tanah -> MELEDAK LANGSUNG!
        if (proj.y <= 0.4) {
          this.explodeBomb(proj);
          deadProjectiles.push(id);
          return;
        }
      }

      // Cek tabrakan proyektil dengan dinding dan rintangan arena
      const col = checkArenaCollision(proj.x, proj.z, 0.4);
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
            const pushOut = Math.max(0.65, col.penetration + 0.55);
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
          this.createFirePuddle(proj.x, proj.z);
          deadProjectiles.push(id);
          return;
        } else {
          // Kristal es / lumpur / petir menyentuh dinding -> hancur
          deadProjectiles.push(id);
          return;
        }
      }

      // Cek tabrakan proyektil dengan pemain lain
      let hitPlayer = false;
      this.state.players.forEach((player: PlayerSchemaType, targetSessionId: string) => {
        if (hitPlayer) return;
        // Tidak melukai penembak sendiri atau pemain mati/kebal
        if (targetSessionId === proj.shooterId || player.isDead || player.isShielded) return;

        const dist = distance2D(proj.x, proj.z, player.x, player.z);
        if (dist <= GAME_CONSTANTS.PLAYER_RADIUS + 0.5) {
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
      this.createFirePuddle(proj.x, proj.z);
    }
  }

  private explodeBomb(proj: ProjectileSchemaType) {
    const radius = WEAPONS.bom.radiusEfek || 4.5;
    const baseDamage = WEAPONS.bom.damage;

    // Siarkan efek ledakan blocky ke seluruh klien
    this.broadcast('bomb_explode', {
      x: proj.x,
      z: proj.z,
      radius,
    });

    // Damage area dan dorongan (knockback) ke semua pemain di dalam radius
    this.state.players.forEach((player: PlayerSchemaType) => {
      if (player.isDead || player.isShielded) return;
      const dist = distance2D(proj.x, proj.z, player.x, player.z);
      if (dist <= radius) {
        // Damage mengecil sedikit di tepi
        const factor = 1 - (dist / radius) * 0.4;
        const damage = Math.round(baseDamage * factor);

        // Knockback ringan
        if (dist > 0.1) {
          const kx = ((player.x - proj.x) / dist) * 3.5;
          const kz = ((player.z - proj.z) / dist) * 3.5;
          player.x += kx;
          player.z += kz;
        }

        this.applyDamage(player, damage, 'bom', proj.shooterId);
      }
    });
  }

  private createFirePuddle(x: number, z: number) {
    const puddle = new FirePuddleSchema();
    puddle.id = `puddle_${this.puddleIdCounter++}`;
    puddle.x = x;
    puddle.z = z;
    puddle.radius = 2.4;
    puddle.expiresAt = Date.now() + 4000; // Menyala 4 detik di tanah
    this.state.firePuddles.set(puddle.id, puddle);
  }

  private handleProjectileHitPlayer(
    proj: ProjectileSchemaType,
    target: PlayerSchemaType,
    targetSessionId: string
  ) {
    const weapon = WEAPONS[proj.weaponType as WeaponType] || WEAPONS.bom;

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

    // 2. Efek API (Terbakar 3s & buat genangan api)
    if (proj.weaponType === 'api') {
      target.statusEffect = 'burning';
      target.statusEffectTimer = weapon.durasiEfek || 3.0;
      this.createFirePuddle(target.x, target.z);
      this.broadcast('status_effect', {
        targetId: targetSessionId,
        type: 'burning',
        duration: target.statusEffectTimer,
      });
    }

    // 3. Efek LUMPUR (Memperlambat 3s)
    if (proj.weaponType === 'lumpur') {
      target.statusEffect = 'slowed';
      target.statusEffectTimer = weapon.durasiEfek || 3.0;
      this.broadcast('status_effect', {
        targetId: targetSessionId,
        type: 'slowed',
        duration: target.statusEffectTimer,
      });
    }

    // 4. Efek BATU (Knockback dorongan)
    if (proj.weaponType === 'batu') {
      const len = Math.hypot(proj.vx, proj.vz);
      if (len > 0.1) {
        target.x += (proj.vx / len) * 3.0;
        target.z += (proj.vz / len) * 3.0;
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

    // Jika masih ada nyawa (> 0): respawn setelah 1.8 detik
    if (victim.lives > 0) {
      setTimeout(() => {
        if (!this.state.players.has(victim.id)) return;
        const spawn = this.getFarthestSpawnPoint();
        victim.x = spawn.x;
        victim.z = spawn.z;
        victim.hp = GAME_CONSTANTS.MAX_HP;
        victim.isDead = false;
        victim.isShielded = true;
        victim.shieldTimer = GAME_CONSTANTS.RESPAWN_SHIELD_SECONDS;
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
   * Mengembalikan titik spawn yang paling jauh dari kerumunan musuh
   */
  private getFarthestSpawnPoint(): { x: number; z: number } {
    if (this.state.players.size === 0) {
      const idx = Math.floor(Math.random() * SPAWN_POINTS.length);
      return SPAWN_POINTS[idx];
    }

    let bestPoint = SPAWN_POINTS[0];
    let maxMinDist = -1;

    for (const point of SPAWN_POINTS) {
      let minDistToPlayer = Infinity;
      this.state.players.forEach((player: PlayerSchemaType) => {
        if (!player.isDead) {
          const d = distance2D(point.x, point.z, player.x, player.z);
          if (d < minDistToPlayer) minDistToPlayer = d;
        }
      });
      if (minDistToPlayer > maxMinDist) {
        maxMinDist = minDistToPlayer;
        bestPoint = point;
      }
    }

    return bestPoint;
  }

  // BOT AI sederhana untuk meramaikan arena
  private spawnBot() {
    const botId = `bot_${this.botIdCounter++}`;
    const botWeapons: WeaponType[] = ['bom', 'es', 'api', 'batu'];
    const botWeapon = botWeapons[Math.floor(Math.random() * botWeapons.length)];
    const spawn = SPAWN_POINTS[Math.floor(Math.random() * SPAWN_POINTS.length)];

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

    this.state.players.set(botId, bot);
    this.playerCooldowns.set(botId, {
      lastAttackTime: Date.now() + Math.random() * 2000,
      lastBurnTickTime: 0,
      freezeImmunityTimer: 0,
      grassRevealUntil: 0,
      lastInputAt: Date.now(),
    });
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
          player.hp = GAME_CONSTANTS.MAX_HP;
          player.isDead = false;
          player.isShielded = true;
          player.shieldTimer = GAME_CONSTANTS.RESPAWN_SHIELD_SECONDS;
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
