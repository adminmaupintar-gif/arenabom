import { schema, t } from '@colyseus/schema';

export const PlayerSchema = schema({
  id: t.string(),
  deviceId: t.string(),
  name: t.string(),
  characterId: t.string(),
  colorVariant: t.uint8(),
  x: t.float32(),
  z: t.float32(),
  rotation: t.float32(),
  vx: t.float32(),
  vz: t.float32(),
  hp: t.uint8().default(100),
  maxHp: t.uint8().default(100),
  lives: t.uint8().default(2),
  selectedWeapon: t.string().default('bom'),
  statusEffect: t.string().default('none'),
  statusEffectTimer: t.float32().default(0),
  isShielded: t.boolean().default(false),
  shieldTimer: t.float32().default(0),
  shieldActivated: t.boolean().default(false),
  isHiddenInGrass: t.boolean().default(false),
  isDead: t.boolean().default(false),
  kills: t.uint16().default(0),
  ping: t.uint16().default(20),
  isBot: t.boolean().default(false),
  activeEmoji: t.string().default(''),
  emojiTimer: t.float32().default(0),
  lastProcessedSeq: t.uint32().default(0),
}, 'PlayerSchema');

export type PlayerSchemaType = typeof PlayerSchema['~type'];

export const ProjectileSchema = schema({
  id: t.string(),
  shooterId: t.string(),
  weaponType: t.string(),
  x: t.float32(),
  y: t.float32(),
  z: t.float32(),
  vx: t.float32(),
  vy: t.float32(),
  vz: t.float32(),
  hasBounced: t.boolean().default(false),
  bounceCount: t.uint8().default(0),
  createdAt: t.float64().default(0),
  lifetime: t.float32().default(5),
}, 'ProjectileSchema');

export type ProjectileSchemaType = typeof ProjectileSchema['~type'];

export const FirePuddleSchema = schema({
  id: t.string(),
  x: t.float32(),
  z: t.float32(),
  radius: t.float32().default(2.5),
  expiresAt: t.float64().default(0),
  puddleType: t.string().default('fire'),
  ownerId: t.string().default(''),
}, 'FirePuddleSchema');

export type FirePuddleSchemaType = typeof FirePuddleSchema['~type'];

export const ArenaRoomState = schema({
  roomCode: t.string().default('PUBLIK'),
  isPrivate: t.boolean().default(false),
  players: t.map(PlayerSchema),
  projectiles: t.map(ProjectileSchema),
  firePuddles: t.map(FirePuddleSchema),
  serverTime: t.float64().default(0),
}, 'ArenaRoomState');

export type ArenaRoomStateType = typeof ArenaRoomState['~type'];
