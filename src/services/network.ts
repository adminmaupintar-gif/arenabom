import { Client, Room } from '@colyseus/sdk';
import {
  PlayerNetState,
  ProjectileNetState,
  FirePuddleNetState,
  WeaponType,
  RoomLookupResult,
} from '../../shared/types.ts';
import { checkArenaCollision, GAME_CONSTANTS, isPointInGrassPatch } from '../../shared/arena.ts';
import { soundManager } from './audio.ts';
import { LocalArenaSimulator } from './localArena.ts';
import {
  CloudArenaSession,
  createCloudPrivateRoom,
  lookupCloudRoomByCode,
} from './cloudArena.ts';

export type NetworkStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';
export type TransportMode = 'colyseus' | 'p2p_host' | 'p2p_guest' | 'relay_guest' | 'offline';

export interface FloatingDamageNumber {
  id: string;
  targetId: string;
  damage: number;
  x: number;
  y: number;
  z: number;
  weaponType: string;
  createdAt: number;
}

export interface KnockoutEvent {
  victimId: string;
  victimName: string;
  killerId: string | null;
  x: number;
  z: number;
  livesRemaining: number;
  timestamp: number;
}

export interface ExplosionEffectEvent {
  id: string;
  x: number;
  z: number;
  radius: number;
  color: string;
  createdAt: number;
}

export interface JoinArenaOptions {
  deviceId: string;
  name: string;
  characterId: string;
  colorVariant: number;
  selectedWeapon: WeaponType;
  roomId?: string;
  roomCode?: string;
  isPrivate?: boolean;
}

export function getApiBaseUrl(): string {
  const envUrl = import.meta?.env?.VITE_SERVER_URL;
  if (envUrl && typeof envUrl === 'string' && envUrl.trim() !== '') {
    return envUrl
      .replace(/^ws:\/\//i, 'http://')
      .replace(/^wss:\/\//i, 'https://')
      .replace(/\/+$/, '');
  }
  return '';
}

export class NetworkManager {
  private client: Client;
  private room: Room<any> | null = null;
  private localSimulator: LocalArenaSimulator | null = null;
  private cloudSession: CloudArenaSession | null = null;
  private usingLocalFallback = false;
  private usingCloudMultiplayer = false;
  private transportMode: TransportMode = 'offline';
  private backendAvailableCache: { ok: boolean; checkedAt: number } | null = null;

  private reconnectionToken = '';
  private status: NetworkStatus = 'disconnected';
  private ping = 22;
  private pingSamples: number[] = [];
  private consecutiveHighPings = 0;
  private isWeakConnection = false;
  private inputSeq = 0;
  private localPlayerId = '';
  private roomCode = 'PUBLIK';
  private lastJoinOptions: JoinArenaOptions | null = null;
  private intentionalLeave = false;

  // Input buffer for 60fps local movement & smart throttled networking
  private localInput = { moveX: 0, moveZ: 0, aimAngle: 0 };
  private lastNetworkInputSentAt = 0;
  private lastSentAimAngle = 0;
  private lastSentMoving = false;
  private pendingAttack = false;
  private pendingLocalAttackRevealUntil = 0;
  private lastHudNotifyAt = 0;
  private hudNotifyScheduled = false;

  // Local state cache read directly by Three.js useFrame at 60fps (zero React render overhead!)
  public players: Map<string, PlayerNetState> = new Map();
  public projectiles: Map<string, ProjectileNetState> = new Map();
  public firePuddles: Map<string, FirePuddleNetState> = new Map();
  public floatingDamages: FloatingDamageNumber[] = [];
  public explosions: ExplosionEffectEvent[] = [];
  public recentKnockout: KnockoutEvent | null = null;
  public lastError = '';

  // Listeners (HUD & status)
  private onStateChangeListeners: Set<() => void> = new Set();
  private onStatusChangeListeners: Set<(status: NetworkStatus) => void> = new Set();
  private onLivesDepletedCallback: (() => void) | null = null;

  private pingInterval: ReturnType<typeof setInterval> | null = null;
  private reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
  private localInputInterval: ReturnType<typeof setInterval> | null = null;

  constructor() {
    const serverUrl = this.determineServerUrl();
    this.client = new Client(serverUrl);
  }

  private determineServerUrl(): string {
    const envUrl = import.meta?.env?.VITE_SERVER_URL;
    if (envUrl && typeof envUrl === 'string' && envUrl.trim() !== '') {
      return envUrl;
    }
    if (typeof window !== 'undefined') {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${proto}//${window.location.host}`;
    }
    return 'ws://localhost:3000';
  }

  /**
   * Mendeteksi apakah backend Node/Colyseus aktif (mis. local/Cloud Run) atau hosting statis (mis. Vercel).
   * Memeriksa content-type JSON karena Vercel SPA rewrite membalas HTML 200/404 untuk route tak dikenal.
   */
  public async checkBackendAvailable(forceRefresh = false): Promise<boolean> {
    if (
      !forceRefresh &&
      this.backendAvailableCache &&
      this.backendAvailableCache.ok &&
      Date.now() - this.backendAvailableCache.checkedAt < 30_000
    ) {
      return true;
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 3500) : null;

    try {
      const res = await fetch(`${getApiBaseUrl()}/api/health`, {
        method: 'GET',
        cache: 'no-store',
        signal: controller?.signal,
      });
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('application/json')) {
        this.backendAvailableCache = { ok: false, checkedAt: Date.now() };
        return false;
      }
      const data = await res.json();
      const ok = data?.status === 'ok';
      this.backendAvailableCache = { ok, checkedAt: Date.now() };
      return ok;
    } catch {
      this.backendAvailableCache = { ok: false, checkedAt: Date.now() };
      return false;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  public isUsingLocalFallback(): boolean {
    return this.usingLocalFallback || this.usingCloudMultiplayer;
  }

  public isOfflineMode(): boolean {
    return this.usingLocalFallback && !this.usingCloudMultiplayer;
  }

  public getTransportMode(): TransportMode {
    return this.transportMode;
  }

  public applyLocalLifeRefill(newLives: number): void {
    if (this.cloudSession) {
      this.cloudSession.refillLife(newLives);
      return;
    }
    if (this.localSimulator) {
      this.localSimulator.refillLocalLife(newLives);
      return;
    }
    const local = this.players.get(this.localPlayerId);
    if (local) {
      local.lives = Math.min(GAME_CONSTANTS.MAX_LIVES, Math.max(0, newLives));
      this.notifyHudImmediate();
    }
  }

  public applyLocalWeaponChange(newWeapon: WeaponType): void {
    if (this.cloudSession) {
      this.cloudSession.changeWeapon(newWeapon);
      return;
    }
    if (this.localSimulator) {
      this.localSimulator.changeLocalWeapon(newWeapon);
      return;
    }
    const local = this.players.get(this.localPlayerId);
    if (local) {
      local.selectedWeapon = newWeapon;
      this.notifyHudImmediate();
    }
  }

  public getStatus(): NetworkStatus {
    return this.status;
  }

  public getPing(): number {
    return this.ping;
  }

  public getRoomCode(): string {
    return this.roomCode;
  }

  public getIsWeakConnection(): boolean {
    return this.isWeakConnection;
  }

  public getLocalPlayerId(): string {
    return this.localPlayerId;
  }

  public getLocalPlayer(): PlayerNetState | undefined {
    return this.players.get(this.localPlayerId);
  }

  public subscribeState(listener: () => void): () => void {
    this.onStateChangeListeners.add(listener);
    return () => this.onStateChangeListeners.delete(listener);
  }

  public subscribeStatus(listener: (status: NetworkStatus) => void): () => void {
    this.onStatusChangeListeners.add(listener);
    return () => this.onStatusChangeListeners.delete(listener);
  }

  public setOnLivesDepleted(callback: () => void): void {
    this.onLivesDepletedCallback = callback;
  }

  private notifyHudImmediate() {
    this.lastHudNotifyAt = performance.now();
    for (const listener of this.onStateChangeListeners) {
      listener();
    }
  }

  private notifyHudThrottled() {
    const now = performance.now();
    if (now - this.lastHudNotifyAt >= 90) {
      this.notifyHudImmediate();
    } else if (!this.hudNotifyScheduled) {
      this.hudNotifyScheduled = true;
      setTimeout(() => {
        this.hudNotifyScheduled = false;
        this.notifyHudImmediate();
      }, 95);
    }
  }

  private setStatus(status: NetworkStatus) {
    this.status = status;
    for (const listener of this.onStatusChangeListeners) {
      listener(status);
    }
  }

  public async createPrivateRoom(hostName: string): Promise<{
    ok: boolean;
    roomCode?: string;
    roomId?: string;
    hostName?: string;
    isLocalMode?: boolean;
    error?: string;
  }> {
    const backendLive = await this.checkBackendAvailable();

    if (backendLive) {
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/rooms/create`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hostName }),
        });
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const data = await res.json();
          if (res.ok && data.roomCode && data.roomId) {
            return {
              ok: true,
              roomCode: data.roomCode,
              roomId: data.roomId,
              hostName: data.hostName,
              isLocalMode: false,
            };
          }
          if (res.status >= 400 && res.status < 500 && data?.error) {
            return { ok: false, error: data.error };
          }
        }
      } catch (err) {
        console.warn('[NetworkManager] Server Colyseus tidak merespons, beralih ke Cloud Room:', err);
      }
    }

    // Hosting statis (Vercel / Cloudflare / dll): gunakan Firestore Cloud Room nyata lintas perangkat!
    return await createCloudPrivateRoom(hostName);
  }

  public async lookupRoomByCode(code: string): Promise<RoomLookupResult> {
    const cleaned = code.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '');
    if (cleaned.length < 4 || cleaned.length > 8) {
      return { exists: false, error: 'Masukkan 4–8 karakter kode room huruf/angka.' };
    }

    const backendLive = await this.checkBackendAvailable();

    if (backendLive) {
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/rooms/${encodeURIComponent(cleaned)}`);
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const data = await res.json();
          if (res.ok && data?.exists) {
            return data as RoomLookupResult;
          }
          if (res.status === 404 || res.status === 400) {
            // Cek Firestore Cloud Room bila kode dibuat via Cloud Room
            const cloudRes = await lookupCloudRoomByCode(cleaned);
            if (cloudRes.exists) return cloudRes;
            return { exists: false, error: data?.error || 'Kode room tidak ditemukan.' };
          }
        }
      } catch (err) {
        console.warn('[NetworkManager] Lookup server gagal, memeriksa Cloud Room:', err);
      }
    }

    // Vercel / Static Hosting: selalu verifikasi kode room secara nyata di Firestore!
    return await lookupCloudRoomByCode(cleaned);
  }

  private pushBombExplosion(x: number, z: number, radius: number) {
    soundManager.playBombExplode();
    const fx: ExplosionEffectEvent = {
      id: 'exp_' + Math.random().toString(36).slice(2),
      x,
      z,
      radius: radius || 4.5,
      color: '#f97316',
      createdAt: Date.now(),
    };
    this.explosions.push(fx);
    setTimeout(() => {
      this.explosions = this.explosions.filter((e) => e.id !== fx.id);
    }, 650);
  }

  private pushRockBounce(x: number, z: number) {
    soundManager.playRockBounce();
    const fx: ExplosionEffectEvent = {
      id: 'bnc_' + Math.random().toString(36).slice(2),
      x,
      z,
      radius: 1.8,
      color: '#e2e8f0',
      createdAt: Date.now(),
    };
    this.explosions.push(fx);
    setTimeout(() => {
      this.explosions = this.explosions.filter((e) => e.id !== fx.id);
    }, 400);
  }

  private pushFloatingDamage(data: {
    targetId: string;
    damage: number;
    x: number;
    y?: number;
    z: number;
    weaponType: string;
  }) {
    soundManager.playHit();
    const dmg: FloatingDamageNumber = {
      id: 'dmg_' + Math.random(),
      targetId: data.targetId,
      damage: data.damage,
      x: data.x,
      y: data.y || 1.8,
      z: data.z,
      weaponType: data.weaponType,
      createdAt: Date.now(),
    };
    this.floatingDamages.push(dmg);
    setTimeout(() => {
      this.floatingDamages = this.floatingDamages.filter((d) => d.id !== dmg.id);
      this.notifyHudThrottled();
    }, 1400);
    this.notifyHudImmediate();
  }

  private async startCloudMultiplayer(joinOptions: JoinArenaOptions): Promise<boolean> {
    this.stopPingLoop();
    this.stopNetworkInputLoop();
    if (this.localSimulator) {
      this.localSimulator.stop();
      this.localSimulator = null;
    }
    if (this.cloudSession) {
      this.cloudSession.stop();
      this.cloudSession = null;
    }

    this.usingLocalFallback = false;
    this.usingCloudMultiplayer = true;

    const derivedCode = joinOptions.roomCode
      ? joinOptions.roomCode.toUpperCase()
      : joinOptions.roomId && joinOptions.roomId.startsWith('cloud_')
      ? joinOptions.roomId.replace(/^cloud_/, '').toUpperCase()
      : undefined;

    const isPrivate = Boolean(joinOptions.isPrivate || derivedCode);

    const createAndStartSession = async () => {
      const session = new CloudArenaSession(this.players, this.projectiles, this.firePuddles, {
        onStatusChange: (s) => this.setStatus(s),
        onTransportMode: (mode) => {
          this.transportMode = mode;
          this.notifyHudThrottled();
        },
        onPing: (pingMs, weak) => {
          this.ping = pingMs;
          this.isWeakConnection = weak;
          this.notifyHudThrottled();
        },
        onBombExplode: (d) => this.pushBombExplosion(d.x, d.z, d.radius),
        onRockBounce: (d) => this.pushRockBounce(d.x, d.z),
        onStatusEffect: (d) => {
          if (d.type === 'frozen') soundManager.playIceFreeze();
        },
        onFloatingDamage: (d) => this.pushFloatingDamage(d),
        onPlayerKnockout: (d) => {
          soundManager.playKnockoutStars();
          this.recentKnockout = { ...d, timestamp: Date.now() };
          this.notifyHudImmediate();
        },
        onLivesDepleted: () => {
          if (this.onLivesDepletedCallback) {
            this.onLivesDepletedCallback();
          }
        },
        onSync: (immediate) => {
          if (immediate) this.notifyHudImmediate();
          else this.notifyHudThrottled();
        },
      });

      const result = await session.start({
        deviceId: joinOptions.deviceId,
        name: joinOptions.name,
        characterId: joinOptions.characterId,
        colorVariant: joinOptions.colorVariant,
        selectedWeapon: joinOptions.selectedWeapon,
        roomCode: derivedCode,
        isPrivate,
      });

      return { session, result };
    };

    let attempt = await createAndStartSession();
    if (!attempt.result.ok && !isPrivate && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
      attempt.session.stop();
      await new Promise((r) => setTimeout(r, 450));
      attempt = await createAndStartSession();
    }

    if (!attempt.result.ok) {
      attempt.session.stop();
      this.usingCloudMultiplayer = false;
      const isBrowserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (!isPrivate && isBrowserOffline) {
        return this.startLocalArenaFallback(joinOptions);
      }
      this.lastError =
        attempt.result.error ||
        (isPrivate
          ? 'Gagal bergabung ke room privat. Pastikan kode room masih aktif!'
          : 'Gagal terhubung ke server arena online. Periksa koneksi internetmu lalu tekan Coba Lagi.');
      this.setStatus('disconnected');
      return false;
    }

    this.cloudSession = attempt.session;
    this.localPlayerId = attempt.session.localPlayerId;
    this.roomCode = attempt.session.roomCode;
    this.transportMode = attempt.session.role === 'host' ? 'p2p_host' : 'p2p_guest';
    this.startNetworkInputLoop();
    this.notifyHudImmediate();
    return true;
  }

  public joinOfflineBotArena(joinOptions: JoinArenaOptions): boolean {
    this.intentionalLeave = false;
    this.lastError = '';
    this.lastJoinOptions = joinOptions;
    return this.startLocalArenaFallback(joinOptions);
  }

  private startLocalArenaFallback(joinOptions: JoinArenaOptions): boolean {
    this.stopPingLoop();
    this.stopNetworkInputLoop();
    if (this.cloudSession) {
      this.cloudSession.stop();
      this.cloudSession = null;
    }
    if (this.localSimulator) {
      this.localSimulator.stop();
      this.localSimulator = null;
    }

    this.usingCloudMultiplayer = false;
    this.usingLocalFallback = true;
    this.transportMode = 'offline';
    const derivedCode =
      joinOptions.roomCode ||
      (joinOptions.roomId && joinOptions.roomId.startsWith('local_')
        ? joinOptions.roomId.replace(/^local_/, '').toUpperCase()
        : 'OFFLINE');
    this.roomCode = derivedCode || 'OFFLINE';
    this.ping = 14;
    this.isWeakConnection = false;

    this.localSimulator = new LocalArenaSimulator(
      this.players,
      this.projectiles,
      this.firePuddles,
      {
        onBombExplode: (d) => this.pushBombExplosion(d.x, d.z, d.radius),
        onRockBounce: (d) => this.pushRockBounce(d.x, d.z),
        onStatusEffect: (d) => {
          if (d.type === 'frozen') soundManager.playIceFreeze();
        },
        onFloatingDamage: (d) => this.pushFloatingDamage(d),
        onPlayerKnockout: (d) => {
          soundManager.playKnockoutStars();
          this.recentKnockout = { ...d, timestamp: Date.now() };
          this.notifyHudImmediate();
        },
        onLivesDepleted: () => {
          if (this.onLivesDepletedCallback) {
            this.onLivesDepletedCallback();
          }
        },
        onSync: () => {
          this.ping = 12 + Math.floor(Math.random() * 6);
          this.notifyHudThrottled();
        },
      }
    );

    this.localSimulator.start({
      deviceId: joinOptions.deviceId,
      name: joinOptions.name,
      characterId: joinOptions.characterId,
      colorVariant: joinOptions.colorVariant,
      selectedWeapon: joinOptions.selectedWeapon,
      roomCode: this.roomCode,
      isPrivate: Boolean(joinOptions.isPrivate),
    });

    this.localPlayerId = this.localSimulator.localPlayerId;
    this.setStatus('connected');
    this.notifyHudImmediate();
    return true;
  }

  public async joinArena(joinOptions: JoinArenaOptions): Promise<boolean> {
    try {
      this.intentionalLeave = false;
      this.lastError = '';
      this.lastJoinOptions = joinOptions;
      this.pingSamples = [];
      this.consecutiveHighPings = 0;
      this.ping = 22;
      this.isWeakConnection = false;

      if (this.reconnectTimeout) {
        clearTimeout(this.reconnectTimeout);
        this.reconnectTimeout = null;
      }
      if (this.cloudSession) {
        this.cloudSession.stop();
        this.cloudSession = null;
      }
      if (this.localSimulator) {
        this.localSimulator.stop();
        this.localSimulator = null;
      }
      this.usingLocalFallback = false;
      this.usingCloudMultiplayer = false;

      if (this.room) {
        try {
          this.room.send('graceful_leave');
          await this.room.leave();
        } catch {
          // ignore
        }
        this.room = null;
      }

      this.setStatus('connecting');

      const { roomId, roomCode: _rc, isPrivate: _isPriv, ...playerOptions } = joinOptions;
      const isExplicitCloudRoom = Boolean(roomId && roomId.startsWith('cloud_'));
      const backendLive = isExplicitCloudRoom ? false : await this.checkBackendAvailable(true);

      // Saat berjalan di Vercel / hosting statis (tanpa Node Colyseus), sambungkan lewat Cloud Multiplayer!
      if (isExplicitCloudRoom || !backendLive) {
        return await this.startCloudMultiplayer(joinOptions);
      }

      const tryConnectWs = async () => {
        if (roomId && roomId.trim() !== '') {
          return await this.client.joinById(roomId.trim(), playerOptions);
        }
        return await this.client.joinOrCreate('arena', {
          ...playerOptions,
          isPrivate: false,
        });
      };

      try {
        this.room = await tryConnectWs();
      } catch (firstErr: any) {
        await new Promise((r) => setTimeout(r, 600));
        try {
          this.room = await tryConnectWs();
        } catch (wsErr: any) {
          if (roomId && roomId.trim() !== '') {
            this.lastError =
              wsErr?.message ||
              firstErr?.message ||
              'Room privat tidak ditemukan, sudah penuh (maks 20 pemain), atau sudah ditutup.';
            this.setStatus('disconnected');
            return false;
          }
          console.warn('[NetworkManager] Koneksi WebSocket publik gagal, beralih ke Cloud Multiplayer:', wsErr);
          return await this.startCloudMultiplayer(joinOptions);
        }
      }

      this.localPlayerId = this.room.sessionId;
      this.reconnectionToken = this.room.reconnectionToken || '';
      this.transportMode = 'colyseus';
      this.setStatus('connected');

      this.setupRoomEvents();
      this.startPingLoop();
      this.startNetworkInputLoop();
      this.notifyHudImmediate();

      return true;
    } catch (err: any) {
      console.error('[NetworkManager] Gagal terhubung ke arena:', err);
      this.lastError = err?.message || 'Gagal menyambungkan ke ruang arena.';
      this.setStatus('disconnected');
      return false;
    }
  }

  private setupRoomEvents() {
    if (!this.room) return;

    this.room.onStateChange((state: any) => {
      if (typeof state.roomCode === 'string' && state.roomCode) {
        this.roomCode = state.roomCode;
      }

      let hudRelevantChange = false;
      const prevCount = this.players.size;

      // 1. Sync Players
      if (state.players) {
        const currentIds = new Set<string>();
        state.players.forEach((p: any, key: string) => {
          currentIds.add(key);
          const existing = this.players.get(key);
          if (existing) {
            if (key === this.localPlayerId) {
              const dx = p.x - existing.x;
              const dz = p.z - existing.z;
              const dist = Math.hypot(dx, dz);
              const serverCaughtUp = (p.lastProcessedSeq || 0) >= this.inputSeq - 1;

              if (p.isDead || (!existing.isDead && dist > 6.5)) {
                existing.x = p.x;
                existing.z = p.z;
              } else if (serverCaughtUp && dist > 0.35) {
                existing.x += dx * 0.18;
                existing.z += dz * 0.18;
              }

              if (
                existing.hp !== p.hp ||
                existing.lives !== p.lives ||
                existing.selectedWeapon !== p.selectedWeapon ||
                existing.isHiddenInGrass !== Boolean(p.isHiddenInGrass) ||
                existing.statusEffect !== p.statusEffect ||
                existing.isDead !== p.isDead
              ) {
                hudRelevantChange = true;
              }
            } else {
              if (existing.isHiddenInGrass !== Boolean(p.isHiddenInGrass) || existing.isDead !== p.isDead) {
                hudRelevantChange = true;
              }
              existing.x = p.x;
              existing.z = p.z;
              existing.rotation = p.rotation;
              existing.vx = p.vx;
              existing.vz = p.vz;
            }

            existing.hp = p.hp;
            existing.maxHp = p.maxHp;
            existing.lives = p.lives;
            existing.selectedWeapon = p.selectedWeapon;
            existing.statusEffect = p.statusEffect;
            existing.statusEffectTimer = p.statusEffectTimer;
            existing.isShielded = p.isShielded;
            existing.shieldTimer = p.shieldTimer;
            existing.shieldActivated = Boolean(p.shieldActivated);
            existing.isHiddenInGrass = Boolean(p.isHiddenInGrass);
            existing.isDead = p.isDead;
            existing.kills = p.kills;
            existing.activeEmoji = p.activeEmoji;
            existing.lastProcessedSeq = p.lastProcessedSeq;
          } else {
            hudRelevantChange = true;
            this.players.set(key, {
              id: p.id,
              deviceId: p.deviceId,
              name: p.name,
              characterId: p.characterId,
              colorVariant: p.colorVariant,
              x: p.x,
              z: p.z,
              rotation: p.rotation,
              vx: p.vx,
              vz: p.vz,
              hp: p.hp,
              maxHp: p.maxHp,
              lives: p.lives,
              selectedWeapon: p.selectedWeapon,
              statusEffect: p.statusEffect,
              statusEffectTimer: p.statusEffectTimer,
              isShielded: p.isShielded,
              shieldTimer: p.shieldTimer,
              shieldActivated: Boolean(p.shieldActivated),
              isHiddenInGrass: Boolean(p.isHiddenInGrass),
              isDead: p.isDead,
              kills: p.kills,
              ping: p.ping,
              isBot: p.isBot,
              activeEmoji: p.activeEmoji,
              lastProcessedSeq: p.lastProcessedSeq,
            });
          }
        });

        for (const id of Array.from(this.players.keys())) {
          if (!currentIds.has(id)) {
            this.players.delete(id);
            hudRelevantChange = true;
          }
        }
      }

      if (this.players.size !== prevCount) hudRelevantChange = true;

      // 2. Sync Projectiles
      if (state.projectiles) {
        const currentProjIds = new Set<string>();
        state.projectiles.forEach((proj: any, key: string) => {
          currentProjIds.add(key);
          if (!this.projectiles.has(key)) {
            const shooter = this.players.get(proj.shooterId);
            if (shooter) {
              shooter.lastAttackAt = Date.now();
            }
          }
          this.projectiles.set(key, {
            id: proj.id,
            shooterId: proj.shooterId,
            weaponType: proj.weaponType,
            x: proj.x,
            y: proj.y,
            z: proj.z,
            vx: proj.vx,
            vy: proj.vy,
            vz: proj.vz,
            hasBounced: proj.hasBounced,
            bounceCount: proj.bounceCount || 0,
            createdAt: proj.createdAt,
            lifetime: proj.lifetime,
          });
        });
        for (const id of Array.from(this.projectiles.keys())) {
          if (!currentProjIds.has(id)) {
            this.projectiles.delete(id);
          }
        }
      }

      // 3. Sync Fire & Mud Puddles
      if (state.firePuddles) {
        const currentPuddleIds = new Set<string>();
        state.firePuddles.forEach((pud: any, key: string) => {
          currentPuddleIds.add(key);
          this.firePuddles.set(key, {
            id: pud.id,
            x: pud.x,
            z: pud.z,
            radius: pud.radius,
            expiresAt: pud.expiresAt,
            puddleType: pud.puddleType === 'mud' ? 'mud' : 'fire',
            ownerId: pud.ownerId || '',
          });
        });
        for (const id of Array.from(this.firePuddles.keys())) {
          if (!currentPuddleIds.has(id)) {
            this.firePuddles.delete(id);
          }
        }
      }

      if (hudRelevantChange) {
        this.notifyHudImmediate();
      } else {
        this.notifyHudThrottled();
      }
    });

    this.room.onMessage('bomb_explode', (data: { x: number; z: number; radius: number }) => {
      this.pushBombExplosion(data.x, data.z, data.radius);
    });

    this.room.onMessage('rock_bounce', (data: { x: number; z: number }) => {
      this.pushRockBounce(data.x, data.z);
    });

    this.room.onMessage('status_effect', (data: { targetId: string; type: string }) => {
      if (data.type === 'frozen') {
        soundManager.playIceFreeze();
      }
    });

    this.room.onMessage('floating_damage', (data: any) => {
      this.pushFloatingDamage(data);
    });

    this.room.onMessage('player_knockout', (data: KnockoutEvent) => {
      soundManager.playKnockoutStars();
      this.recentKnockout = { ...data, timestamp: Date.now() };
      this.notifyHudImmediate();
    });

    this.room.onMessage('lives_depleted', () => {
      if (this.onLivesDepletedCallback) {
        this.onLivesDepletedCallback();
      }
    });

    this.room.onMessage('pong', (sentPerfTime: number) => {
      const rawRtt = performance.now() - sentPerfTime;
      if (!Number.isFinite(rawRtt) || rawRtt < 0 || rawRtt > 1800) return;

      const sample = Math.max(4, Math.round(rawRtt));

      if (sample > 280) {
        this.consecutiveHighPings += 1;
      } else {
        this.consecutiveHighPings = 0;
      }

      if (this.pingSamples.length >= 4) {
        const sortedPrev = [...this.pingSamples].sort((a, b) => a - b);
        const baseline = sortedPrev[Math.floor(sortedPrev.length / 2)];
        if (sample > Math.max(115, baseline * 2.4) && this.consecutiveHighPings < 3) {
          return;
        }
      }

      this.pingSamples.push(sample);
      if (this.pingSamples.length > 10) this.pingSamples.shift();

      const sorted = [...this.pingSamples].sort((a, b) => a - b);
      const trimmed = sorted.length >= 5 ? sorted.slice(1, -1) : sorted;
      const trimmedMean = trimmed.reduce((acc, v) => acc + v, 0) / trimmed.length;

      const emaTarget = Math.round(this.ping * 0.78 + trimmedMean * 0.22);
      const maxDelta = this.consecutiveHighPings >= 3 ? 40 : 6;
      const stepDelta = Math.max(-maxDelta, Math.min(maxDelta, emaTarget - this.ping));
      this.ping = Math.max(4, this.ping + stepDelta);

      this.isWeakConnection = this.consecutiveHighPings >= 3 && this.ping > 260;
      this.notifyHudThrottled();
    });

    this.room.onLeave((code) => {
      console.log(`[NetworkManager] Koneksi terputus (code ${code})`);
      this.stopPingLoop();
      this.stopNetworkInputLoop();
      if (this.intentionalLeave || this.usingLocalFallback || this.usingCloudMultiplayer) return;

      this.setStatus('reconnecting');
      this.attemptReconnect();
    });

    this.room.onError((code, message) => {
      console.error(`[NetworkManager] Room error: ${code} - ${message}`);
    });
  }

  private attemptReconnect() {
    if (this.reconnectTimeout) clearTimeout(this.reconnectTimeout);
    this.reconnectTimeout = setTimeout(async () => {
      if (this.intentionalLeave || this.usingLocalFallback || this.usingCloudMultiplayer) return;
      try {
        if (this.reconnectionToken) {
          this.room = await this.client.reconnect(this.reconnectionToken);
          this.localPlayerId = this.room.sessionId;
          this.reconnectionToken = this.room.reconnectionToken || this.reconnectionToken;
          this.setStatus('connected');
          this.setupRoomEvents();
          this.startPingLoop();
          this.startNetworkInputLoop();
          this.notifyHudImmediate();
          return;
        }
      } catch {
        // Fallback join ulang jika sesi lama kedaluwarsa
      }

      if (this.lastJoinOptions) {
        const ok = await this.joinArena(this.lastJoinOptions);
        if (!ok && !this.intentionalLeave) {
          this.setStatus('reconnecting');
          this.attemptReconnect();
        }
      }
    }, 1500);
  }

  private startPingLoop() {
    this.stopPingLoop();
    setTimeout(() => {
      if (this.room && this.status === 'connected') {
        this.room.send('ping', performance.now());
      }
    }, 350);
    setTimeout(() => {
      if (this.room && this.status === 'connected') {
        this.room.send('ping', performance.now());
      }
    }, 750);
    this.pingInterval = setInterval(() => {
      if (this.room && this.status === 'connected') {
        this.room.send('ping', performance.now());
      }
    }, 1000);
  }

  private stopPingLoop() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  private startNetworkInputLoop() {
    this.stopNetworkInputLoop();
    this.localInputInterval = setInterval(() => {
      const hasColyseus = Boolean(this.room && this.status === 'connected');
      const hasCloudGuest = Boolean(
        this.cloudSession &&
          this.cloudSession.role === 'guest' &&
          (this.status === 'connected' || this.status === 'reconnecting')
      );
      if (!hasColyseus && !hasCloudGuest) return;

      const { moveX, moveZ, aimAngle } = this.localInput;
      const isMoving = Math.hypot(moveX, moveZ) > 0.05;
      const now = performance.now();
      let aimDiff = Math.abs(aimAngle - this.lastSentAimAngle);
      if (aimDiff > Math.PI) aimDiff = Math.PI * 2 - aimDiff;
      const aimChanged = aimDiff > 0.08 && now - this.lastNetworkInputSentAt > 65;

      if (
        this.pendingAttack ||
        isMoving ||
        this.lastSentMoving ||
        aimChanged ||
        now - this.lastNetworkInputSentAt > 450
      ) {
        this.inputSeq++;
        this.lastNetworkInputSentAt = now;
        this.lastSentAimAngle = aimAngle;
        this.lastSentMoving = isMoving;
        const attack = this.pendingAttack;
        this.pendingAttack = false;

        if (this.cloudSession) {
          this.cloudSession.sendInput(moveX, moveZ, aimAngle, attack, this.inputSeq);
        } else if (this.room) {
          this.room.send('input', {
            seq: this.inputSeq,
            moveX,
            moveZ,
            aimAngle,
            attack,
            timestamp: Date.now(),
          });
        }
      }
    }, 45);
  }

  private stopNetworkInputLoop() {
    if (this.localInputInterval) {
      clearInterval(this.localInputInterval);
      this.localInputInterval = null;
    }
  }

  public stepLocalPrediction(dt: number) {
    const local = this.players.get(this.localPlayerId);
    if (!local || local.isDead || local.statusEffect === 'frozen') return;

    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    const { moveX, moveZ, aimAngle } = this.localInput;
    const mag = Math.hypot(moveX, moveZ);

    if (mag > 0.05) {
      const speed =
        local.statusEffect === 'slowed'
          ? GAME_CONSTANTS.PLAYER_SLOW_SPEED
          : GAME_CONSTANTS.PLAYER_SPEED;
      const normX = moveX / Math.max(1, mag);
      const normZ = moveZ / Math.max(1, mag);
      local.vx = normX * speed;
      local.vz = normZ * speed;
      local.rotation = aimAngle;

      const nextX = local.x + local.vx * clampedDt;
      const nextZ = local.z + local.vz * clampedDt;
      const col = checkArenaCollision(nextX, nextZ, GAME_CONSTANTS.PLAYER_RADIUS);
      if (!col.collided) {
        local.x = nextX;
        local.z = nextZ;
      } else {
        local.x = nextX + col.normalX * col.penetration;
        local.z = nextZ + col.normalZ * col.penetration;
      }
    } else {
      local.vx = 0;
      local.vz = 0;
      local.rotation = aimAngle;
    }

    const now = Date.now();
    const inGrass =
      !local.isDead &&
      local.statusEffect !== 'burning' &&
      now > this.pendingLocalAttackRevealUntil &&
      isPointInGrassPatch(local.x, local.z) !== null;
    if (local.isHiddenInGrass !== inGrass) {
      local.isHiddenInGrass = inGrass;
      this.notifyHudThrottled();
    }
  }

  public updateLocalAim(aimAngle: number) {
    if (!Number.isFinite(aimAngle)) return;
    this.localInput.aimAngle = aimAngle;
    const local = this.players.get(this.localPlayerId);
    if (local && !local.isDead && local.statusEffect !== 'frozen') {
      local.rotation = aimAngle;
    }
  }

  public sendInput(moveX: number, moveZ: number, aimAngle: number, attack: boolean) {
    const wasMoving = Math.hypot(this.localInput.moveX, this.localInput.moveZ) > 0.05;
    const nowMoving = Math.hypot(moveX, moveZ) > 0.05;

    this.localInput = { moveX, moveZ, aimAngle };

    if (attack) {
      soundManager.playThrow();
      this.pendingAttack = true;
      this.pendingLocalAttackRevealUntil = Date.now() + GAME_CONSTANTS.GRASS_REVEAL_SECONDS * 1000;
      const local = this.players.get(this.localPlayerId);
      if (local) {
        local.lastAttackAt = Date.now();
        local.rotation = aimAngle;
      }
    }

    if (this.localSimulator) {
      this.pendingAttack = false;
      this.localSimulator.handleLocalInput(moveX, moveZ, aimAngle, attack);
      return;
    }

    if (this.cloudSession) {
      if (this.cloudSession.role === 'host') {
        this.pendingAttack = false;
        this.inputSeq++;
        this.cloudSession.sendInput(moveX, moveZ, aimAngle, attack, this.inputSeq);
        return;
      }
      if (attack || wasMoving !== nowMoving) {
        this.inputSeq++;
        this.lastNetworkInputSentAt = performance.now();
        this.lastSentAimAngle = aimAngle;
        this.lastSentMoving = nowMoving;
        this.pendingAttack = false;
        this.cloudSession.sendInput(moveX, moveZ, aimAngle, attack, this.inputSeq);
      }
      return;
    }

    if ((attack || wasMoving !== nowMoving) && this.room && this.status === 'connected') {
      this.inputSeq++;
      this.lastNetworkInputSentAt = performance.now();
      this.lastSentAimAngle = aimAngle;
      this.lastSentMoving = nowMoving;
      this.pendingAttack = false;
      this.room.send('input', {
        seq: this.inputSeq,
        moveX,
        moveZ,
        aimAngle,
        attack,
        timestamp: Date.now(),
      });
    }
  }

  public sendEmoji(emoji: string) {
    if (this.cloudSession) {
      this.cloudSession.sendEmoji(emoji);
      return;
    }
    if (this.localSimulator) {
      this.localSimulator.sendEmoji(emoji);
      return;
    }
    if (!this.room || this.status !== 'connected') return;
    this.room.send('emoji', { emoji });
  }

  public leave() {
    this.intentionalLeave = true;
    this.stopPingLoop();
    this.stopNetworkInputLoop();
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    if (this.cloudSession) {
      this.cloudSession.stop();
      this.cloudSession = null;
    }
    if (this.localSimulator) {
      this.localSimulator.stop();
      this.localSimulator = null;
    }
    this.usingLocalFallback = false;
    this.usingCloudMultiplayer = false;

    if (this.room) {
      try {
        this.room.send('graceful_leave');
        this.room.leave();
      } catch {
        // ignore
      }
      this.room = null;
    }
    this.reconnectionToken = '';
    this.setStatus('disconnected');
    this.roomCode = 'PUBLIK';
    this.players.clear();
    this.projectiles.clear();
    this.firePuddles.clear();
    this.explosions = [];
    this.localInput = { moveX: 0, moveZ: 0, aimAngle: 0 };
  }
}

export const networkManager = new NetworkManager();
