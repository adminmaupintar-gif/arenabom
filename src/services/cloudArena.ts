import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase.ts';
import { GAME_CONSTANTS, checkArenaCollision, isPointInGrassPatch } from '../../shared/arena.ts';
import { WEAPONS } from '../../shared/weapons.ts';
import {
  FirePuddleNetState,
  PlayerNetState,
  ProjectileNetState,
  RoomLookupResult,
  WeaponType,
} from '../../shared/types.ts';
import { LocalArenaSimulator, SimulatorSnapshot } from './localArena.ts';

const PEER_SESSION_KEY = 'maupintar_cloud_peer_id_v1';
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PUBLIC_SHARDS = ['PUB_01', 'PUB_02', 'PUB_03', 'PUB_04', 'PUB_05'];

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

// Kalibrasi offset jam server Firestore (ms) agar perangkat dengan jam lokal salah tidak memecah room
let knownServerClockOffsetMs = 0;
let serverClockCalibrated = false;

export function calibrateServerClockOffset(serverTimestampMs: number): void {
  if (!Number.isFinite(serverTimestampMs) || serverTimestampMs <= 0) return;
  const sampleOffset = serverTimestampMs - Date.now();
  if (!serverClockCalibrated) {
    knownServerClockOffsetMs = sampleOffset;
    serverClockCalibrated = true;
  } else {
    knownServerClockOffsetMs = Math.round(knownServerClockOffsetMs * 0.6 + sampleOffset * 0.4);
  }
}

export function getCalibratedServerNowMs(): number {
  return Date.now() + (serverClockCalibrated ? knownServerClockOffsetMs : 0);
}

export function isServerClockCalibrated(): boolean {
  return serverClockCalibrated;
}

export function resetServerClockCalibrationForTest(): void {
  knownServerClockOffsetMs = 0;
  serverClockCalibrated = false;
}

function clampColorVariant(raw: unknown): number {
  const n = Math.round(Number(raw) || 0);
  return Math.max(0, Math.min(10, n));
}

export function getOrCreateSessionPeerId(): string {
  if (typeof window === 'undefined') {
    return 'p_' + Math.random().toString(36).slice(2, 10);
  }
  try {
    const existing = window.sessionStorage?.getItem(PEER_SESSION_KEY);
    if (existing && /^[a-zA-Z0-9_\-]{6,32}$/.test(existing)) {
      return existing;
    }
    const created =
      'p_' +
      Math.random().toString(36).slice(2, 8) +
      '_' +
      Date.now().toString(36).slice(-4);
    window.sessionStorage?.setItem(PEER_SESSION_KEY, created);
    return created;
  } catch {
    return 'p_' + Math.random().toString(36).slice(2, 10);
  }
}

export const CLOUD_PEER_ID = getOrCreateSessionPeerId();

function sanitizeValidId(raw: string, fallback: string, maxLen = 40): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, maxLen);
  return cleaned.length >= 1 ? cleaned : fallback;
}

function sanitizeRoomDisplayName(raw: string, fallback = 'Pemain'): string {
  const cleaned = (raw || '').trim().replace(/\s+/g, ' ').slice(0, 12);
  return cleaned.length >= 1 ? cleaned : fallback;
}

function sanitizeRoomCode(raw: string): string {
  return (raw || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 16);
}

function generateSixCharCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

function normalizeAngle(rad: number): number {
  if (!Number.isFinite(rad)) return 0;
  let a = rad % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return Number(a.toFixed(4));
}

function clampMove(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Number(Math.max(-1.5, Math.min(1.5, v)).toFixed(3));
}

function round2(n: number): number {
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function timestampToMs(ts: unknown): number {
  if (!ts) return 0;
  if (ts instanceof Timestamp) return ts.toMillis();
  if (typeof (ts as any)?.toMillis === 'function') return (ts as any).toMillis();
  if (typeof (ts as any)?.seconds === 'number') return (ts as any).seconds * 1000;
  return 0;
}

export interface CloudCreateRoomResult {
  ok: boolean;
  roomCode?: string;
  roomId?: string;
  hostName?: string;
  isLocalMode?: boolean;
  error?: string;
}

export async function createCloudPrivateRoom(hostName: string): Promise<CloudCreateRoomResult> {
  const safeHostName = sanitizeRoomDisplayName(hostName, 'Host');

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateSixCharCode();
    const roomRef = doc(db, 'arena_rooms', code);
    try {
      const existing = await getDoc(roomRef);
      if (existing.exists()) {
        continue;
      }
      await setDoc(roomRef, {
        roomCode: code,
        hostPeerId: CLOUD_PEER_ID,
        hostName: safeHostName,
        isPrivate: true,
        status: 'open',
        playerCount: 1,
        maxPlayers: GAME_CONSTANTS.MAX_PLAYERS_PER_ROOM,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        ok: true,
        roomCode: code,
        roomId: `cloud_${code}`,
        hostName: safeHostName,
        isLocalMode: false,
      };
    } catch (err) {
      if (attempt === 4) {
        console.error('[CloudArena] Gagal membuat room Firestore:', err);
        return {
          ok: false,
          error: 'Gagal terhubung ke layanan room online. Periksa koneksi internetmu lalu coba lagi.',
        };
      }
    }
  }

  return {
    ok: false,
    error: 'Gagal menghasilkan kode room unik, silakan coba lagi.',
  };
}

export async function lookupCloudRoomByCode(code: string): Promise<RoomLookupResult> {
  const cleaned = sanitizeRoomCode(code);
  if (cleaned.length < 4 || cleaned.length > 16) {
    return { exists: false, error: 'Masukkan 4–8 karakter kode room huruf/angka.' };
  }

  const roomRef = doc(db, 'arena_rooms', cleaned);
  try {
    const snap = await getDoc(roomRef);
    if (!snap.exists()) {
      return {
        exists: false,
        error: 'Kode room tidak ditemukan. Minta temanmu memastikan kode room yang dibuat!',
      };
    }

    const data = snap.data();
    const updatedMs = timestampToMs(data.updatedAt);
    const ageMs =
      updatedMs > 0 && serverClockCalibrated ? getCalibratedServerNowMs() - updatedMs : 0;

    if (data.status !== 'open') {
      return { exists: false, error: 'Room ini sudah ditutup oleh Host.' };
    }
    if (ageMs > 12 * 60 * 1000) {
      return { exists: false, error: 'Room sudah kedaluwarsa karena Host tidak aktif.' };
    }

    const playerCount = typeof data.playerCount === 'number' ? data.playerCount : 1;
    const maxPlayers = typeof data.maxPlayers === 'number' ? data.maxPlayers : GAME_CONSTANTS.MAX_PLAYERS_PER_ROOM;
    if (playerCount >= maxPlayers) {
      return { exists: false, error: `Room sudah penuh (${playerCount}/${maxPlayers} pemain)!` };
    }

    return {
      exists: true,
      roomId: `cloud_${cleaned}`,
      roomCode: cleaned,
      hostName: typeof data.hostName === 'string' ? data.hostName : 'Host',
      playerCount,
      maxPlayers,
      isLocalMode: false,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `arena_rooms/${cleaned}`);
  }
}

interface ShardPickResult {
  role: 'host' | 'guest';
  roomCode: string;
  hostPeerId: string;
}

async function claimOrJoinPublicShard(playerName: string): Promise<ShardPickResult> {
  const safeName = sanitizeRoomDisplayName(playerName, 'Jagoan');

  for (const shard of PUBLIC_SHARDS) {
    const roomRef = doc(db, 'arena_rooms', shard);
    try {
      const outcome = await runTransaction<ShardPickResult | null>(db, async (tx) => {
        const snap = await tx.get(roomRef);
        if (!snap.exists()) {
          tx.set(roomRef, {
            roomCode: shard,
            hostPeerId: CLOUD_PEER_ID,
            hostName: safeName,
            isPrivate: false,
            status: 'open',
            playerCount: 1,
            maxPlayers: GAME_CONSTANTS.MAX_PLAYERS_PER_ROOM,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          return { role: 'host', roomCode: shard, hostPeerId: CLOUD_PEER_ID };
        }

        const data = snap.data();
        const updatedMs = timestampToMs(data.updatedAt);
        // Jangan klaim room sebagai usang bila jam perangkat belum dikalibrasi terhadap server Firestore
        const isStale =
          updatedMs === 0 ||
          (serverClockCalibrated && getCalibratedServerNowMs() - updatedMs > 30_000);

        if (data.status !== 'open' || isStale || data.hostPeerId === CLOUD_PEER_ID) {
          tx.update(roomRef, {
            hostPeerId: CLOUD_PEER_ID,
            hostName: safeName,
            status: 'open',
            playerCount: 1,
            updatedAt: serverTimestamp(),
          });
          return { role: 'host', roomCode: shard, hostPeerId: CLOUD_PEER_ID };
        }

        const count = typeof data.playerCount === 'number' ? data.playerCount : 1;
        const max = typeof data.maxPlayers === 'number' ? data.maxPlayers : GAME_CONSTANTS.MAX_PLAYERS_PER_ROOM;
        if (count < max && typeof data.hostPeerId === 'string') {
          return { role: 'guest', roomCode: shard, hostPeerId: data.hostPeerId };
        }

        return null;
      });

      if (outcome) return outcome;
    } catch (err) {
      console.warn(`[CloudArena] Gagal memeriksa shard ${shard}:`, err);
    }
  }

  throw new Error('Semua arena publik sedang penuh. Coba lagi sebentar atau buat Room Privat!');
}

export interface CloudRelayEvent {
  id: number;
  type:
    | 'floating_damage'
    | 'bomb_explode'
    | 'rock_bounce'
    | 'status_effect'
    | 'player_knockout'
    | 'lives_depleted';
  targetId?: string;
  data: Record<string, any>;
  ts: number;
}

export interface CloudArenaCallbacks {
  onStatusChange: (status: 'connecting' | 'connected' | 'reconnecting' | 'disconnected') => void;
  onTransportMode?: (mode: 'p2p_host' | 'p2p_guest' | 'relay_guest') => void;
  onPing: (pingMs: number, isWeak: boolean) => void;
  onBombExplode: (data: { x: number; z: number; radius: number }) => void;
  onRockBounce: (data: { x: number; z: number; bounceCount?: number }) => void;
  onStatusEffect: (data: { targetId: string; type: string; duration?: number }) => void;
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
  onSync: (immediate?: boolean) => void;
}

export interface CloudJoinParams {
  deviceId: string;
  name: string;
  characterId: string;
  colorVariant: number;
  selectedWeapon: WeaponType;
  roomCode?: string;
  isPrivate: boolean;
}

interface HostPeerConnection {
  peerId: string;
  pc: RTCPeerConnection;
  eventsDc: RTCDataChannel | null;
  stateDc: RTCDataChannel | null;
  joined: boolean;
  lastSeenAt: number;
}

interface RelayPeerTracker {
  peerId: string;
  lastAttackSeq: number;
  lastSwapSeq: number;
  lastRefillSeq: number;
  lastEmojiSeq: number;
  lastSeenAt: number;
}

export class CloudArenaSession {
  public players: Map<string, PlayerNetState>;
  public projectiles: Map<string, ProjectileNetState>;
  public firePuddles: Map<string, FirePuddleNetState>;
  public localPlayerId: string = CLOUD_PEER_ID;
  public roomCode = 'PUB_01';
  public role: 'host' | 'guest' = 'guest';
  public isPrivate = false;

  private callbacks: CloudArenaCallbacks;
  private joinParams: CloudJoinParams | null = null;
  private hostSim: LocalArenaSimulator | null = null;
  private currentHostPeerId = '';
  private stopped = false;

  // WebRTC Host state
  private hostPeers: Map<string, HostPeerConnection> = new Map();
  private relayPeers: Map<string, RelayPeerTracker> = new Map();
  private knownSignalMeta: Map<string, { guestName: string }> = new Map();
  private unsubSignals: (() => void) | null = null;
  private unsubRelayInputs: (() => void) | null = null;
  private unsubHostRoom: (() => void) | null = null;
  private hostHeartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private relayPublishTimer: ReturnType<typeof setInterval> | null = null;
  private hostBroadcastTimer: ReturnType<typeof setInterval> | null = null;
  private pendingRelayEvents: CloudRelayEvent[] = [];
  private relayEventCounter = 1;
  private relayStateSeq = 1;
  private relayStateDocExists: boolean | null = null;
  private hostLastRelayWriteAt = 0;

  // WebRTC Guest state
  private guestPc: RTCPeerConnection | null = null;
  private guestEventsDc: RTCDataChannel | null = null;
  private guestStateDc: RTCDataChannel | null = null;
  private unsubGuestSignal: (() => void) | null = null;
  private unsubGuestRelayState: (() => void) | null = null;
  private guestFallbackTimer: ReturnType<typeof setTimeout> | null = null;
  private guestJoinRetryTimer: ReturnType<typeof setInterval> | null = null;
  private guestPingTimer: ReturnType<typeof setInterval> | null = null;
  private guestHostWatchdogTimer: ReturnType<typeof setInterval> | null = null;
  private guestUsingRelay = false;
  private guestConfirmedInSnapshot = false;
  private guestRelayInputDocExists: boolean | null = null;
  private guestLastRelayWriteAt = 0;
  private guestRelaySeq = {
    attack: 0,
    swap: 0,
    refill: 0,
    emoji: 0,
    refillLives: 2,
    emojiStr: '',
  };
  private guestLastInput = { moveX: 0, moveZ: 0, aimAngle: 0 };
  private guestLastSeenHostAt = 0;
  private guestLastInputSeq = 0;
  private guestReceivedFirstSnapshot = false;
  private processedRelayEventIds: Set<number> = new Set();
  private migrating = false;
  private pingSamples: number[] = [];
  private currentPing = 24;

  constructor(
    players: Map<string, PlayerNetState>,
    projectiles: Map<string, ProjectileNetState>,
    firePuddles: Map<string, FirePuddleNetState>,
    callbacks: CloudArenaCallbacks
  ) {
    this.players = players;
    this.projectiles = projectiles;
    this.firePuddles = firePuddles;
    this.callbacks = callbacks;
  }

  public async start(params: CloudJoinParams): Promise<{ ok: boolean; error?: string }> {
    this.stop();
    this.stopped = false;
    this.joinParams = {
      ...params,
      deviceId: sanitizeValidId(params.deviceId, CLOUD_PEER_ID),
      name: sanitizeRoomDisplayName(params.name, 'Jagoan'),
      characterId: sanitizeValidId(params.characterId, 'budi_petualang'),
    };
    this.isPrivate = params.isPrivate;
    this.localPlayerId = CLOUD_PEER_ID;
    this.callbacks.onStatusChange('connecting');

    try {
      if (params.isPrivate && params.roomCode) {
        const cleanCode = sanitizeRoomCode(params.roomCode);
        this.roomCode = cleanCode;
        const roomRef = doc(db, 'arena_rooms', cleanCode);
        const snap = await getDoc(roomRef);

        if (!snap.exists()) {
          return {
            ok: false,
            error: 'Kode room tidak ditemukan atau sudah ditutup oleh Host.',
          };
        }

        const data = snap.data();
        if (data.status !== 'open') {
          return { ok: false, error: 'Room privat ini sudah ditutup.' };
        }

        const updatedMs = timestampToMs(data.updatedAt);
        const isHostSelf = data.hostPeerId === CLOUD_PEER_ID;
        const isStale =
          updatedMs > 0 &&
          serverClockCalibrated &&
          getCalibratedServerNowMs() - updatedMs > 12 * 60 * 1000;

        if (isHostSelf || isStale) {
          await runTransaction(db, async (tx) => {
            tx.update(roomRef, {
              hostPeerId: CLOUD_PEER_ID,
              hostName: this.joinParams!.name,
              status: 'open',
              playerCount: 1,
              updatedAt: serverTimestamp(),
            });
          });
          await this.becomeHost(cleanCode, true);
          return { ok: true };
        }

        if ((data.playerCount ?? 1) >= (data.maxPlayers ?? GAME_CONSTANTS.MAX_PLAYERS_PER_ROOM)) {
          return { ok: false, error: 'Room privat sudah penuh (maksimal 20 pemain)!' };
        }

        this.currentHostPeerId = data.hostPeerId;
        await this.becomeGuest(cleanCode, data.hostPeerId);
        return { ok: true };
      }

      // Arena Publik: klaim atau gabung ke shard PUB_01..PUB_05
      const picked = await claimOrJoinPublicShard(this.joinParams.name);
      this.roomCode = picked.roomCode;
      this.isPrivate = false;

      if (picked.role === 'host') {
        await this.becomeHost(picked.roomCode, false);
      } else {
        this.currentHostPeerId = picked.hostPeerId;
        await this.becomeGuest(picked.roomCode, picked.hostPeerId);
      }
      return { ok: true };
    } catch (err: any) {
      console.error('[CloudArena] Gagal memulai sesi:', err);
      this.callbacks.onStatusChange('disconnected');
      return {
        ok: false,
        error: err?.message || 'Gagal terhubung ke ruang arena online.',
      };
    }
  }

  public stop() {
    this.stopped = true;
    this.cleanupHostResources(true);
    this.cleanupGuestResources();
    this.players.clear();
    this.projectiles.clear();
    this.firePuddles.clear();
  }

  // ==================== INPUT & AKSI PEMAIN LOKAL ====================

  public sendInput(moveX: number, moveZ: number, aimAngle: number, attack: boolean, seq: number) {
    if (this.stopped) return;
    const clampedX = clampMove(moveX);
    const clampedZ = clampMove(moveZ);
    const normAim = normalizeAngle(aimAngle);

    if (this.role === 'host' && this.hostSim) {
      this.hostSim.handlePlayerInput(this.localPlayerId, clampedX, clampedZ, normAim, attack, seq);
      return;
    }

    this.guestLastInput = { moveX: clampedX, moveZ: clampedZ, aimAngle: normAim };
    this.guestLastInputSeq = seq;

    if (attack) {
      this.guestRelaySeq.attack += 1;
    }

    // Kirim via WebRTC DataChannel (ultra cepat 20Hz) bila terbuka
    const payload = {
      t: 'input',
      seq,
      mx: clampedX,
      mz: clampedZ,
      a: normAim,
      atk: attack ? 1 : 0,
    };
    const channel =
      attack && this.guestEventsDc?.readyState === 'open'
        ? this.guestEventsDc
        : this.guestStateDc?.readyState === 'open'
        ? this.guestStateDc
        : this.guestEventsDc?.readyState === 'open'
        ? this.guestEventsDc
        : null;

    if (channel) {
      try {
        channel.send(JSON.stringify(payload));
      } catch {
        // fallback ke relay jika diperlukan
      }
    }

    if (this.guestUsingRelay) {
      void this.flushGuestRelayInput(attack);
    }
  }

  public changeWeapon(newWeapon: WeaponType) {
    if (!this.joinParams || !WEAPONS[newWeapon]) return;
    this.joinParams.selectedWeapon = newWeapon;

    if (this.role === 'host' && this.hostSim) {
      this.hostSim.changeLocalWeapon(newWeapon);
      return;
    }

    const local = this.players.get(this.localPlayerId);
    if (local) local.selectedWeapon = newWeapon;

    this.guestRelaySeq.swap += 1;
    if (this.guestEventsDc?.readyState === 'open') {
      try {
        this.guestEventsDc.send(JSON.stringify({ t: 'swap', weapon: newWeapon }));
      } catch {
        // ignore
      }
    }
    if (this.guestUsingRelay) {
      void this.flushGuestRelayInput(true);
    }
    this.callbacks.onSync(true);
  }

  public refillLife(newLives: number) {
    const safeLives = Math.min(GAME_CONSTANTS.MAX_LIVES, Math.max(0, Math.round(newLives)));
    if (this.role === 'host' && this.hostSim) {
      this.hostSim.refillLocalLife(safeLives);
      return;
    }

    const local = this.players.get(this.localPlayerId);
    if (local) local.lives = safeLives;

    this.guestRelaySeq.refill += 1;
    this.guestRelaySeq.refillLives = safeLives;
    if (this.guestEventsDc?.readyState === 'open') {
      try {
        this.guestEventsDc.send(JSON.stringify({ t: 'refill', lives: safeLives }));
      } catch {
        // ignore
      }
    }
    if (this.guestUsingRelay) {
      void this.flushGuestRelayInput(true);
    }
    this.callbacks.onSync(true);
  }

  public sendEmoji(emoji: string) {
    if (!emoji) return;
    const cleanEmoji = emoji.slice(0, 8);
    if (this.role === 'host' && this.hostSim) {
      this.hostSim.sendEmoji(cleanEmoji);
      return;
    }

    this.guestRelaySeq.emoji += 1;
    this.guestRelaySeq.emojiStr = cleanEmoji;
    if (this.guestEventsDc?.readyState === 'open') {
      try {
        this.guestEventsDc.send(JSON.stringify({ t: 'emoji', emoji: cleanEmoji }));
      } catch {
        // ignore
      }
    }
    if (this.guestUsingRelay) {
      void this.flushGuestRelayInput(true);
    }
  }

  // ==================== HOST ENGINE ====================

  private async becomeHost(roomCode: string, isPrivate: boolean, migrationSnapshot?: SimulatorSnapshot) {
    if (this.stopped || !this.joinParams) return;
    this.cleanupGuestResources();
    this.cleanupHostResources(false);

    this.role = 'host';
    this.roomCode = roomCode;
    this.isPrivate = isPrivate;
    this.currentHostPeerId = CLOUD_PEER_ID;
    this.callbacks.onTransportMode?.('p2p_host');

    this.hostSim = new LocalArenaSimulator(
      this.players,
      this.projectiles,
      this.firePuddles,
      {
        onBombExplode: (d) => {
          this.callbacks.onBombExplode(d);
          this.broadcastHostEvent('bomb_explode', d);
        },
        onRockBounce: (d) => {
          this.callbacks.onRockBounce(d);
          this.broadcastHostEvent('rock_bounce', d);
        },
        onStatusEffect: (d) => {
          this.callbacks.onStatusEffect(d);
          this.broadcastHostEvent('status_effect', d);
        },
        onFloatingDamage: (d) => {
          this.callbacks.onFloatingDamage(d);
          this.broadcastHostEvent('floating_damage', d);
        },
        onPlayerKnockout: (d) => {
          this.callbacks.onPlayerKnockout(d);
          this.broadcastHostEvent('player_knockout', d);
        },
        onLivesDepleted: () => {
          this.callbacks.onLivesDepleted();
        },
        onPlayerLivesDepleted: (pid) => {
          if (pid === this.localPlayerId) return;
          this.sendDirectOrRelayEvent(pid, 'lives_depleted', {});
        },
        onSync: () => {
          this.callbacks.onSync(false);
        },
      }
    );

    if (migrationSnapshot) {
      this.hostSim.startFromSnapshot(migrationSnapshot, CLOUD_PEER_ID, false);
    } else {
      this.hostSim.start({
        peerId: CLOUD_PEER_ID,
        deviceId: this.joinParams.deviceId,
        name: this.joinParams.name,
        characterId: this.joinParams.characterId,
        colorVariant: this.joinParams.colorVariant,
        selectedWeapon: this.joinParams.selectedWeapon,
        roomCode,
        isPrivate,
        simulateLocalPhysics: false,
      });
    }

    this.relayStateDocExists = null;
    this.startHostRoomWatcher(roomCode);
    this.startHostSignalingListener(roomCode);
    this.startHostRelayInputListener(roomCode);

    // Siarkan state via WebRTC ke semua Guest terbuka pada 25 Hz (40ms)
    this.hostBroadcastTimer = setInterval(() => {
      if (this.stopped || !this.hostSim) return;
      this.broadcastStateOverWebRTC();
    }, 40);

    // Heartbeat room & pembersihan peer yang sudah putus setiap 7 detik
    this.hostHeartbeatTimer = setInterval(() => {
      void this.runHostMaintenance();
    }, 7000);
    void this.runHostMaintenance();

    this.callbacks.onStatusChange('connected');
    this.callbacks.onPing(12, false);
    this.callbacks.onSync(true);
  }

  private startHostRoomWatcher(roomCode: string) {
    const roomRef = doc(db, 'arena_rooms', roomCode);
    this.unsubHostRoom = onSnapshot(
      roomRef,
      (snap) => {
        if (this.stopped || this.role !== 'host') return;
        const d = snap.data();
        if (!d) return;
        if (!snap.metadata.hasPendingWrites) {
          const tsMs = timestampToMs(d.updatedAt);
          if (tsMs > 0) calibrateServerClockOffset(tsMs);
        }
        // Anti Split-Brain: jika peer lain mengambil alih host saat koneksi sempat terputus, otomatis turun menjadi Guest
        if (
          typeof d.hostPeerId === 'string' &&
          d.hostPeerId !== CLOUD_PEER_ID &&
          d.status === 'open'
        ) {
          console.warn(
            `[CloudArena Host] Kepemilikan room ${roomCode} berpindah ke ${d.hostPeerId}, menyesuaikan menjadi Guest...`
          );
          void this.becomeGuest(roomCode, d.hostPeerId);
        }
      },
      (err) => {
        console.warn('[CloudArena Host] Gagal memantau dokumen room:', err);
      }
    );
  }

  private startHostSignalingListener(roomCode: string) {
    const signalsRef = collection(db, 'arena_rooms', roomCode, 'signals');
    const q = query(signalsRef, where('hostPeerId', '==', CLOUD_PEER_ID), limit(25));

    this.unsubSignals = onSnapshot(
      q,
      (snapshot) => {
        if (this.stopped || this.role !== 'host') return;
        snapshot.docChanges().forEach((change) => {
          if (change.type === 'removed') return;
          const data = change.doc.data();
          const guestPeerId = sanitizeValidId(data.guestPeerId || change.doc.id, change.doc.id, 64);
          if (guestPeerId && typeof data.guestName === 'string') {
            this.knownSignalMeta.set(guestPeerId, {
              guestName: sanitizeRoomDisplayName(data.guestName, 'Pemain'),
            });
          }
          if (data.status === 'offering' && typeof data.offerSdp === 'string' && data.offerSdp.length > 0) {
            void this.handleIncomingOffer(roomCode, change.doc.id, data);
          }
        });
      },
      (err) => {
        console.warn('[CloudArena Host] Gagal memantau sinyal WebRTC:', err);
      }
    );
  }

  private async handleIncomingOffer(roomCode: string, signalId: string, signalData: any) {
    if (this.stopped || typeof RTCPeerConnection === 'undefined') return;
    const guestPeerId = sanitizeValidId(signalData.guestPeerId || signalId, signalId, 64);
    if (guestPeerId === CLOUD_PEER_ID) return;

    this.knownSignalMeta.set(guestPeerId, {
      guestName: sanitizeRoomDisplayName(signalData.guestName, 'Pemain'),
    });

    // Tutup koneksi lama peer yang sama jika ada (re-offer)
    const existing = this.hostPeers.get(guestPeerId);
    if (existing) {
      try {
        existing.pc.close();
      } catch {
        // ignore
      }
      this.hostPeers.delete(guestPeerId);
    }

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const conn: HostPeerConnection = {
      peerId: guestPeerId,
      pc,
      eventsDc: null,
      stateDc: null,
      joined: false,
      lastSeenAt: Date.now(),
    };
    this.hostPeers.set(guestPeerId, conn);

    pc.ondatachannel = (ev) => {
      const dc = ev.channel;
      if (dc.label === 'events') {
        conn.eventsDc = dc;
      } else if (dc.label === 'state') {
        conn.stateDc = dc;
      }

      const handleDcOpen = () => {
        conn.lastSeenAt = Date.now();
        // Jika peer ini sebelumnya pakai hybrid relay, nonaktifkan status relay di memori host
        this.relayPeers.delete(guestPeerId);
        // Kirim snapshot langsung saat DataChannel terbuka
        this.sendStateToPeer(conn);
      };

      dc.onmessage = (msgEv) => {
        conn.lastSeenAt = Date.now();
        this.handleGuestMessage(guestPeerId, msgEv.data);
      };

      dc.onclose = () => {
        this.checkHostPeerDisconnect(guestPeerId);
      };

      dc.onopen = handleDcOpen;
      if (dc.readyState === 'open') {
        handleDcOpen();
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (
        pc.iceConnectionState === 'failed' ||
        pc.iceConnectionState === 'closed' ||
        pc.iceConnectionState === 'disconnected'
      ) {
        if (pc.iceConnectionState !== 'disconnected') {
          this.checkHostPeerDisconnect(guestPeerId);
        }
      }
    };

    try {
      await pc.setRemoteDescription({ type: 'offer', sdp: signalData.offerSdp });
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      const gatheredSdp = await waitForIceGathering(pc);

      if (this.stopped || this.role !== 'host') return;
      const sigDocRef = doc(db, 'arena_rooms', roomCode, 'signals', signalId);
      await updateDoc(sigDocRef, {
        answerSdp: gatheredSdp,
        status: 'answered',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      console.warn(`[CloudArena Host] Gagal menjawab offer WebRTC dari ${guestPeerId}:`, err);
      try {
        pc.close();
      } catch {
        // ignore
      }
      this.hostPeers.delete(guestPeerId);
    }
  }

  private checkHostPeerDisconnect(peerId: string) {
    const conn = this.hostPeers.get(peerId);
    if (!conn) return;
    const eventsClosed = !conn.eventsDc || conn.eventsDc.readyState === 'closed';
    const stateClosed = !conn.stateDc || conn.stateDc.readyState === 'closed';
    const iceDead =
      conn.pc.iceConnectionState === 'failed' || conn.pc.iceConnectionState === 'closed';

    if ((eventsClosed && stateClosed) || iceDead) {
      try {
        conn.pc.close();
      } catch {
        // ignore
      }
      this.hostPeers.delete(peerId);
      // Hapus dari simulator hanya jika peer tidak juga sedang aktif di Hybrid Relay
      if (!this.relayPeers.has(peerId)) {
        this.hostSim?.removeRemotePlayer(peerId);
      }
    }
  }

  private ensureGuestRegisteredFromSignalMeta(peerId: string) {
    if (!this.hostSim || this.players.has(peerId)) return;
    const meta = this.knownSignalMeta.get(peerId);
    const added = this.hostSim.addRemotePlayer({
      id: peerId,
      deviceId: peerId,
      name: meta?.guestName || 'Pemain',
      characterId: 'budi_petualang',
      colorVariant: 0,
      selectedWeapon: 'bom',
    });
    const conn = this.hostPeers.get(peerId);
    if (conn) {
      conn.joined = Boolean(added);
      if (added) {
        this.sendStateToPeer(conn);
      }
    }
  }

  private handleGuestMessage(peerId: string, raw: unknown) {
    if (!this.hostSim || typeof raw !== 'string') return;
    try {
      const msg = JSON.parse(raw);
      if (!msg || typeof msg !== 'object') return;

      if (msg.t === 'join') {
        const added = this.hostSim.addRemotePlayer({
          id: peerId,
          deviceId: sanitizeValidId(msg.deviceId || peerId, peerId),
          name: sanitizeRoomDisplayName(msg.name, 'Pemain'),
          characterId: sanitizeValidId(msg.characterId || 'budi_petualang', 'budi_petualang'),
          colorVariant: clampColorVariant(msg.colorVariant),
          selectedWeapon: WEAPONS[msg.weapon as WeaponType] ? msg.weapon : 'bom',
        });
        const conn = this.hostPeers.get(peerId);
        if (conn) {
          conn.joined = Boolean(added);
          if (!added) {
            this.sendDirectOrRelayEvent(peerId, 'lives_depleted', { roomFull: true });
          } else {
            this.sendStateToPeer(conn);
          }
        }
        return;
      }

      if (msg.t === 'input') {
        this.ensureGuestRegisteredFromSignalMeta(peerId);
        this.hostSim.handlePlayerInput(
          peerId,
          Number(msg.mx) || 0,
          Number(msg.mz) || 0,
          Number(msg.a) || 0,
          Boolean(msg.atk),
          typeof msg.seq === 'number' ? msg.seq : undefined
        );
        return;
      }

      if (msg.t === 'swap' && WEAPONS[msg.weapon as WeaponType]) {
        this.ensureGuestRegisteredFromSignalMeta(peerId);
        this.hostSim.changePlayerWeapon(peerId, msg.weapon);
        return;
      }

      if (msg.t === 'refill') {
        this.ensureGuestRegisteredFromSignalMeta(peerId);
        this.hostSim.refillPlayerLife(peerId, Number(msg.lives) || 0);
        return;
      }

      if (msg.t === 'emoji' && typeof msg.emoji === 'string') {
        this.ensureGuestRegisteredFromSignalMeta(peerId);
        this.hostSim.sendPlayerEmoji(peerId, msg.emoji.slice(0, 8));
        return;
      }

      if (msg.t === 'ping') {
        const conn = this.hostPeers.get(peerId);
        const channel =
          conn?.stateDc?.readyState === 'open'
            ? conn.stateDc
            : conn?.eventsDc?.readyState === 'open'
            ? conn.eventsDc
            : null;
        if (channel) {
          channel.send(JSON.stringify({ t: 'pong', ts: msg.ts }));
        }
        return;
      }

      if (msg.t === 'leave') {
        const conn = this.hostPeers.get(peerId);
        if (conn) {
          try {
            conn.pc.close();
          } catch {
            // ignore
          }
          this.hostPeers.delete(peerId);
        }
        this.relayPeers.delete(peerId);
        this.hostSim.removeRemotePlayer(peerId);
      }
    } catch {
      // Abaikan paket rusak
    }
  }

  private startHostRelayInputListener(roomCode: string) {
    const relayRef = collection(db, 'arena_rooms', roomCode, 'relay_inputs');
    const q = query(relayRef, where('active', '==', true), limit(25));

    this.unsubRelayInputs = onSnapshot(
      q,
      (snapshot) => {
        if (this.stopped || this.role !== 'host' || !this.hostSim) return;
        snapshot.docChanges().forEach((change) => {
          const peerId = sanitizeValidId(change.doc.id, change.doc.id, 64);
          if (peerId === CLOUD_PEER_ID) return;

          if (change.type === 'removed') {
            this.relayPeers.delete(peerId);
            if (!this.hostPeers.has(peerId)) {
              this.hostSim?.removeRemotePlayer(peerId);
            }
            return;
          }

          const d = change.doc.data();
          if (!d) return;
          const updatedMs = timestampToMs(d.updatedAt);
          if (
            !change.doc.metadata.hasPendingWrites &&
            updatedMs > 0 &&
            serverClockCalibrated &&
            getCalibratedServerNowMs() - updatedMs > 35_000
          ) {
            this.relayPeers.delete(peerId);
            if (!this.hostPeers.has(peerId)) {
              this.hostSim?.removeRemotePlayer(peerId);
            }
            void deleteDoc(change.doc.ref).catch(() => {});
            return;
          }
          if (!d.active) {
            this.relayPeers.delete(peerId);
            if (!this.hostPeers.has(peerId)) {
              this.hostSim?.removeRemotePlayer(peerId);
            }
            return;
          }

          // Pastikan peer ada di simulator
          if (!this.players.has(peerId)) {
            this.hostSim?.addRemotePlayer({
              id: peerId,
              deviceId: sanitizeValidId(d.deviceId || peerId, peerId),
              name: sanitizeRoomDisplayName(d.name, 'Pemain'),
              characterId: sanitizeValidId(d.characterId || 'budi_petualang', 'budi_petualang'),
              colorVariant: clampColorVariant(d.colorVariant),
              selectedWeapon: WEAPONS[d.selectedWeapon as WeaponType] ? d.selectedWeapon : 'bom',
            });
          }

          let tracker = this.relayPeers.get(peerId);
          if (!tracker) {
            tracker = {
              peerId,
              lastAttackSeq: d.attackSeq || 0,
              lastSwapSeq: d.swapWeaponSeq || 0,
              lastRefillSeq: d.refillLifeSeq || 0,
              lastEmojiSeq: d.emojiSeq || 0,
              lastSeenAt: Date.now(),
            };
            this.relayPeers.set(peerId, tracker);
            this.ensureHostRelayPublisher();
            void this.publishRelayStateDoc();
          }
          tracker.lastSeenAt = Date.now();

          const doAttack = (d.attackSeq || 0) > tracker.lastAttackSeq;
          if (doAttack) tracker.lastAttackSeq = d.attackSeq;

          if ((d.swapWeaponSeq || 0) > tracker.lastSwapSeq) {
            tracker.lastSwapSeq = d.swapWeaponSeq;
            if (WEAPONS[d.selectedWeapon as WeaponType]) {
              this.hostSim?.changePlayerWeapon(peerId, d.selectedWeapon);
            }
          }

          if ((d.refillLifeSeq || 0) > tracker.lastRefillSeq) {
            tracker.lastRefillSeq = d.refillLifeSeq;
            this.hostSim?.refillPlayerLife(peerId, Number(d.refillLives) || 0);
          }

          if ((d.emojiSeq || 0) > tracker.lastEmojiSeq && typeof d.emoji === 'string' && d.emoji) {
            tracker.lastEmojiSeq = d.emojiSeq;
            this.hostSim?.sendPlayerEmoji(peerId, d.emoji.slice(0, 8));
          }

          this.hostSim?.handlePlayerInput(
            peerId,
            Number(d.moveX) || 0,
            Number(d.moveZ) || 0,
            Number(d.aimAngle) || 0,
            doAttack
          );
        });
      },
      (err) => {
        console.warn('[CloudArena Host] Gagal memantau relay_inputs:', err);
      }
    );
  }

  private ensureHostRelayPublisher() {
    if (this.relayPublishTimer) return;
    void this.publishRelayStateDoc();
    this.relayPublishTimer = setInterval(() => {
      if (this.stopped || this.role !== 'host') return;
      if (this.relayPeers.size === 0) {
        if (this.relayPublishTimer) {
          clearInterval(this.relayPublishTimer);
          this.relayPublishTimer = null;
        }
        return;
      }
      void this.publishRelayStateDoc();
    }, 150);
  }

  private async publishRelayStateDoc() {
    if (this.stopped || this.role !== 'host' || !this.hostSim) return;
    const now = Date.now();
    if (now - this.hostLastRelayWriteAt < 110) return;
    this.hostLastRelayWriteAt = now;
    this.pendingRelayEvents = this.pendingRelayEvents.filter((ev) => now - ev.ts < 2200).slice(-25);

    const payload = this.buildCompactSnapshot();
    const stateRef = doc(db, 'arena_rooms', this.roomCode, 'relay_state', 'latest');
    const updateBody = {
      hostPeerId: CLOUD_PEER_ID,
      seq: this.relayStateSeq++,
      players: payload.p.slice(0, 20),
      projectiles: payload.pr.slice(0, 40),
      puddles: payload.pu.slice(0, 30),
      events: this.pendingRelayEvents.slice(-25),
      updatedAt: serverTimestamp(),
    };

    try {
      if (this.relayStateDocExists === null) {
        const existing = await getDoc(stateRef);
        this.relayStateDocExists = existing.exists();
      }
      if (this.relayStateDocExists) {
        await updateDoc(stateRef, updateBody);
      } else {
        await setDoc(stateRef, {
          roomCode: this.roomCode,
          ...updateBody,
        });
        this.relayStateDocExists = true;
      }
    } catch (err: any) {
      if (err?.code === 'not-found') {
        this.relayStateDocExists = false;
        try {
          await setDoc(stateRef, {
            roomCode: this.roomCode,
            ...updateBody,
          });
          this.relayStateDocExists = true;
        } catch (createErr) {
          console.warn('[CloudArena Host] Gagal membuat relay_state:', createErr);
        }
        return;
      }
      if (err?.code === 'permission-denied') {
        console.warn('[CloudArena Host] Akses tulis relay_state ditolak, memeriksa kepemilikan room...');
      } else {
        console.warn('[CloudArena Host] Gagal menulis relay_state:', err);
      }
    }
  }

  private buildCompactSnapshot() {
    const p: any[] = [];
    this.players.forEach((pl) => {
      p.push({
        id: pl.id,
        d: pl.deviceId,
        n: pl.name,
        c: pl.characterId,
        v: pl.colorVariant,
        x: round2(pl.x),
        z: round2(pl.z),
        r: round2(pl.rotation),
        vx: round2(pl.vx),
        vz: round2(pl.vz),
        hp: Math.round(pl.hp),
        mhp: pl.maxHp,
        l: pl.lives,
        w: pl.selectedWeapon,
        se: pl.statusEffect,
        st: round2(pl.statusEffectTimer),
        sh: pl.isShielded ? 1 : 0,
        sht: round2(pl.shieldTimer),
        sha: pl.shieldActivated ? 1 : 0,
        hg: pl.isHiddenInGrass ? 1 : 0,
        dead: pl.isDead ? 1 : 0,
        k: pl.kills,
        b: pl.isBot ? 1 : 0,
        em: pl.activeEmoji || '',
        seq: pl.lastProcessedSeq || 0,
      });
    });

    const pr: any[] = [];
    this.projectiles.forEach((proj) => {
      pr.push({
        id: proj.id,
        s: proj.shooterId,
        w: proj.weaponType,
        x: round2(proj.x),
        y: round2(proj.y),
        z: round2(proj.z),
        vx: round2(proj.vx),
        vy: round2(proj.vy),
        vz: round2(proj.vz),
        hb: proj.hasBounced ? 1 : 0,
        bc: proj.bounceCount || 0,
        lt: round2(proj.lifetime),
      });
    });

    const pu: any[] = [];
    this.firePuddles.forEach((pud) => {
      pu.push({
        id: pud.id,
        x: round2(pud.x),
        z: round2(pud.z),
        r: round2(pud.radius),
        pt: pud.puddleType === 'mud' ? 'mud' : 'fire',
        o: pud.ownerId || '',
        ex: pud.expiresAt,
      });
    });

    return { t: 'state', p, pr, pu };
  }

  private broadcastStateOverWebRTC() {
    if (this.hostPeers.size === 0) return;
    const raw = JSON.stringify(this.buildCompactSnapshot());
    for (const conn of this.hostPeers.values()) {
      this.sendRawStateToPeer(conn, raw);
    }
  }

  private sendStateToPeer(conn: HostPeerConnection) {
    const raw = JSON.stringify(this.buildCompactSnapshot());
    this.sendRawStateToPeer(conn, raw);
  }

  private sendRawStateToPeer(conn: HostPeerConnection, raw: string) {
    const ch =
      conn.stateDc?.readyState === 'open'
        ? conn.stateDc
        : conn.eventsDc?.readyState === 'open'
        ? conn.eventsDc
        : null;
    if (!ch) return;
    try {
      // Hindari penumpukan buffer jika koneksi tamu lambat
      if (ch.bufferedAmount < 64_000) {
        ch.send(raw);
      }
    } catch {
      // ignore
    }
  }

  private broadcastHostEvent(
    type: CloudRelayEvent['type'],
    data: Record<string, any>
  ) {
    const ev: CloudRelayEvent = {
      id: this.relayEventCounter++,
      type,
      data,
      ts: Date.now(),
    };
    if (this.relayPeers.size > 0) {
      this.pendingRelayEvents.push(ev);
    }

    const packet = JSON.stringify({ t: 'ev', ev });
    for (const conn of this.hostPeers.values()) {
      if (conn.eventsDc?.readyState === 'open') {
        try {
          conn.eventsDc.send(packet);
        } catch {
          // ignore
        }
      }
    }
  }

  private sendDirectOrRelayEvent(
    peerId: string,
    type: CloudRelayEvent['type'],
    data: Record<string, any>
  ) {
    const ev: CloudRelayEvent = {
      id: this.relayEventCounter++,
      type,
      targetId: peerId,
      data,
      ts: Date.now(),
    };
    if (this.relayPeers.has(peerId)) {
      this.pendingRelayEvents.push(ev);
    }
    const conn = this.hostPeers.get(peerId);
    if (conn?.eventsDc?.readyState === 'open') {
      try {
        conn.eventsDc.send(JSON.stringify({ t: 'ev', ev }));
      } catch {
        // ignore
      }
    }
  }

  private async runHostMaintenance() {
    if (this.stopped || this.role !== 'host' || !this.hostSim) return;

    const now = Date.now();
    // Bersihkan peer relay yang tidak mengirim sinyal > 26 detik
    for (const [pid, tracker] of this.relayPeers.entries()) {
      if (now - tracker.lastSeenAt > 26_000) {
        this.relayPeers.delete(pid);
        if (!this.hostPeers.has(pid)) {
          this.hostSim.removeRemotePlayer(pid);
        }
      }
    }

    const humanCount = Math.min(GAME_CONSTANTS.MAX_PLAYERS_PER_ROOM, Math.max(1, this.hostSim.getHumanCount()));
    const roomRef = doc(db, 'arena_rooms', this.roomCode);
    try {
      await updateDoc(roomRef, {
        playerCount: humanCount,
        status: 'open',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      console.warn('[CloudArena Host] Gagal memperbarui heartbeat room:', err);
    }
  }

  private cleanupHostResources(markClosedIfLast: boolean) {
    if (this.hostBroadcastTimer) {
      clearInterval(this.hostBroadcastTimer);
      this.hostBroadcastTimer = null;
    }
    if (this.hostHeartbeatTimer) {
      clearInterval(this.hostHeartbeatTimer);
      this.hostHeartbeatTimer = null;
    }
    if (this.relayPublishTimer) {
      clearInterval(this.relayPublishTimer);
      this.relayPublishTimer = null;
    }
    if (this.unsubHostRoom) {
      this.unsubHostRoom();
      this.unsubHostRoom = null;
    }
    if (this.unsubSignals) {
      this.unsubSignals();
      this.unsubSignals = null;
    }
    if (this.unsubRelayInputs) {
      this.unsubRelayInputs();
      this.unsubRelayInputs = null;
    }
    this.knownSignalMeta.clear();
    this.relayStateDocExists = null;

    const wasHost = this.role === 'host';
    const roomCode = this.roomCode;
    const otherHumansExist =
      Array.from(this.players.values()).filter((p) => !p.isBot && p.id !== this.localPlayerId).length > 0;

    if (wasHost) {
      const leaveMsg = JSON.stringify({ t: 'host_leaving' });
      for (const conn of this.hostPeers.values()) {
        try {
          if (conn.eventsDc?.readyState === 'open') conn.eventsDc.send(leaveMsg);
          conn.pc.close();
        } catch {
          // ignore
        }
      }
    }

    this.hostPeers.clear();
    this.relayPeers.clear();
    if (this.hostSim) {
      this.hostSim.stop();
      this.hostSim = null;
    }

    if (markClosedIfLast && wasHost && roomCode && !otherHumansExist) {
      const roomRef = doc(db, 'arena_rooms', roomCode);
      void updateDoc(roomRef, {
        playerCount: 0,
        status: 'closed',
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  }

  // ==================== GUEST ENGINE (WebRTC + HYBRID RELAY + MIGRASI) ====================

  private async becomeGuest(roomCode: string, hostPeerId: string) {
    if (this.stopped || !this.joinParams) return;
    this.cleanupHostResources(false);
    this.cleanupGuestResources();

    this.role = 'guest';
    this.roomCode = roomCode;
    this.currentHostPeerId = hostPeerId;
    this.guestUsingRelay = false;
    this.guestConfirmedInSnapshot = false;
    this.guestRelayInputDocExists = null;
    this.guestLastSeenHostAt = Date.now();
    this.guestReceivedFirstSnapshot = false;
    this.processedRelayEventIds.clear();

    // Buat placeholder pemain lokal langsung agar kanvas segera halus sebelum snapshot pertama datang
    const initialLocal: PlayerNetState = {
      id: this.localPlayerId,
      deviceId: this.joinParams.deviceId,
      name: this.joinParams.name,
      characterId: this.joinParams.characterId,
      colorVariant: clampColorVariant(this.joinParams.colorVariant),
      x: 0,
      z: 0,
      rotation: 0,
      vx: 0,
      vz: 0,
      hp: GAME_CONSTANTS.MAX_HP,
      maxHp: GAME_CONSTANTS.MAX_HP,
      lives: GAME_CONSTANTS.STARTING_LIVES,
      selectedWeapon: this.joinParams.selectedWeapon,
      statusEffect: 'none',
      statusEffectTimer: 0,
      isShielded: true,
      shieldTimer: GAME_CONSTANTS.RESPAWN_SHIELD_SECONDS,
      shieldActivated: false,
      isHiddenInGrass: false,
      isDead: false,
      kills: 0,
      ping: 28,
      isBot: false,
    };
    this.players.set(this.localPlayerId, initialLocal);

    // Jadwalkan fallback otomatis ke Firestore Hybrid Relay jika Host belum mengonfirmasi kehadiran kita dalam 2.0 detik
    this.guestFallbackTimer = setTimeout(() => {
      if (this.stopped || this.role !== 'guest') return;
      if (!this.guestConfirmedInSnapshot && !this.guestUsingRelay) {
        void this.activateGuestHybridRelay();
      }
    }, 2000);

    // Mulai watchdog migrasi host jika host tiba-tiba putus di tengah pertandingan
    this.guestHostWatchdogTimer = setInterval(() => {
      void this.checkGuestHostAlive();
    }, 3000);

    if (typeof RTCPeerConnection === 'undefined') {
      await this.activateGuestHybridRelay();
      return;
    }

    await this.initiateGuestWebRtcOffer(roomCode, hostPeerId);
  }

  private sendGuestJoinPacket() {
    if (this.stopped || this.role !== 'guest' || !this.joinParams) return;
    const joinPayload = JSON.stringify({
      t: 'join',
      deviceId: this.joinParams.deviceId,
      name: this.joinParams.name,
      characterId: this.joinParams.characterId,
      colorVariant: clampColorVariant(this.joinParams.colorVariant),
      weapon: this.joinParams.selectedWeapon,
    });
    const channels = [this.guestEventsDc, this.guestStateDc];
    for (const ch of channels) {
      if (ch && ch.readyState === 'open') {
        try {
          ch.send(joinPayload);
          return;
        } catch {
          // coba channel berikutnya
        }
      }
    }
  }

  private async initiateGuestWebRtcOffer(roomCode: string, hostPeerId: string) {
    if (this.stopped) return;

    try {
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      this.guestPc = pc;

      const eventsDc = pc.createDataChannel('events', { ordered: true });
      const stateDc = pc.createDataChannel('state', { ordered: false, maxRetransmits: 0 });
      this.guestEventsDc = eventsDc;
      this.guestStateDc = stateDc;

      const onChannelOpen = () => {
        if (this.stopped || this.role !== 'guest') return;
        this.guestLastSeenHostAt = Date.now();
        this.callbacks.onTransportMode?.('p2p_guest');
        this.callbacks.onStatusChange('connected');

        // Kirim join langsung + ulangi tiap 450ms hingga Host benar-benar memasukkan kita dalam snapshot
        this.sendGuestJoinPacket();
        if (!this.guestJoinRetryTimer && !this.guestConfirmedInSnapshot) {
          this.guestJoinRetryTimer = setInterval(() => {
            if (this.stopped || this.role !== 'guest' || this.guestConfirmedInSnapshot) {
              if (this.guestJoinRetryTimer) {
                clearInterval(this.guestJoinRetryTimer);
                this.guestJoinRetryTimer = null;
              }
              return;
            }
            this.sendGuestJoinPacket();
          }, 450);
        }

        this.startGuestPingLoop();
      };

      eventsDc.onopen = onChannelOpen;
      stateDc.onopen = onChannelOpen;

      const onMsg = (ev: MessageEvent) => {
        this.guestLastSeenHostAt = Date.now();
        this.handleHostPacket(ev.data);
      };
      eventsDc.onmessage = onMsg;
      stateDc.onmessage = onMsg;

      eventsDc.onclose = () => {
        if (!this.stopped && this.role === 'guest' && !this.guestUsingRelay) {
          void this.activateGuestHybridRelay();
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (
          (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'closed') &&
          !this.stopped &&
          this.role === 'guest' &&
          !this.guestUsingRelay
        ) {
          void this.activateGuestHybridRelay();
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const gatheredSdp = await waitForIceGathering(pc);
      if (this.stopped || this.role !== 'guest') return;

      const signalRef = doc(db, 'arena_rooms', roomCode, 'signals', CLOUD_PEER_ID);
      const existingSig = await getDoc(signalRef);
      if (existingSig.exists()) {
        await updateDoc(signalRef, {
          hostPeerId,
          guestName: this.joinParams?.name || 'Pemain',
          offerSdp: gatheredSdp,
          answerSdp: '',
          status: 'offering',
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(signalRef, {
          guestPeerId: CLOUD_PEER_ID,
          hostPeerId,
          guestName: this.joinParams?.name || 'Pemain',
          offerSdp: gatheredSdp,
          answerSdp: '',
          status: 'offering',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (this.unsubGuestSignal) {
        this.unsubGuestSignal();
      }
      this.unsubGuestSignal = onSnapshot(
        signalRef,
        async (snap) => {
          if (this.stopped || this.role !== 'guest' || !this.guestPc) return;
          const d = snap.data();
          if (!d) return;

          // Kalibrasi jam server dari timestamp sinyal milik kita sendiri agar bebas bias jam HP!
          if (!snap.metadata.hasPendingWrites) {
            const sigTsMs = timestampToMs(d.updatedAt);
            if (sigTsMs > 0) {
              calibrateServerClockOffset(sigTsMs);
              // Periksa apakah room ternyata sudah ditinggal host sebelumnya menurut jam server akurat
              if (!this.guestConfirmedInSnapshot && !this.migrating) {
                void this.verifyRoomFreshnessAfterClockCalibration();
              }
            }
          }

          if (
            d.status === 'answered' &&
            typeof d.answerSdp === 'string' &&
            d.answerSdp.length > 0 &&
            this.guestPc.signalingState === 'have-local-offer'
          ) {
            void this.guestPc
              .setRemoteDescription({ type: 'answer', sdp: d.answerSdp })
              .catch((err) => {
                console.warn('[CloudArena Guest] Gagal menerapkan Answer SDP:', err);
              });
          }
        },
        (err) => {
          console.warn('[CloudArena Guest] Listener signal terhenti:', err);
        }
      );
    } catch (err) {
      console.warn('[CloudArena Guest] WebRTC offer gagal, langsung pakai Hybrid Relay:', err);
      await this.activateGuestHybridRelay();
    }
  }

  private async verifyRoomFreshnessAfterClockCalibration() {
    if (this.stopped || this.role !== 'guest' || this.migrating || !serverClockCalibrated) return;
    try {
      const roomRef = doc(db, 'arena_rooms', this.roomCode);
      const snap = await getDoc(roomRef);
      if (!snap.exists()) return;
      const d = snap.data();
      const updatedMs = timestampToMs(d.updatedAt);
      const staleLimit = this.isPrivate ? 60_000 : 28_000;
      if (d.status !== 'open' || updatedMs === 0 || getCalibratedServerNowMs() - updatedMs > staleLimit) {
        await this.attemptHostMigration();
      } else if (d.hostPeerId && d.hostPeerId !== this.currentHostPeerId && d.hostPeerId !== CLOUD_PEER_ID) {
        this.currentHostPeerId = d.hostPeerId;
        await this.initiateGuestWebRtcOffer(this.roomCode, d.hostPeerId);
      }
    } catch {
      // abaikan kegagalan pengecekan sesaat
    }
  }

  private async activateGuestHybridRelay() {
    if (this.stopped || this.role !== 'guest' || this.guestUsingRelay) return;
    this.guestUsingRelay = true;
    this.callbacks.onTransportMode?.('relay_guest');

    await this.flushGuestRelayInput(true);

    const relayStateRef = doc(db, 'arena_rooms', this.roomCode, 'relay_state', 'latest');
    if (this.unsubGuestRelayState) {
      this.unsubGuestRelayState();
    }
    this.unsubGuestRelayState = onSnapshot(
      relayStateRef,
      (snap) => {
        if (this.stopped || this.role !== 'guest' || !this.guestUsingRelay) return;
        const d = snap.data();
        if (!d) return;
        if (!snap.metadata.hasPendingWrites) {
          const tsMs = timestampToMs(d.updatedAt);
          if (tsMs > 0) calibrateServerClockOffset(tsMs);
        }
        this.guestLastSeenHostAt = Date.now();
        this.callbacks.onStatusChange('connected');
        this.callbacks.onPing(Math.max(45, this.currentPing), false);

        this.applyCompactSnapshot({
          p: Array.isArray(d.players) ? d.players : [],
          pr: Array.isArray(d.projectiles) ? d.projectiles : [],
          pu: Array.isArray(d.puddles) ? d.puddles : [],
        });

        if (Array.isArray(d.events)) {
          for (const ev of d.events as CloudRelayEvent[]) {
            if (!ev || typeof ev.id !== 'number') continue;
            if (this.processedRelayEventIds.has(ev.id)) continue;
            this.processedRelayEventIds.add(ev.id);
            this.dispatchHostEvent(ev);
          }
          if (this.processedRelayEventIds.size > 150) {
            const recent = Array.from(this.processedRelayEventIds).slice(-60);
            this.processedRelayEventIds = new Set(recent);
          }
        }
      },
      (err) => {
        console.warn('[CloudArena Guest] Gagal memantau relay_state:', err);
      }
    );

    this.callbacks.onStatusChange('connected');
  }

  private async deactivateGuestHybridRelay() {
    this.guestUsingRelay = false;
    if (this.unsubGuestRelayState) {
      this.unsubGuestRelayState();
      this.unsubGuestRelayState = null;
    }
    const relayRef = doc(db, 'arena_rooms', this.roomCode, 'relay_inputs', CLOUD_PEER_ID);
    void updateDoc(relayRef, {
      active: false,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }

  private async flushGuestRelayInput(forceImmediate = false) {
    if (this.stopped || this.role !== 'guest' || !this.joinParams) return;
    const now = Date.now();
    const minInterval = forceImmediate ? 95 : 155;
    if (now - this.guestLastRelayWriteAt < minInterval) return;
    this.guestLastRelayWriteAt = now;

    const relayRef = doc(db, 'arena_rooms', this.roomCode, 'relay_inputs', CLOUD_PEER_ID);
    const mutableFields = {
      name: this.joinParams.name,
      characterId: this.joinParams.characterId,
      colorVariant: clampColorVariant(this.joinParams.colorVariant),
      selectedWeapon: this.joinParams.selectedWeapon,
      moveX: clampMove(this.guestLastInput.moveX),
      moveZ: clampMove(this.guestLastInput.moveZ),
      aimAngle: normalizeAngle(this.guestLastInput.aimAngle),
      attackSeq: this.guestRelaySeq.attack,
      swapWeaponSeq: this.guestRelaySeq.swap,
      refillLifeSeq: this.guestRelaySeq.refill,
      refillLives: Math.min(2, Math.max(0, Math.round(this.guestRelaySeq.refillLives))),
      emoji: this.guestRelaySeq.emojiStr.slice(0, 8),
      emojiSeq: this.guestRelaySeq.emoji,
      active: true,
      updatedAt: serverTimestamp(),
    };

    try {
      if (this.guestRelayInputDocExists === null) {
        const existing = await getDoc(relayRef);
        this.guestRelayInputDocExists = existing.exists();
      }
      if (this.guestRelayInputDocExists) {
        await updateDoc(relayRef, mutableFields);
      } else {
        await setDoc(relayRef, {
          peerId: CLOUD_PEER_ID,
          deviceId: this.joinParams.deviceId,
          ...mutableFields,
        });
        this.guestRelayInputDocExists = true;
      }
    } catch (err: any) {
      if (err?.code === 'not-found') {
        this.guestRelayInputDocExists = false;
        try {
          await setDoc(relayRef, {
            peerId: CLOUD_PEER_ID,
            deviceId: this.joinParams.deviceId,
            ...mutableFields,
          });
          this.guestRelayInputDocExists = true;
        } catch {
          // ignore
        }
      } else if (err?.code === 'permission-denied') {
        handleFirestoreError(err, OperationType.WRITE, `arena_rooms/${this.roomCode}/relay_inputs/${CLOUD_PEER_ID}`);
      }
    }
  }

  private handleHostPacket(raw: unknown) {
    if (typeof raw !== 'string') return;
    try {
      const msg = JSON.parse(raw);
      if (!msg || typeof msg !== 'object') return;

      if (msg.t === 'state') {
        this.applyCompactSnapshot(msg);
        return;
      }

      if (msg.t === 'ev' && msg.ev) {
        this.dispatchHostEvent(msg.ev as CloudRelayEvent);
        return;
      }

      if (msg.t === 'pong' && typeof msg.ts === 'number') {
        const rtt = performance.now() - msg.ts;
        if (Number.isFinite(rtt) && rtt >= 0 && rtt < 2000) {
          const sample = Math.max(4, Math.round(rtt));
          this.pingSamples.push(sample);
          if (this.pingSamples.length > 8) this.pingSamples.shift();
          const avg = this.pingSamples.reduce((a, b) => a + b, 0) / this.pingSamples.length;
          this.currentPing = Math.round(this.currentPing * 0.7 + avg * 0.3);
          this.callbacks.onPing(this.currentPing, this.currentPing > 260);
        }
        return;
      }

      if (msg.t === 'host_leaving') {
        void this.attemptHostMigration();
      }
    } catch {
      // ignore malformed
    }
  }

  private dispatchHostEvent(ev: CloudRelayEvent) {
    if (ev.targetId && ev.targetId !== this.localPlayerId) return;
    switch (ev.type) {
      case 'bomb_explode':
        this.callbacks.onBombExplode(ev.data as any);
        break;
      case 'rock_bounce':
        this.callbacks.onRockBounce(ev.data as any);
        break;
      case 'status_effect':
        this.callbacks.onStatusEffect(ev.data as any);
        break;
      case 'floating_damage':
        this.callbacks.onFloatingDamage(ev.data as any);
        break;
      case 'player_knockout':
        this.callbacks.onPlayerKnockout(ev.data as any);
        break;
      case 'lives_depleted':
        if (!ev.targetId || ev.targetId === this.localPlayerId) {
          this.callbacks.onLivesDepleted();
        }
        break;
    }
  }

  private applyCompactSnapshot(snap: { p?: any[]; pr?: any[]; pu?: any[] }) {
    let hudChanged = false;
    const prevCount = this.players.size;

    if (Array.isArray(snap.p)) {
      const seenIds = new Set<string>();
      for (const raw of snap.p) {
        if (!raw || !raw.id) continue;
        seenIds.add(raw.id);
        const existing = this.players.get(raw.id);
        const isDead = Boolean(raw.dead);
        const isShielded = Boolean(raw.sh);
        const shieldActivated = Boolean(raw.sha);
        const isHiddenInGrass = Boolean(raw.hg);

        if (existing) {
          if (raw.id === this.localPlayerId) {
            if (!this.guestConfirmedInSnapshot) {
              this.guestConfirmedInSnapshot = true;
              if (this.guestJoinRetryTimer) {
                clearInterval(this.guestJoinRetryTimer);
                this.guestJoinRetryTimer = null;
              }
              if (this.guestFallbackTimer) {
                clearTimeout(this.guestFallbackTimer);
                this.guestFallbackTimer = null;
              }
              const dcOpen =
                this.guestEventsDc?.readyState === 'open' ||
                this.guestStateDc?.readyState === 'open';
              if (dcOpen && this.guestUsingRelay) {
                void this.deactivateGuestHybridRelay();
                this.callbacks.onTransportMode?.('p2p_guest');
              }
            }
            const dx = raw.x - existing.x;
            const dz = raw.z - existing.z;
            const dist = Math.hypot(dx, dz);
            const hostCaughtUp = (raw.seq || 0) >= this.guestLastInputSeq - 1;
            if (!this.guestReceivedFirstSnapshot || isDead || (!existing.isDead && dist > 6.5)) {
              existing.x = raw.x;
              existing.z = raw.z;
              this.guestReceivedFirstSnapshot = true;
            } else if (hostCaughtUp && dist > 0.4) {
              existing.x += dx * 0.2;
              existing.z += dz * 0.2;
            }
            if (
              existing.hp !== raw.hp ||
              existing.lives !== raw.l ||
              existing.selectedWeapon !== raw.w ||
              existing.isHiddenInGrass !== isHiddenInGrass ||
              existing.statusEffect !== raw.se ||
              existing.isDead !== isDead
            ) {
              hudChanged = true;
            }
          } else {
            if (existing.isHiddenInGrass !== isHiddenInGrass || existing.isDead !== isDead) {
              hudChanged = true;
            }
            existing.x = raw.x;
            existing.z = raw.z;
            existing.rotation = raw.r;
            existing.vx = raw.vx;
            existing.vz = raw.vz;
          }

          existing.hp = raw.hp;
          existing.maxHp = raw.mhp || GAME_CONSTANTS.MAX_HP;
          existing.lives = raw.l;
          existing.selectedWeapon = raw.w;
          existing.statusEffect = raw.se;
          existing.statusEffectTimer = raw.st;
          existing.isShielded = isShielded;
          existing.shieldTimer = raw.sht;
          existing.shieldActivated = shieldActivated;
          existing.isHiddenInGrass = isHiddenInGrass;
          existing.isDead = isDead;
          existing.kills = raw.k;
          existing.isBot = Boolean(raw.b);
          existing.activeEmoji = raw.em || '';
          existing.lastProcessedSeq = raw.seq || 0;
        } else {
          hudChanged = true;
          this.players.set(raw.id, {
            id: raw.id,
            deviceId: raw.d || raw.id,
            name: raw.n || 'Pemain',
            characterId: raw.c || 'budi_petualang',
            colorVariant: raw.v ?? 0,
            x: raw.x ?? 0,
            z: raw.z ?? 0,
            rotation: raw.r ?? 0,
            vx: raw.vx ?? 0,
            vz: raw.vz ?? 0,
            hp: raw.hp ?? GAME_CONSTANTS.MAX_HP,
            maxHp: raw.mhp ?? GAME_CONSTANTS.MAX_HP,
            lives: raw.l ?? GAME_CONSTANTS.STARTING_LIVES,
            selectedWeapon: raw.w || 'bom',
            statusEffect: raw.se || 'none',
            statusEffectTimer: raw.st || 0,
            isShielded,
            shieldTimer: raw.sht || 0,
            shieldActivated,
            isHiddenInGrass,
            isDead,
            kills: raw.k ?? 0,
            ping: this.currentPing,
            isBot: Boolean(raw.b),
            activeEmoji: raw.em || '',
            lastProcessedSeq: raw.seq || 0,
          });
        }
      }

      for (const id of Array.from(this.players.keys())) {
        if (!seenIds.has(id) && id !== this.localPlayerId) {
          this.players.delete(id);
          hudChanged = true;
        }
      }
    }

    if (this.players.size !== prevCount) hudChanged = true;

    if (Array.isArray(snap.pr)) {
      const seenProj = new Set<string>();
      for (const raw of snap.pr) {
        if (!raw || !raw.id) continue;
        seenProj.add(raw.id);
        if (!this.projectiles.has(raw.id)) {
          const shooter = this.players.get(raw.s);
          if (shooter) shooter.lastAttackAt = Date.now();
        }
        this.projectiles.set(raw.id, {
          id: raw.id,
          shooterId: raw.s,
          weaponType: raw.w,
          x: raw.x,
          y: raw.y,
          z: raw.z,
          vx: raw.vx,
          vy: raw.vy,
          vz: raw.vz,
          hasBounced: Boolean(raw.hb),
          bounceCount: raw.bc || 0,
          createdAt: Date.now(),
          lifetime: raw.lt ?? 1.0,
        });
      }
      for (const id of Array.from(this.projectiles.keys())) {
        if (!seenProj.has(id)) this.projectiles.delete(id);
      }
    }

    if (Array.isArray(snap.pu)) {
      const seenPud = new Set<string>();
      for (const raw of snap.pu) {
        if (!raw || !raw.id) continue;
        seenPud.add(raw.id);
        this.firePuddles.set(raw.id, {
          id: raw.id,
          x: raw.x,
          z: raw.z,
          radius: raw.r,
          puddleType: raw.pt === 'mud' ? 'mud' : 'fire',
          ownerId: raw.o || '',
          expiresAt: raw.ex || Date.now() + 3000,
        });
      }
      for (const id of Array.from(this.firePuddles.keys())) {
        if (!seenPud.has(id)) this.firePuddles.delete(id);
      }
    }

    this.callbacks.onSync(hudChanged);
  }

  private startGuestPingLoop() {
    if (this.guestPingTimer) clearInterval(this.guestPingTimer);
    this.guestPingTimer = setInterval(() => {
      const ch =
        this.guestStateDc?.readyState === 'open'
          ? this.guestStateDc
          : this.guestEventsDc?.readyState === 'open'
          ? this.guestEventsDc
          : null;
      if (ch) {
        try {
          ch.send(JSON.stringify({ t: 'ping', ts: performance.now() }));
        } catch {
          // ignore
        }
      }
    }, 1000);
  }

  private async checkGuestHostAlive() {
    if (this.stopped || this.role !== 'guest' || this.migrating) return;
    const silentMs = Date.now() - this.guestLastSeenHostAt;
    if (silentMs < 8500) return;

    // Host sudah diam > 8.5 detik — periksa apakah room berpindah ke host baru atau host telah tutup
    const roomRef = doc(db, 'arena_rooms', this.roomCode);
    try {
      const snap = await getDoc(roomRef);
      if (!snap.exists()) return;
      const d = snap.data();
      const updatedMs = timestampToMs(d.updatedAt);
      const staleLimit = this.isPrivate ? 45_000 : 28_000;
      const isRoomStale =
        updatedMs === 0 ||
        (serverClockCalibrated && getCalibratedServerNowMs() - updatedMs > staleLimit);

      if (d.hostPeerId && d.hostPeerId !== this.currentHostPeerId && !isRoomStale && d.status === 'open') {
        // Host baru sudah terpilih! Sambung ke host baru
        this.currentHostPeerId = d.hostPeerId;
        this.guestLastSeenHostAt = Date.now();
        this.callbacks.onStatusChange('reconnecting');
        if (this.guestPc) {
          try {
            this.guestPc.close();
          } catch {
            // ignore
          }
          this.guestPc = null;
        }
        await this.initiateGuestWebRtcOffer(this.roomCode, d.hostPeerId);
        return;
      }

      if (d.status !== 'open' || isRoomStale) {
        await this.attemptHostMigration();
      }
    } catch {
      // ignore transient check failure
    }
  }

  private async attemptHostMigration() {
    if (this.stopped || this.role !== 'guest' || this.migrating || !this.joinParams) return;
    this.migrating = true;
    this.callbacks.onStatusChange('reconnecting');

    try {
      // Simpan snapshot terakhir sebelum mengambil alih
      const currentSnapshot: SimulatorSnapshot = {
        roomCode: this.roomCode,
        isPrivate: this.isPrivate,
        players: Array.from(this.players.values())
          .filter((p) => p.id !== this.currentHostPeerId)
          .map((p) => ({ ...p, vx: 0, vz: 0 })),
        projectiles: [],
        firePuddles: Array.from(this.firePuddles.values()).map((p) => ({ ...p })),
      };

      const roomRef = doc(db, 'arena_rooms', this.roomCode);
      const won = await runTransaction(db, async (tx) => {
        const snap = await tx.get(roomRef);
        if (!snap.exists()) return false;
        const d = snap.data();
        const updatedMs = timestampToMs(d.updatedAt);
        const serverAge =
          updatedMs > 0 && serverClockCalibrated ? getCalibratedServerNowMs() - updatedMs : 0;
        const staleOrSameDeadHost =
          d.hostPeerId === this.currentHostPeerId ||
          d.status !== 'open' ||
          updatedMs === 0 ||
          serverAge > 24_000;

        if (!staleOrSameDeadHost && d.hostPeerId !== CLOUD_PEER_ID) {
          return d.hostPeerId as string;
        }

        tx.update(roomRef, {
          hostPeerId: CLOUD_PEER_ID,
          hostName: this.joinParams!.name,
          status: 'open',
          playerCount: Math.max(1, currentSnapshot.players.filter((p) => !p.isBot).length),
          updatedAt: serverTimestamp(),
        });
        return true;
      });

      if (won === true) {
        await this.becomeHost(this.roomCode, this.isPrivate, currentSnapshot);
      } else if (typeof won === 'string' && won !== CLOUD_PEER_ID) {
        this.currentHostPeerId = won;
        this.guestLastSeenHostAt = Date.now();
        await this.initiateGuestWebRtcOffer(this.roomCode, won);
      }
    } catch (err) {
      console.warn('[CloudArena] Gagal migrasi host:', err);
    } finally {
      this.migrating = false;
    }
  }

  private cleanupGuestResources() {
    if (this.guestFallbackTimer) {
      clearTimeout(this.guestFallbackTimer);
      this.guestFallbackTimer = null;
    }
    if (this.guestJoinRetryTimer) {
      clearInterval(this.guestJoinRetryTimer);
      this.guestJoinRetryTimer = null;
    }
    if (this.guestPingTimer) {
      clearInterval(this.guestPingTimer);
      this.guestPingTimer = null;
    }
    if (this.guestHostWatchdogTimer) {
      clearInterval(this.guestHostWatchdogTimer);
      this.guestHostWatchdogTimer = null;
    }
    if (this.unsubGuestSignal) {
      this.unsubGuestSignal();
      this.unsubGuestSignal = null;
    }
    if (this.unsubGuestRelayState) {
      this.unsubGuestRelayState();
      this.unsubGuestRelayState = null;
    }
    this.guestRelayInputDocExists = null;
    this.guestConfirmedInSnapshot = false;

    if (this.role === 'guest') {
      if (this.guestEventsDc?.readyState === 'open') {
        try {
          this.guestEventsDc.send(JSON.stringify({ t: 'leave' }));
        } catch {
          // ignore
        }
      }
      if (this.guestUsingRelay && this.roomCode) {
        const relayRef = doc(db, 'arena_rooms', this.roomCode, 'relay_inputs', CLOUD_PEER_ID);
        void deleteDoc(relayRef).catch(() => {});
      }
    }

    this.guestUsingRelay = false;
    if (this.guestPc) {
      try {
        this.guestPc.close();
      } catch {
        // ignore
      }
      this.guestPc = null;
    }
    this.guestEventsDc = null;
    this.guestStateDc = null;
  }
}

function waitForIceGathering(pc: RTCPeerConnection): Promise<string> {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === 'complete' && pc.localDescription?.sdp) {
      resolve(pc.localDescription.sdp);
      return;
    }

    let settled = false;
    let firstCandidateTimer: ReturnType<typeof setTimeout> | null = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (firstCandidateTimer) clearTimeout(firstCandidateTimer);
      clearTimeout(hardTimeout);
      pc.removeEventListener('icegatheringstatechange', onState);
      pc.removeEventListener('icecandidate', onCand);
      resolve(pc.localDescription?.sdp || '');
    };

    const onState = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };

    const onCand = (ev: RTCPeerConnectionIceEvent) => {
      if (!ev.candidate) {
        finish();
      } else if (!firstCandidateTimer) {
        // Setelah kandidat pertama masuk, beri maksimal 900ms agar ICE cepat selesai
        firstCandidateTimer = setTimeout(finish, 900);
      }
    };

    const hardTimeout = setTimeout(finish, 1800);
    pc.addEventListener('icegatheringstatechange', onState);
    pc.addEventListener('icecandidate', onCand);
  });
}

// Bantu ekspor utilitas untuk prediksi sisi tamu tanpa duplikasi kode
export function stepCloudGuestLocalPrediction(
  player: PlayerNetState,
  moveX: number,
  moveZ: number,
  aimAngle: number,
  dt: number,
  revealUntil: number
): boolean {
  if (!player || player.isDead || player.statusEffect === 'frozen') return false;
  const clampedDt = Math.min(0.05, Math.max(0.001, dt));
  const mag = Math.hypot(moveX, moveZ);

  if (mag > 0.05) {
    const speed =
      player.statusEffect === 'slowed'
        ? GAME_CONSTANTS.PLAYER_SLOW_SPEED
        : GAME_CONSTANTS.PLAYER_SPEED;
    const normX = moveX / Math.max(1, mag);
    const normZ = moveZ / Math.max(1, mag);
    player.vx = normX * speed;
    player.vz = normZ * speed;
    player.rotation = aimAngle;

    const nextX = player.x + player.vx * clampedDt;
    const nextZ = player.z + player.vz * clampedDt;
    const col = checkArenaCollision(nextX, nextZ, GAME_CONSTANTS.PLAYER_RADIUS);
    if (!col.collided) {
      player.x = nextX;
      player.z = nextZ;
    } else {
      player.x = nextX + col.normalX * col.penetration;
      player.z = nextZ + col.normalZ * col.penetration;
    }
  } else {
    player.vx = 0;
    player.vz = 0;
    player.rotation = aimAngle;
  }

  const now = Date.now();
  const inGrass =
    !player.isDead &&
    player.statusEffect !== 'burning' &&
    now > revealUntil &&
    isPointInGrassPatch(player.x, player.z) !== null;
  if (player.isHiddenInGrass !== inGrass) {
    player.isHiddenInGrass = inGrass;
    return true;
  }
  return false;
}
