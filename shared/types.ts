/**
 * Shared types for Arena Lempar Senjata Edukasi 3D
 */

export type WeaponType = 'bom' | 'es' | 'api' | 'batu' | 'lumpur' | 'petir';

export interface WeaponConfig {
  id: WeaponType;
  nama: string;
  ikon: string;
  warna: string;
  damage: number;
  cooldown: number; // in seconds
  kecepatan: number;
  jarakMaksimal: number;
  radiusEfek?: number;
  durasiEfek?: number; // e.g. freeze or burn duration
  deskripsi: string;
  kelebihan: string;
  kekurangan: string;
}

export type StatusEffectType = 'none' | 'frozen' | 'burning' | 'slowed';

export type RoomMode = 'public' | 'host' | 'join';

export interface RoomLookupResult {
  exists: boolean;
  roomId?: string;
  roomCode?: string;
  hostName?: string;
  playerCount?: number;
  maxPlayers?: number;
  isLocalMode?: boolean;
  error?: string;
}

export interface PlayerNetState {
  id: string;
  deviceId: string;
  name: string;
  characterId: string;
  colorVariant: number;
  x: number;
  z: number;
  rotation: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  lives: number;
  selectedWeapon: WeaponType;
  statusEffect: StatusEffectType;
  statusEffectTimer: number;
  isShielded: boolean;
  shieldTimer: number;
  shieldActivated?: boolean;
  isHiddenInGrass: boolean;
  isDead: boolean;
  kills: number;
  ping: number;
  isBot?: boolean;
  activeEmoji?: string;
  emojiTimer?: number;
  lastAttackAt?: number;
  lastProcessedSeq?: number;
}

export interface ProjectileNetState {
  id: string;
  shooterId: string;
  weaponType: WeaponType;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  hasBounced: boolean;
  bounceCount?: number;
  createdAt: number;
  lifetime: number;
}

export interface FirePuddleNetState {
  id: string;
  x: number;
  z: number;
  radius: number;
  expiresAt: number;
  puddleType?: 'fire' | 'mud';
  ownerId?: string;
}

export interface GrassPatch {
  id: string;
  x: number;
  z: number;
  radius: number;
  biome: 'grass' | 'forest' | 'lake' | 'desert';
}

export interface WindingRoad {
  id: string;
  name: string;
  width: number;
  style: 'cobble' | 'dirt' | 'sand_trail' | 'snow_trail';
  points: Array<{ x: number; z: number }>;
}

export interface ArenaObstacle {
  id: string;
  type: 'house' | 'wall' | 'rock' | 'tree' | 'fence' | 'tower' | 'cliff';
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  rotation?: number;
  bouncable: boolean;
  biome?: 'village' | 'forest' | 'snow' | 'desert' | 'rock';
}

export interface QuizQuestionClient {
  id: number;
  kategori: string;
  pertanyaan: string;
  pilihan: string[]; // randomized order on client
  pembahasan?: string;
}

export interface QuizQuestionServer extends QuizQuestionClient {
  jawaban: string; // letter (A, B, C, D)
}

export interface DeviceProfile {
  deviceId: string;
  nickname: string;
  characterId: string;
  colorVariant: number;
  selectedWeapon: WeaponType;
  lives: number;
  kills: number;
  correctAnswersCount: number;
  totalQuizzesAnswered: number;
  lastActive: number;
}

export interface PlayerInputPayload {
  seq: number;
  moveX: number;
  moveZ: number;
  aimAngle: number;
  attack: boolean;
  timestamp: number;
}

export interface WeaponSwapSession {
  targetWeapon: WeaponType;
  correctNeeded: number;
  correctCount: number;
  answeredQuestionIds: number[];
  currentQuestion?: QuizQuestionClient;
}

export interface FloatingTextEvent {
  id: string;
  text: string;
  x: number;
  y: number;
  z: number;
  color: string;
  type: 'damage' | 'status' | 'info';
}
