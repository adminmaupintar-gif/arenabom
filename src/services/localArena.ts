import {
  FirePuddleNetState,
  PlayerNetState,
  ProjectileNetState,
  WeaponType,
} from '../shared/types.ts';
import {
  GAME_CONSTANTS,
  SPAWN_POINTS,
  checkArenaCollision,
  isPointInGrassPatch,
} from '../shared/arena.ts';
import { distance2D, reflectVector2D } from '../shared/math.ts';
import { WEAPONS } from '../shared/weapons.ts';

export interface LocalArenaCallbacks {
  onBombExplode: (data: { x: number; z: number; radius: number }) => void;
  onRockBounce: (data: { x: number; z: number; bounceCount: number }) => void;
  onStatusEffect: (data: { targetId: string; type: string; duration: number }) => void;
  onFloatingDamage: (data: {
    targetId: string;
    damage: number;
    x: number;
    y: number;
    z: number;
    weaponType: string;
  }) => void;
  onPlayerKnockout: (data: {
    victimId: string;
    victimName: string;
    killerId: string | null;
    x: number;
    z: number;
    livesRemaining: number;
    timestamp: number;
  }) => void;
  onLivesDepleted: () => void;
  onPlayerLivesDepleted?: (playerId: string) => void;
  onSync: () => void;
}

export interface SimulatorStartOptions {
  peerId?: string;
  deviceId: string;
  name: string;
  characterId: string;
  colorVariant: number;
  selectedWeapon: WeaponType;
  roomCode: string;
  isPrivate?: boolean;
  simulateLocalPhysics?: boolean;
}

export interface SimulatorSnapshot {
  roomCode: string;
  isPrivate: boolean;
  players: PlayerNetState[];
  projectiles: ProjectileNetState[];
  firePuddles: FirePuddleNetState[];
}

interface InternalCooldown {
  lastAttackTime: number;
  lastBurnTickTime: number;
  lastMudTickTime: number;
  freezeImmunityTimer: number;
  grassRevealUntil: number;
  spawnX: number;
  spawnZ: number;
}

const BOT_WEAPONS: WeaponType[] = ['bom', 'es', 'api', 'batu', 'lumpur', 'petir'];
const BOT_NAMES = ['Kancil Pintar', 'Robo Kilat', 'Dino Tangguh', 'Ninja Bayang', 'Kucing Oren'];

export class LocalArenaSimulator {
  public players: Map<string, PlayerNetState>;
  public projectiles: Map<string, ProjectileNetState>;
  public firePuddles: Map<string, FirePuddleNetState>;
  public localPlayerId: string;
  public roomCode: string;
  public isPrivateRoom = false;

  private callbacks: LocalArenaCallbacks;
  private cooldowns: Map<string, InternalCooldown> = new Map();
  private loopId: ReturnType<typeof setInterval> | null = null;
  private projCounter = 1;
  private puddleCounter = 1;
  private botCounter = 1;
  private lastTickAt = Date.now();
  private botTargetAngles: Map<string, number> = new Map();
  private simulateLocalPhysics = false;

  constructor(
    playersMap: Map<string, PlayerNetState>,
    projectilesMap: Map<string, ProjectileNetState>,
    firePuddlesMap: Map<string, FirePuddleNetState>,
    callbacks: LocalArenaCallbacks
  ) {
    this.players = playersMap;
    this.projectiles = projectilesMap;
    this.firePuddles = firePuddlesMap;
    this.callbacks = callbacks;
    this.localPlayerId = 'local_player';
    this.roomCode = 'PUBLIK';
  }

  public start(options: SimulatorStartOptions) {
    this.stop();
    this.players.clear();
    this.projectiles.clear();
    this.firePuddles.clear();
    this.cooldowns.clear();
    this.botTargetAngles.clear();

    this.roomCode = options.roomCode || 'PUBLIK';
    this.isPrivateRoom = Boolean(
      options.isPrivate || (this.roomCode && !this.roomCode.startsWith('PUB'))
    );
    this.simulateLocalPhysics = Boolean(options.simulateLocalPhysics);
    this.localPlayerId = options.peerId || `local_${options.deviceId.slice(0, 8)}`;

    const spawn = this.getFarthestSpawnPoint(this.localPlayerId);
    const localPlayer: PlayerNetState = {
      id: this.localPlayerId,
      deviceId: options.deviceId,
      name: options.name || 'Jagoan',
      characterId: options.characterId || 'budi_petualang',
      colorVariant: options.colorVariant ?? 0,
      x: spawn.x,
      z: spawn.z,
      rotation: 0,
      vx: 0,
      vz: 0,
      hp: GAME_CONSTANTS.MAX_HP,
      maxHp: GAME_CONSTANTS.MAX_HP,
      lives: GAME_CONSTANTS.STARTING_LIVES,
      selectedWeapon: options.selectedWeapon || 'bom',
      statusEffect: 'none',
      statusEffectTimer: 0,
      isShielded: true,
      shieldTimer: GAME_CONSTANTS.RESPAWN_SHIELD_SECONDS,
      shieldActivated: false,
      isHiddenInGrass: false,
      isDead: false,
      kills: 0,
      ping: 12,
      isBot: false,
    };

    this.players.set(this.localPlayerId, localPlayer);
    this.cooldowns.set(this.localPlayerId, {
      lastAttackTime: 0,
      lastBurnTickTime: 0,
      lastMudTickTime: 0,
      freezeImmunityTimer: 0,
      grassRevealUntil: 0,
      spawnX: spawn.x,
      spawnZ: spawn.z,
    });

    this.syncBotsForRoom();

    this.lastTickAt = Date.now();
    this.loopId = setInterval(() => this.tick(), 40);
    this.callbacks.onSync();
  }

  /**
   * Memulai ulang simulator sebagai Host baru dari snapshot terakhir (Host Migration)
   * tanpa menghilangkan posisi, HP, nyawa, atau kill pemain lain.
   */
  public startFromSnapshot(
    snapshot: SimulatorSnapshot,
    newLocalPeerId: string,
    simulateLocalPhysics = false
  ) {
    this.stop();
    this.players.clear();
    this.projectiles.clear();
    this.firePuddles.clear();
    this.cooldowns.clear();
    this.botTargetAngles.clear();

    this.roomCode = snapshot.roomCode || 'PUBLIK';
    this.isPrivateRoom = Boolean(snapshot.isPrivate);
    this.localPlayerId = newLocalPeerId;
    this.simulateLocalPhysics = simulateLocalPhysics;

    const now = Date.now();
    for (const p of snapshot.players) {
      this.players.set(p.id, { ...p });
      this.cooldowns.set(p.id, {
        lastAttackTime: p.isBot ? now + Math.random() * 1200 : 0,
        lastBurnTickTime: 0,
        lastMudTickTime: 0,
        freezeImmunityTimer: 0,
        grassRevealUntil: 0,
        spawnX: p.x,
        spawnZ: p.z,
      });
    }

    for (const proj of snapshot.projectiles) {
      this.projectiles.set(proj.id, { ...proj });
    }

    for (const pud of snapshot.firePuddles) {
      if (pud.expiresAt > now) {
        this.firePuddles.set(pud.id, { ...pud });
      }
    }

    this.syncBotsForRoom();

    this.lastTickAt = now;
    this.loopId = setInterval(() => this.tick(), 40);
    this.callbacks.onSync();
  }

  public exportSnapshot(): SimulatorSnapshot {
    return {
      roomCode: this.roomCode,
      isPrivate: this.isPrivateRoom,
      players: Array.from(this.players.values()).map((p) => ({ ...p })),
      projectiles: Array.from(this.projectiles.values()).map((p) => ({ ...p })),
      firePuddles: Array.from(this.firePuddles.values()).map((p) => ({ ...p })),
    };
  }

  public stop() {
    if (this.loopId) {
      clearInterval(this.loopId);
      this.loopId = null;
    }
  }

  public getHumanCount(): number {
    let count = 0;
    this.players.forEach((p) => {
      if (!p.isBot) count++;
    });
    return count;
  }

  public syncBotsForRoom() {
    let humanCount = 0;
    const botIds: string[] = [];

    this.players.forEach((p, id) => {
      if (p.isBot) botIds.push(id);
      else humanCount++;
    });

    const rawTargetBots = this.isPrivateRoom
      ? GAME_CONSTANTS.PRIVATE_BOT_COUNT
      : Math.min(4, Math.max(0, 5 - humanCount));
    const maxBotAllowed = Math.max(0, GAME_CONSTANTS.MAX_PLAYERS_PER_ROOM - humanCount);
    const desiredBots = Math.min(rawTargetBots, maxBotAllowed);

    while (botIds.length > desiredBots) {
      const removeId = botIds.pop();
      if (removeId) {
        this.players.delete(removeId);
        this.cooldowns.delete(removeId);
        this.botTargetAngles.delete(removeId);
      }
    }

    while (botIds.length < desiredBots) {
      const idx = this.botCounter++;
      const botId = `bot_${idx}`;
      if (this.players.has(botId)) continue;

      const botSpawn = this.getFarthestSpawnPoint(botId);
      const bot: PlayerNetState = {
        id: botId,
        deviceId: botId,
        name: `${BOT_NAMES[(idx - 1) % BOT_NAMES.length]} #${idx}`,
        characterId: idx % 2 === 1 ? 'robo_z' : 'ninja_kaito',
        colorVariant: (idx - 1) % 3,
        x: botSpawn.x,
        z: botSpawn.z,
        rotation: Math.random() * Math.PI * 2,
        vx: 0,
        vz: 0,
        hp: GAME_CONSTANTS.MAX_HP,
        maxHp: GAME_CONSTANTS.MAX_HP,
        lives: 2,
        selectedWeapon: BOT_WEAPONS[(idx - 1) % BOT_WEAPONS.length],
        statusEffect: 'none',
        statusEffectTimer: 0,
        isShielded: false,
        shieldTimer: 0,
        shieldActivated: false,
        isHiddenInGrass: false,
        isDead: false,
        kills: 0,
        ping: 15,
        isBot: true,
      };
      this.players.set(botId, bot);
      this.cooldowns.set(botId, {
        lastAttackTime: Date.now() + Math.random() * 1400,
        lastBurnTickTime: 0,
        lastMudTickTime: 0,
        freezeImmunityTimer: 0,
        grassRevealUntil: 0,
        spawnX: botSpawn.x,
        spawnZ: botSpawn.z,
      });
      botIds.push(botId);
    }
  }

  public addRemotePlayer(options: {
    id: string;
    deviceId: string;
    name: string;
    characterId: string;
    colorVariant: number;
    selectedWeapon: WeaponType;
  }): PlayerNetState | null {
    const existing = this.players.get(options.id);
    if (existing) {
      existing.name = options.name || existing.name;
      existing.characterId = options.characterId || existing.characterId;
      existing.colorVariant = options.colorVariant ?? existing.colorVariant;
      if (options.selectedWeapon && WEAPONS[options.selectedWeapon]) {
        existing.selectedWeapon = options.selectedWeapon;
      }
      return existing;
    }

    // Jika room penuh (20), coba keluarkan bot terlebih dahulu agar pemain asli bisa masuk
    if (this.players.size >= GAME_CONSTANTS.MAX_PLAYERS_PER_ROOM) {
      let removedBot = false;
      for (const [pid, p] of this.players.entries()) {
        if (p.isBot) {
          this.players.delete(pid);
          this.cooldowns.delete(pid);
          this.botTargetAngles.delete(pid);
          removedBot = true;
          break;
        }
      }
      if (!removedBot && this.players.size >= GAME_CONSTANTS.MAX_PLAYERS_PER_ROOM) {
        return null;
      }
    }

    const spawn = this.getFarthestSpawnPoint(options.id);
    const remotePlayer: PlayerNetState = {
      id: options.id,
      deviceId: options.deviceId || options.id,
      name: options.name || 'Pemain',
      characterId: options.characterId || 'budi_petualang',
      colorVariant: options.colorVariant ?? 0,
      x: spawn.x,
      z: spawn.z,
      rotation: 0,
      vx: 0,
      vz: 0,
      hp: GAME_CONSTANTS.MAX_HP,
      maxHp: GAME_CONSTANTS.MAX_HP,
      lives: GAME_CONSTANTS.STARTING_LIVES,
      selectedWeapon: WEAPONS[options.selectedWeapon] ? options.selectedWeapon : 'bom',
      statusEffect: 'none',
      statusEffectTimer: 0,
      isShielded: true,
      shieldTimer: GAME_CONSTANTS.RESPAWN_SHIELD_SECONDS,
      shieldActivated: false,
      isHiddenInGrass: false,
      isDead: false,
      kills: 0,
      ping: 24,
      isBot: false,
    };

    this.players.set(options.id, remotePlayer);
    this.cooldowns.set(options.id, {
      lastAttackTime: 0,
      lastBurnTickTime: 0,
      lastMudTickTime: 0,
      freezeImmunityTimer: 0,
      grassRevealUntil: 0,
      spawnX: spawn.x,
      spawnZ: spawn.z,
    });

    this.syncBotsForRoom();
    this.callbacks.onSync();
    return remotePlayer;
  }

  public removeRemotePlayer(playerId: string) {
    if (!playerId || playerId === this.localPlayerId) return;
    if (!this.players.has(playerId)) return;
    this.players.delete(playerId);
    this.cooldowns.delete(playerId);
    this.syncBotsForRoom();
    this.callbacks.onSync();
  }

  public handleLocalInput(moveX: number, moveZ: number, aimAngle: number, attack: boolean) {
    this.handlePlayerInput(this.localPlayerId, moveX, moveZ, aimAngle, attack);
  }

  public handlePlayerInput(
    playerId: string,
    moveX: number,
    moveZ: number,
    aimAngle: number,
    attack: boolean,
    seq?: number
  ) {
    const player = this.players.get(playerId);
    if (!player) return;

    if (typeof seq === 'number' && Number.isFinite(seq)) {
      player.lastProcessedSeq = seq;
    }

    if (player.isDead || player.statusEffect === 'frozen') {
      player.vx = 0;
      player.vz = 0;
      return;
    }

    const rawAim = Number.isFinite(aimAngle) ? aimAngle : player.rotation;
    player.rotation = rawAim;

    const safeMoveX = Number.isFinite(moveX) ? Math.max(-1.5, Math.min(1.5, moveX)) : 0;
    const safeMoveZ = Number.isFinite(moveZ) ? Math.max(-1.5, Math.min(1.5, moveZ)) : 0;

    const mag = Math.hypot(safeMoveX, safeMoveZ);
    if (mag > 0.05) {
      const speed =
        player.statusEffect === 'slowed'
          ? GAME_CONSTANTS.PLAYER_SLOW_SPEED
          : GAME_CONSTANTS.PLAYER_SPEED;
      player.vx = (safeMoveX / Math.max(1, mag)) * speed;
      player.vz = (safeMoveZ / Math.max(1, mag)) * speed;
      if (player.isShielded && !player.shieldActivated) {
        player.shieldActivated = true;
      }
    } else {
      player.vx = 0;
      player.vz = 0;
    }

    if (attack && player.lives > 0) {
      const now = Date.now();
      const cd = this.cooldowns.get(playerId);
      const weapon = WEAPONS[player.selectedWeapon as WeaponType] || WEAPONS.bom;
      if (cd && now - cd.lastAttackTime >= weapon.cooldown * 1000) {
        cd.lastAttackTime = now;
        cd.grassRevealUntil = now + GAME_CONSTANTS.GRASS_REVEAL_SECONDS * 1000;
        player.lastAttackAt = now;
        this.spawnProjectile(playerId, player.selectedWeapon, player.x, player.z, rawAim);
      }
    }
  }

  public refillLocalLife(newLives: number) {
    this.refillPlayerLife(this.localPlayerId, newLives);
  }

  public refillPlayerLife(playerId: string, newLives: number) {
    const player = this.players.get(playerId);
    if (!player) return;
    player.lives = Math.min(GAME_CONSTANTS.MAX_LIVES, Math.max(0, newLives));
    if (player.isDead && player.lives > 0) {
      const spawn = this.getFarthestSpawnPoint(playerId);
      player.x = spawn.x;
      player.z = spawn.z;
      player.vx = 0;
      player.vz = 0;
      player.hp = GAME_CONSTANTS.MAX_HP;
      player.isDead = false;
      player.statusEffect = 'none';
      player.statusEffectTimer = 0;
      player.isShielded = true;
      player.shieldTimer = GAME_CONSTANTS.RESPAWN_SHIELD_SECONDS;
      player.shieldActivated = false;
      const cd = this.cooldowns.get(playerId);
      if (cd) {
        cd.spawnX = spawn.x;
        cd.spawnZ = spawn.z;
      }
    }
    this.callbacks.onSync();
  }

  public changeLocalWeapon(newWeapon: WeaponType) {
    this.changePlayerWeapon(this.localPlayerId, newWeapon);
  }

  public changePlayerWeapon(playerId: string, newWeapon: WeaponType) {
    const player = this.players.get(playerId);
    if (!player || !WEAPONS[newWeapon]) return;
    player.selectedWeapon = newWeapon;
    this.callbacks.onSync();
  }

  public sendEmoji(emoji: string) {
    this.sendPlayerEmoji(this.localPlayerId, emoji);
  }

  public sendPlayerEmoji(playerId: string, emoji: string) {
    const player = this.players.get(playerId);
    if (!player || !emoji) return;
    player.activeEmoji = emoji;
    player.emojiTimer = 3.0;
    this.callbacks.onSync();
  }

  private spawnProjectile(
    shooterId: string,
    weaponType: WeaponType,
    startX: number,
    startZ: number,
    aimAngle: number
  ) {
    const weapon = WEAPONS[weaponType] || WEAPONS.bom;
    const id = `lproj_${this.projCounter++}`;
    const spd = weapon.kecepatan;
    const proj: ProjectileNetState = {
      id,
      shooterId,
      weaponType,
      x: startX + Math.sin(aimAngle) * 1.5,
      y: 1.2,
      z: startZ + Math.cos(aimAngle) * 1.5,
      vx: Math.sin(aimAngle) * spd,
      vy: weaponType === 'bom' ? 9.2 : 0,
      vz: Math.cos(aimAngle) * spd,
      hasBounced: false,
      bounceCount: 0,
      createdAt: Date.now(),
      lifetime: weaponType === 'bom' ? 2.6 : weapon.jarakMaksimal / spd,
    };
    this.projectiles.set(id, proj);
  }

  public tick() {
    const now = Date.now();
    const dt = Math.min(0.06, Math.max(0.01, (now - this.lastTickAt) / 1000));
    this.lastTickAt = now;

    // 1. Update pemain & bot
    this.players.forEach((player, id) => {
      if ((player.emojiTimer ?? 0) > 0) {
        player.emojiTimer = (player.emojiTimer ?? 0) - dt;
        if ((player.emojiTimer ?? 0) <= 0) player.activeEmoji = '';
      }

      const cd = this.cooldowns.get(id);

      // Efek kebal 2 detik baru mulai dihitung mundur setelah pemain berjalan atau berpindah tempat!
      if (player.isShielded) {
        if (!player.shieldActivated) {
          const movedFromSpawn = cd
            ? distance2D(player.x, player.z, cd.spawnX, cd.spawnZ) > 0.25
            : false;
          const movingNow = Math.hypot(player.vx, player.vz) > 0.2;
          if (movedFromSpawn || movingNow) {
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

      if (cd && cd.freezeImmunityTimer > 0) {
        cd.freezeImmunityTimer -= dt;
      }

      if (player.statusEffectTimer > 0) {
        player.statusEffectTimer -= dt;
        if (player.statusEffect === 'burning') {
          if (player.hp <= GAME_CONSTANTS.BURN_MIN_HP_FLOOR) {
            player.statusEffect = 'none';
            player.statusEffectTimer = 0;
          } else if (cd && now - cd.lastBurnTickTime >= 1000) {
            cd.lastBurnTickTime = now;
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
          if (player.statusEffect === 'frozen' && cd) {
            cd.freezeImmunityTimer = GAME_CONSTANTS.FREEZE_IMMUNITY_SECONDS;
          }
          player.statusEffect = 'none';
          player.statusEffectTimer = 0;
        }
      }

      // Gerak bot + pemain jarak jauh (pemain lokal browser sudah diprediksi 60fps oleh NetworkManager.stepLocalPrediction)
      if (!player.isDead && player.statusEffect !== 'frozen') {
        if (player.isBot) {
          this.updateBot(player, id, now);
          const nextX = player.x + player.vx * dt;
          const nextZ = player.z + player.vz * dt;
          const col = checkArenaCollision(nextX, nextZ, GAME_CONSTANTS.PLAYER_RADIUS);
          if (!col.collided) {
            player.x = nextX;
            player.z = nextZ;
          } else {
            player.x = nextX + col.normalX * col.penetration;
            player.z = nextZ + col.normalZ * col.penetration;
            this.botTargetAngles.set(
              id,
              Math.atan2(col.normalX, col.normalZ) + (Math.random() - 0.5) * 0.8
            );
          }
        } else if (id !== this.localPlayerId || this.simulateLocalPhysics) {
          if (Math.hypot(player.vx, player.vz) > 0.01) {
            const nextX = player.x + player.vx * dt;
            const nextZ = player.z + player.vz * dt;
            const col = checkArenaCollision(nextX, nextZ, GAME_CONSTANTS.PLAYER_RADIUS);
            if (!col.collided) {
              player.x = nextX;
              player.z = nextZ;
            } else {
              player.x = nextX + col.normalX * col.penetration;
              player.z = nextZ + col.normalZ * col.penetration;
            }
          }
        }
      }

      const revealUntil = cd?.grassRevealUntil ?? 0;
      player.isHiddenInGrass =
        !player.isDead &&
        player.statusEffect !== 'burning' &&
        now > revealUntil &&
        isPointInGrassPatch(player.x, player.z) !== null;
    });

    // 2. Update genangan api & lumpur hisap
    for (const [id, puddle] of Array.from(this.firePuddles.entries())) {
      if (now > puddle.expiresAt) {
        this.firePuddles.delete(id);
        continue;
      }
      this.players.forEach((player, pid) => {
        if (player.isDead || player.isShielded) return;
        if (puddle.ownerId && puddle.ownerId === pid) return;
        if (distance2D(player.x, player.z, puddle.x, puddle.z) <= puddle.radius + GAME_CONSTANTS.PLAYER_RADIUS) {
          if (puddle.puddleType === 'mud') {
            if (player.statusEffect !== 'frozen') {
              player.statusEffect = 'slowed';
              player.statusEffectTimer = Math.max(player.statusEffectTimer, 1.0);
            }
            const cd = this.cooldowns.get(pid);
            if (cd && now - cd.lastMudTickTime >= GAME_CONSTANTS.MUD_PUDDLE_TICK_MS) {
              cd.lastMudTickTime = now;
              this.applyDamage(player, GAME_CONSTANTS.MUD_PUDDLE_DAMAGE, 'lumpur', puddle.ownerId || null);
            }
          } else {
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
    }

    // 3. Update proyektil
    for (const [id, proj] of Array.from(this.projectiles.entries())) {
      proj.lifetime -= dt;
      if (proj.lifetime <= 0) {
        if (proj.weaponType === 'bom') this.explodeBomb(proj);
        else if (proj.weaponType === 'api') this.createPuddle('fire', proj.x, proj.z, proj.shooterId);
        else if (proj.weaponType === 'lumpur') this.createPuddle('mud', proj.x, proj.z, proj.shooterId);
        this.projectiles.delete(id);
        continue;
      }

      proj.x += proj.vx * dt;
      proj.z += proj.vz * dt;

      if (proj.weaponType === 'bom') {
        proj.vy -= 11.0 * dt;
        proj.y += proj.vy * dt;
        if (proj.y <= 0.4) {
          this.explodeBomb(proj);
          this.projectiles.delete(id);
          continue;
        }
      }

      const col = checkArenaCollision(proj.x, proj.z, GAME_CONSTANTS.PROJECTILE_OBSTACLE_RADIUS);
      if (col.collided) {
        if (proj.weaponType === 'batu') {
          const maxBounces = GAME_CONSTANTS.STONE_MAX_BOUNCES || 3;
          if ((proj.bounceCount || 0) < maxBounces) {
            const reflected = reflectVector2D(proj.vx, proj.vz, col.normalX, col.normalZ);
            proj.vx = reflected.vx;
            proj.vz = reflected.vz;
            proj.bounceCount = (proj.bounceCount || 0) + 1;
            proj.hasBounced = true;
            const pushOut = Math.max(0.7, col.penetration + 0.6);
            proj.x += col.normalX * pushOut;
            proj.z += col.normalZ * pushOut;
            this.callbacks.onRockBounce({
              x: proj.x,
              z: proj.z,
              bounceCount: proj.bounceCount,
            });
          } else {
            this.projectiles.delete(id);
            continue;
          }
        } else if (proj.weaponType === 'bom') {
          this.explodeBomb(proj);
          this.projectiles.delete(id);
          continue;
        } else if (proj.weaponType === 'api') {
          this.createPuddle('fire', proj.x, proj.z, proj.shooterId);
          this.projectiles.delete(id);
          continue;
        } else if (proj.weaponType === 'lumpur') {
          this.createPuddle('mud', proj.x, proj.z, proj.shooterId);
          this.projectiles.delete(id);
          continue;
        } else {
          this.projectiles.delete(id);
          continue;
        }
      }

      let hit = false;
      this.players.forEach((target, targetId) => {
        if (hit || targetId === proj.shooterId || target.isDead || target.isShielded) return;
        if (
          distance2D(proj.x, proj.z, target.x, target.z) <=
          GAME_CONSTANTS.PLAYER_RADIUS + GAME_CONSTANTS.PROJECTILE_HIT_RADIUS_BONUS
        ) {
          hit = true;
          this.handleHitPlayer(proj, target, targetId);
          this.projectiles.delete(id);
        }
      });
    }

    this.callbacks.onSync();
  }

  private explodeBomb(proj: ProjectileNetState) {
    const radius = WEAPONS.bom.radiusEfek || 6.2;
    const baseDamage = WEAPONS.bom.damage;
    this.callbacks.onBombExplode({ x: proj.x, z: proj.z, radius });

    this.players.forEach((player) => {
      if (player.isDead || player.isShielded) return;
      const dist = distance2D(proj.x, proj.z, player.x, player.z);
      if (dist <= radius) {
        const factor = 1 - (dist / radius) * 0.35;
        const dmg = Math.round(baseDamage * factor);
        if (dist > 0.1) {
          const knockX = player.x + ((player.x - proj.x) / dist) * 3.2;
          const knockZ = player.z + ((player.z - proj.z) / dist) * 3.2;
          const kCol = checkArenaCollision(knockX, knockZ, GAME_CONSTANTS.PLAYER_RADIUS);
          player.x = kCol.collided ? knockX + kCol.normalX * kCol.penetration : knockX;
          player.z = kCol.collided ? knockZ + kCol.normalZ * kCol.penetration : knockZ;
        }
        this.applyDamage(player, dmg, 'bom', proj.shooterId);
      }
    });
  }

  private createPuddle(type: 'fire' | 'mud', x: number, z: number, ownerId: string) {
    const id = `lpud_${this.puddleCounter++}`;
    this.firePuddles.set(id, {
      id,
      x,
      z,
      puddleType: type,
      ownerId,
      radius: type === 'mud' ? GAME_CONSTANTS.MUD_PUDDLE_RADIUS : GAME_CONSTANTS.FIRE_PUDDLE_RADIUS,
      expiresAt:
        Date.now() +
        (type === 'mud'
          ? GAME_CONSTANTS.MUD_PUDDLE_DURATION_MS
          : GAME_CONSTANTS.FIRE_PUDDLE_DURATION_MS),
    });
  }

  private handleHitPlayer(proj: ProjectileNetState, target: PlayerNetState, targetId: string) {
    const weapon = WEAPONS[proj.weaponType] || WEAPONS.bom;

    if (proj.weaponType === 'bom') {
      this.explodeBomb(proj);
      return;
    }

    if (proj.weaponType === 'es') {
      const cd = this.cooldowns.get(targetId);
      if (!cd || cd.freezeImmunityTimer <= 0) {
        target.statusEffect = 'frozen';
        target.statusEffectTimer = weapon.durasiEfek || 2.5;
        this.callbacks.onStatusEffect({ targetId, type: 'frozen', duration: target.statusEffectTimer });
      }
    } else if (proj.weaponType === 'api') {
      if (target.hp - weapon.damage > GAME_CONSTANTS.BURN_MIN_HP_FLOOR) {
        target.statusEffect = 'burning';
        target.statusEffectTimer = weapon.durasiEfek || 4.0;
        this.callbacks.onStatusEffect({ targetId, type: 'burning', duration: target.statusEffectTimer });
      }
      this.createPuddle('fire', target.x, target.z, proj.shooterId);
    } else if (proj.weaponType === 'lumpur') {
      target.statusEffect = 'slowed';
      target.statusEffectTimer = weapon.durasiEfek || 2.5;
      this.createPuddle('mud', target.x, target.z, proj.shooterId);
      this.callbacks.onStatusEffect({ targetId, type: 'slowed', duration: target.statusEffectTimer });
    } else if (proj.weaponType === 'batu') {
      const len = Math.hypot(proj.vx, proj.vz);
      if (len > 0.1) {
        const knockX = target.x + (proj.vx / len) * 2.8;
        const knockZ = target.z + (proj.vz / len) * 2.8;
        const kCol = checkArenaCollision(knockX, knockZ, GAME_CONSTANTS.PLAYER_RADIUS);
        target.x = kCol.collided ? knockX + kCol.normalX * kCol.penetration : knockX;
        target.z = kCol.collided ? knockZ + kCol.normalZ * kCol.penetration : knockZ;
      }
    }

    this.applyDamage(target, weapon.damage, proj.weaponType, proj.shooterId);
  }

  private applyDamage(
    target: PlayerNetState,
    damage: number,
    weaponType: string,
    shooterId: string | null
  ) {
    if (target.isDead || target.isShielded) return;
    target.hp = Math.max(0, target.hp - damage);

    this.callbacks.onFloatingDamage({
      targetId: target.id,
      damage,
      x: target.x,
      y: 1.8,
      z: target.z,
      weaponType,
    });

    if (target.hp <= 0) {
      target.lives = Math.max(0, target.lives - 1);
      target.isDead = true;
      target.vx = 0;
      target.vz = 0;
      target.statusEffect = 'none';
      target.statusEffectTimer = 0;

      if (shooterId && shooterId !== target.id) {
        const killer = this.players.get(shooterId);
        if (killer) killer.kills += 1;
      }

      this.callbacks.onPlayerKnockout({
        victimId: target.id,
        victimName: target.name,
        killerId: shooterId,
        x: target.x,
        z: target.z,
        livesRemaining: target.lives,
        timestamp: Date.now(),
      });

      if (target.isBot || target.lives > 0) {
        if (target.isBot && target.lives <= 0) target.lives = 2; // Bot terus aktif meramaikan arena
        setTimeout(() => {
          const p = this.players.get(target.id);
          if (!p || p.lives <= 0) return;
          const spawn = this.getFarthestSpawnPoint(target.id);
          p.x = spawn.x;
          p.z = spawn.z;
          p.vx = 0;
          p.vz = 0;
          p.hp = GAME_CONSTANTS.MAX_HP;
          p.isDead = false;
          p.isShielded = true;
          p.shieldTimer = GAME_CONSTANTS.RESPAWN_SHIELD_SECONDS;
          p.shieldActivated = false;
          const cd = this.cooldowns.get(target.id);
          if (cd) {
            cd.spawnX = spawn.x;
            cd.spawnZ = spawn.z;
          }
          this.callbacks.onSync();
        }, 1800);
      } else {
        if (target.id === this.localPlayerId) {
          this.callbacks.onLivesDepleted();
        }
        if (this.callbacks.onPlayerLivesDepleted) {
          this.callbacks.onPlayerLivesDepleted(target.id);
        }
      }
    }
  }

  private updateBot(bot: PlayerNetState, botId: string, now: number) {
    let targetX = 0;
    let targetZ = 0;
    let hasTarget = false;
    let nearestDist = 35;

    this.players.forEach((target, id) => {
      if (id === botId || target.isDead || target.isShielded) return;
      const d = distance2D(bot.x, bot.z, target.x, target.z);
      if (target.isHiddenInGrass && d > GAME_CONSTANTS.GRASS_PROXIMITY_DETECT) return;
      if (d < nearestDist) {
        nearestDist = d;
        targetX = target.x;
        targetZ = target.z;
        hasTarget = true;
      }
    });

    const cd = this.cooldowns.get(botId);

    if (hasTarget) {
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
        bot.vx = perpX * (GAME_CONSTANTS.PLAYER_SPEED * 0.68);
        bot.vz = perpZ * (GAME_CONSTANTS.PLAYER_SPEED * 0.68);
      }

      const weapon = WEAPONS[bot.selectedWeapon] || WEAPONS.bom;
      if (cd && now - cd.lastAttackTime >= (weapon.cooldown + 0.75) * 1000) {
        cd.lastAttackTime = now;
        cd.grassRevealUntil = now + GAME_CONSTANTS.GRASS_REVEAL_SECONDS * 1000;
        this.spawnProjectile(botId, bot.selectedWeapon, bot.x, bot.z, angle);
      }
    } else {
      let patrolAngle = this.botTargetAngles.get(botId);
      if (patrolAngle === undefined || Math.random() < 0.03) {
        patrolAngle = (patrolAngle ?? bot.rotation) + (Math.random() - 0.5) * 1.4;
        this.botTargetAngles.set(botId, patrolAngle);
      }
      bot.rotation = patrolAngle;
      bot.vx = Math.sin(patrolAngle) * (GAME_CONSTANTS.PLAYER_SPEED * 0.55);
      bot.vz = Math.cos(patrolAngle) * (GAME_CONSTANTS.PLAYER_SPEED * 0.55);
    }
  }

  private getFarthestSpawnPoint(excludePlayerId?: string): { x: number; z: number } {
    const activePlayers: Array<{ x: number; z: number }> = [];
    this.players.forEach((p) => {
      if (p.id !== excludePlayerId && !p.isDead) {
        activePlayers.push({ x: p.x, z: p.z });
      }
    });

    if (activePlayers.length === 0) {
      const idx = Math.floor(Math.random() * SPAWN_POINTS.length);
      const chosen = SPAWN_POINTS[idx];
      return { x: chosen.x, z: chosen.z };
    }

    const scoredPoints = SPAWN_POINTS.map((pt) => {
      let minDist = Infinity;
      for (const ap of activePlayers) {
        const d = distance2D(pt.x, pt.z, ap.x, ap.z);
        if (d < minDist) minDist = d;
      }
      return { pt, minDist };
    });

    scoredPoints.sort((a, b) => b.minDist - a.minDist);
    const safeCandidates = scoredPoints.filter((s) => s.minDist >= 14.0);
    const pool = safeCandidates.length >= 3 ? safeCandidates.slice(0, 5) : scoredPoints.slice(0, 3);
    const picked = pool[Math.floor(Math.random() * pool.length)].pt;

    const jitterAngle = Math.random() * Math.PI * 2;
    const jitterDist = 0.8 + Math.random() * 1.0;
    const jx = picked.x + Math.cos(jitterAngle) * jitterDist;
    const jz = picked.z + Math.sin(jitterAngle) * jitterDist;
    const col = checkArenaCollision(jx, jz, GAME_CONSTANTS.PLAYER_RADIUS);

    return col.collided ? { x: picked.x, z: picked.z } : { x: jx, z: jz };
  }
}
