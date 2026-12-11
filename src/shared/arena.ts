import { ArenaObstacle, GrassPatch, WindingRoad } from './types.ts';

export const ARENA_SIZE = 240;
export const ARENA_HALF = ARENA_SIZE / 2; // 120
export const ARENA_BOUNDS = {
  minX: -ARENA_HALF + 3,
  maxX: ARENA_HALF - 3,
  minZ: -ARENA_HALF + 3,
  maxZ: ARENA_HALF - 3,
};

export const GAME_CONSTANTS = {
  PLAYER_SPEED: 13.5,
  PLAYER_SLOW_SPEED: 6.5, // Saat terkena efek lumpur / lumpur hisap
  PLAYER_RADIUS: 1.1,
  RESPAWN_SHIELD_SECONDS: 2.0,
  FREEZE_IMMUNITY_SECONDS: 3.0,
  GRASS_REVEAL_SECONDS: 1.4,
  GRASS_PROXIMITY_DETECT: 6.0,
  MAX_LIVES: 2,
  STARTING_LIVES: 2,
  MAX_HP: 100,
  BURN_MIN_HP_FLOOR: 20, // Bakar bola api menurunkan HP sampai batas 20
  MUD_PUDDLE_DURATION_MS: 6000,
  MUD_PUDDLE_RADIUS: 3.5,
  MUD_PUDDLE_DAMAGE: 4,
  MUD_PUDDLE_TICK_MS: 800,
  FIRE_PUDDLE_DURATION_MS: 4500,
  FIRE_PUDDLE_RADIUS: 2.6,
  PROJECTILE_OBSTACLE_RADIUS: 0.85,
  PROJECTILE_HIT_RADIUS_BONUS: 1.8, // Ukuran tabrakan proyektil 2x lebih besar selaras dengan visual skala 3.7
  MINIMAP_VISION_RADIUS: 38.0, // Jarak pandang minimap ala Mobile Legends (musuh di luar jarak ini tidak terlihat di minimap)
  WEAPON_SWAP_QUESTIONS_REQUIRED: 3,
  POTION_RECOVERY_LIVES: 1,
  MAX_PLAYERS_PER_ROOM: 20,
  PUBLIC_MIN_TOTAL_ACTORS: 5, // 1 pemain = 4 bot; tiap pemain baru menggantikan 1 bot sampai 0 bot
  PRIVATE_BOT_COUNT: 1, // Room kode unik hanya berisi pemain yang bergabung + 1 bot
  MIN_BOTS: 4,
  STONE_MAX_BOUNCES: 3,
};

export interface ArenaZone {
  id: string;
  name: string;
  centerX: number;
  centerZ: number;
  radius: number;
  groundColor: string;
}

export const ARENA_ZONES: ArenaZone[] = [
  { id: 'desa', name: 'Persimpangan Bobolan Tengah', centerX: 0, centerZ: 0, radius: 42, groundColor: '#65a30d' },
  { id: 'hutan', name: 'Ngarai Tebing Rimba', centerX: -62, centerZ: -62, radius: 48, groundColor: '#22c55e' },
  { id: 'salju', name: 'Ngarai Tebing Salju', centerX: 62, centerZ: -62, radius: 48, groundColor: '#f1f5f9' },
  { id: 'gurun', name: 'Ngarai Tebing Gurun', centerX: -62, centerZ: 62, radius: 48, groundColor: '#facc15' },
  { id: 'batu', name: 'Ngarai Benteng Batu', centerX: 62, centerZ: 62, radius: 48, groundColor: '#94a3b8' },
  { id: 'danau', name: 'Celah Danau Kristal', centerX: 0, centerZ: -55, radius: 24, groundColor: '#0ea5e9' },
];

/**
 * Sirkuit Arena Balapan Tebing Berkelok-Kelok + Jalan Tengah (Bobolan)
 * yang saling terhubung dari satu jalur ke jalur lain melalui celah tebing batu.
 */
export const WINDING_ROADS: WindingRoad[] = [
  {
    id: 'road_canyon_north',
    name: 'Lintasan Tebing Utara',
    width: 7.5,
    style: 'cobble',
    points: [
      { x: -92, z: -48 },
      { x: -82, z: -86 },
      { x: -42, z: -96 },
      { x: 0, z: -84 },
      { x: 44, z: -96 },
      { x: 84, z: -84 },
      { x: 96, z: -44 },
    ],
  },
  {
    id: 'road_canyon_south',
    name: 'Lintasan Tebing Selatan',
    width: 7.5,
    style: 'sand_trail',
    points: [
      { x: -92, z: 48 },
      { x: -82, z: 86 },
      { x: -42, z: 96 },
      { x: 0, z: 84 },
      { x: 44, z: 96 },
      { x: 84, z: 84 },
      { x: 96, z: 44 },
    ],
  },
  {
    id: 'road_canyon_west',
    name: 'Lintasan S-Bend Barat',
    width: 7.0,
    style: 'dirt',
    points: [
      { x: -92, z: -48 },
      { x: -100, z: -18 },
      { x: -80, z: 0 },
      { x: -100, z: 22 },
      { x: -92, z: 48 },
    ],
  },
  {
    id: 'road_canyon_east',
    name: 'Lintasan S-Bend Timur',
    width: 7.0,
    style: 'snow_trail',
    points: [
      { x: 96, z: -44 },
      { x: 100, z: -16 },
      { x: 80, z: 0 },
      { x: 100, z: 20 },
      { x: 96, z: 44 },
    ],
  },
  {
    id: 'road_bobolan_we',
    name: 'Jalan Tengah Bobolan Barat-Timur',
    width: 6.4,
    style: 'cobble',
    points: [
      { x: -80, z: 0 },
      { x: -54, z: -14 },
      { x: -26, z: 8 },
      { x: 0, z: 0 },
      { x: 26, z: -8 },
      { x: 54, z: 14 },
      { x: 80, z: 0 },
    ],
  },
  {
    id: 'road_bobolan_ns',
    name: 'Jalan Tengah Bobolan Utara-Selatan',
    width: 6.4,
    style: 'cobble',
    points: [
      { x: 0, z: -84 },
      { x: 14, z: -54 },
      { x: -8, z: -26 },
      { x: 0, z: 0 },
      { x: 8, z: 26 },
      { x: -14, z: 54 },
      { x: 0, z: 84 },
    ],
  },
];

export const SPAWN_POINTS = [
  // 1. Koridor Tebing Utara (Kuadran Baratlaut & Timurlaut)
  { x: -92, z: -48 },
  { x: -82, z: -86 },
  { x: -42, z: -96 },
  { x: 0, z: -84 },
  { x: 44, z: -96 },
  { x: 84, z: -84 },
  { x: 96, z: -44 },

  // 2. Koridor Tebing Selatan (Kuadran Baratdaya & Tengggara)
  { x: -92, z: 48 },
  { x: -82, z: 86 },
  { x: -42, z: 96 },
  { x: 0, z: 84 },
  { x: 44, z: 96 },
  { x: 84, z: 84 },
  { x: 96, z: 44 },

  // 3. Koridor S-Bend Barat & Timur
  { x: -100, z: -18 },
  { x: -80, z: 0 },
  { x: -100, z: 22 },
  { x: 100, z: -16 },
  { x: 80, z: 0 },
  { x: 100, z: 20 },

  // 4. Koridor Bobolan Tengah (Persimpangan Celah Bebatuan)
  { x: -54, z: -14 },
  { x: -26, z: 8 },
  { x: 0, z: 0 },
  { x: 26, z: -8 },
  { x: 54, z: 14 },
  { x: 14, z: -54 },
  { x: -8, z: -26 },
  { x: 8, z: 26 },
  { x: -14, z: 54 },
];

/**
 * 28 Semak Rumput Tinggi di tikungan tebing & celah bobolan tengah untuk bersembunyi!
 */
export const GRASS_PATCHES: GrassPatch[] = [
  // Celah Bobolan Tengah
  { id: 'grass_mid_nw', x: -18, z: -4, radius: 3.8, biome: 'grass' },
  { id: 'grass_mid_ne', x: 18, z: 4, radius: 3.8, biome: 'grass' },
  { id: 'grass_mid_sw', x: -6, z: 36, radius: 4.0, biome: 'grass' },
  { id: 'grass_mid_se', x: 6, z: -36, radius: 4.0, biome: 'lake' },

  // Bobolan Barat & Timur
  { id: 'grass_bob_w1', x: -46, z: -48, radius: 4.5, biome: 'forest' },
  { id: 'grass_bob_w2', x: -46, z: 52, radius: 4.5, biome: 'desert' },
  { id: 'grass_bob_e1', x: 46, z: -52, radius: 4.5, biome: 'lake' },
  { id: 'grass_bob_e2', x: 48, z: 46, radius: 4.5, biome: 'grass' },

  // Tikungan S-Bend Barat & Timur
  { id: 'grass_flank_w1', x: -88, z: -24, radius: 4.4, biome: 'forest' },
  { id: 'grass_flank_w2', x: -88, z: 24, radius: 4.4, biome: 'desert' },
  { id: 'grass_flank_e1', x: 88, z: -24, radius: 4.4, biome: 'lake' },
  { id: 'grass_flank_e2', x: 88, z: 24, radius: 4.4, biome: 'grass' },

  // Tikungan Tebing Utara & Hutan Rimba
  { id: 'grass_nw_1', x: -66, z: -78, radius: 4.6, biome: 'forest' },
  { id: 'grass_nw_2', x: -26, z: -86, radius: 4.4, biome: 'forest' },
  { id: 'grass_nw_3', x: -78, z: -42, radius: 4.4, biome: 'forest' },
  { id: 'grass_lake_n', x: -16, z: -64, radius: 4.2, biome: 'lake' },

  // Tikungan Tebing Salju Timur Laut
  { id: 'grass_ne_1', x: 66, z: -78, radius: 4.4, biome: 'lake' },
  { id: 'grass_ne_2', x: 24, z: -86, radius: 4.4, biome: 'grass' },
  { id: 'grass_ne_3', x: 80, z: -42, radius: 4.4, biome: 'grass' },
  { id: 'grass_ne_4', x: 48, z: -26, radius: 4.2, biome: 'lake' },

  // Tikungan Tebing Gurun Barat Daya
  { id: 'grass_sw_1', x: -66, z: 78, radius: 4.5, biome: 'desert' },
  { id: 'grass_sw_2', x: -24, z: 86, radius: 4.4, biome: 'desert' },
  { id: 'grass_sw_3', x: -78, z: 42, radius: 4.4, biome: 'desert' },
  { id: 'grass_sw_4', x: -46, z: 28, radius: 4.2, biome: 'desert' },

  // Tikungan Tebing Benteng Batu Tenggara
  { id: 'grass_se_1', x: 66, z: 78, radius: 4.5, biome: 'grass' },
  { id: 'grass_se_2', x: 26, z: 86, radius: 4.4, biome: 'grass' },
  { id: 'grass_se_3', x: 80, z: 42, radius: 4.4, biome: 'grass' },
  { id: 'grass_se_4', x: 46, z: -2, radius: 4.0, biome: 'grass' },
];

/**
 * Formasi Tebing Ngarai, Tembok Benteng, dan Bebatuan Besar yang membentuk
 * lintasan berkelok-kelok dengan celah bobolan yang menghubungkan seluruh sisi arena!
 * Semua rintangan memiliki bouncable: true agar Batu Pantul dapat memantul hingga 3x.
 */
export const ARENA_OBSTACLES: ArenaObstacle[] = [
  // === 1. EMPAT PILAR TEBING TENGAH (Bingkai Persimpangan Bobolan & Arena Pantul Batu) ===
  { id: 'pillar_mid_nw', type: 'tower', x: -18, z: -18, width: 5, depth: 5, height: 8.5, bouncable: true, biome: 'rock' },
  { id: 'pillar_mid_ne', type: 'tower', x: 18, z: -18, width: 5, depth: 5, height: 8.5, bouncable: true, biome: 'snow' },
  { id: 'pillar_mid_sw', type: 'tower', x: -18, z: 18, width: 5, depth: 5, height: 8.5, bouncable: true, biome: 'desert' },
  { id: 'pillar_mid_se', type: 'tower', x: 18, z: 18, width: 5, depth: 5, height: 8.5, bouncable: true, biome: 'rock' },

  // === 2. GUGUSAN TEBING BARAT LAUT (Rimba Berkelok + Celah Bobolan Tengah) ===
  { id: 'cliff_nw_1', type: 'cliff', x: -60, z: -64, width: 16, depth: 11, height: 11.5, bouncable: true, biome: 'forest' },
  { id: 'cliff_nw_2', type: 'cliff', x: -30, z: -58, width: 13, depth: 10, height: 9.5, bouncable: true, biome: 'rock' },
  { id: 'cliff_nw_3', type: 'cliff', x: -66, z: -34, width: 12, depth: 12, height: 10.5, bouncable: true, biome: 'forest' },
  { id: 'rock_nw_gate', type: 'rock', x: -34, z: -28, width: 8.5, depth: 7.5, height: 6.2, bouncable: true, biome: 'rock' },
  { id: 'wall_nw_ridge', type: 'wall', x: -20, z: -74, width: 14, depth: 3.8, height: 5.5, bouncable: true, biome: 'rock' },

  // === 3. GUGUSAN TEBING TIMUR LAUT (Salju Berkelok + Celah Bobolan Tengah) ===
  { id: 'cliff_ne_1', type: 'cliff', x: 60, z: -64, width: 16, depth: 11, height: 12.0, bouncable: true, biome: 'snow' },
  { id: 'cliff_ne_2', type: 'cliff', x: 30, z: -42, width: 12, depth: 10, height: 9.5, bouncable: true, biome: 'snow' },
  { id: 'cliff_ne_3', type: 'cliff', x: 66, z: -32, width: 12, depth: 10, height: 10.5, bouncable: true, biome: 'rock' },
  { id: 'wall_ne_ridge', type: 'wall', x: 38, z: -72, width: 14, depth: 3.8, height: 5.5, bouncable: true, biome: 'snow' },
  { id: 'rock_ne_chicane', type: 'rock', x: 52, z: -12, width: 8.5, depth: 7.5, height: 6.0, bouncable: true, biome: 'rock' },

  // === 4. GUGUSAN TEBING BARAT DAYA (Gurun Berkelok + Celah Bobolan Tengah) ===
  { id: 'cliff_sw_1', type: 'cliff', x: -60, z: 62, width: 16, depth: 12, height: 11.5, bouncable: true, biome: 'desert' },
  { id: 'cliff_sw_2', type: 'cliff', x: -30, z: 46, width: 12, depth: 10, height: 9.0, bouncable: true, biome: 'desert' },
  { id: 'cliff_sw_3', type: 'cliff', x: -66, z: 30, width: 12, depth: 11, height: 10.0, bouncable: true, biome: 'rock' },
  { id: 'wall_sw_ridge', type: 'wall', x: -34, z: 72, width: 14, depth: 3.8, height: 5.5, bouncable: true, biome: 'desert' },
  { id: 'rock_sw_chicane', type: 'rock', x: -52, z: 12, width: 8.5, depth: 7.5, height: 6.0, bouncable: true, biome: 'desert' },

  // === 5. GUGUSAN TEBING TENGGARA (Benteng Batu Berkelok + Celah Bobolan Tengah) ===
  { id: 'cliff_se_1', type: 'cliff', x: 60, z: 62, width: 16, depth: 12, height: 12.5, bouncable: true, biome: 'rock' },
  { id: 'cliff_se_2', type: 'cliff', x: 32, z: 54, width: 12, depth: 10, height: 9.5, bouncable: true, biome: 'rock' },
  { id: 'cliff_se_3', type: 'cliff', x: 66, z: 32, width: 12, depth: 10, height: 10.0, bouncable: true, biome: 'rock' },
  { id: 'wall_se_ridge', type: 'wall', x: 40, z: 74, width: 14, depth: 3.8, height: 5.5, bouncable: true, biome: 'rock' },
  { id: 'rock_se_chicane', type: 'rock', x: 30, z: 24, width: 8.5, depth: 7.5, height: 6.2, bouncable: true, biome: 'rock' },

  // === 6. TEBING SUDUT LUAR & TIKUNGAN BALAP (Membentuk Lekuk Sirkuit Luar) ===
  { id: 'corner_cliff_nw', type: 'cliff', x: -103, z: -103, width: 16, depth: 16, height: 15.0, bouncable: true, biome: 'forest' },
  { id: 'corner_cliff_ne', type: 'cliff', x: 103, z: -103, width: 16, depth: 16, height: 15.0, bouncable: true, biome: 'snow' },
  { id: 'corner_cliff_sw', type: 'cliff', x: -103, z: 103, width: 16, depth: 16, height: 15.0, bouncable: true, biome: 'desert' },
  { id: 'corner_cliff_se', type: 'cliff', x: 103, z: 103, width: 16, depth: 16, height: 15.0, bouncable: true, biome: 'rock' },

  // Pagar Pembatas Tikungan Ngarai (untuk pantulan seru Batu Pantul)
  { id: 'fence_north_bend', type: 'fence', x: 0, z: -106, width: 18, depth: 3.2, height: 3.5, bouncable: true, biome: 'rock' },
  { id: 'fence_south_bend', type: 'fence', x: 0, z: 106, width: 18, depth: 3.2, height: 3.5, bouncable: true, biome: 'desert' },
  { id: 'fence_west_bend', type: 'fence', x: -64, z: 0, width: 3.2, depth: 12, height: 3.5, bouncable: true, biome: 'rock' },
  { id: 'fence_east_bend', type: 'fence', x: 64, z: 0, width: 3.2, depth: 12, height: 3.5, bouncable: true, biome: 'rock' },
];

export interface CollisionResult {
  collided: boolean;
  normalX: number;
  normalZ: number;
  penetration: number;
}

export function isPointInGrassPatch(x: number, z: number): GrassPatch | null {
  for (const patch of GRASS_PATCHES) {
    const dist = Math.hypot(x - patch.x, z - patch.z);
    if (dist <= patch.radius) {
      return patch;
    }
  }
  return null;
}

/**
 * Checks circle (player/projectile) collision against all arena cliff walls, rocks, and outer walls.
 */
export function checkArenaCollision(
  x: number,
  z: number,
  radius: number
): CollisionResult {
  if (x - radius < ARENA_BOUNDS.minX) {
    return { collided: true, normalX: 1, normalZ: 0, penetration: ARENA_BOUNDS.minX - (x - radius) };
  }
  if (x + radius > ARENA_BOUNDS.maxX) {
    return { collided: true, normalX: -1, normalZ: 0, penetration: (x + radius) - ARENA_BOUNDS.maxX };
  }
  if (z - radius < ARENA_BOUNDS.minZ) {
    return { collided: true, normalX: 0, normalZ: 1, penetration: ARENA_BOUNDS.minZ - (z - radius) };
  }
  if (z + radius > ARENA_BOUNDS.maxZ) {
    return { collided: true, normalX: 0, normalZ: -1, penetration: (z + radius) - ARENA_BOUNDS.maxZ };
  }

  for (const obs of ARENA_OBSTACLES) {
    const halfW = obs.width / 2;
    const halfD = obs.depth / 2;
    const minX = obs.x - halfW;
    const maxX = obs.x + halfW;
    const minZ = obs.z - halfD;
    const maxZ = obs.z + halfD;

    const closestX = Math.max(minX, Math.min(maxX, x));
    const closestZ = Math.max(minZ, Math.min(maxZ, z));

    const distX = x - closestX;
    const distZ = z - closestZ;
    const distSq = distX * distX + distZ * distZ;

    if (distSq < radius * radius) {
      const dist = Math.sqrt(distSq);
      let normalX = 0;
      let normalZ = 0;

      if (dist > 0.0001) {
        normalX = distX / dist;
        normalZ = distZ / dist;
      } else {
        const dLeft = x - minX;
        const dRight = maxX - x;
        const dTop = z - minZ;
        const dBottom = maxZ - z;
        const minEdge = Math.min(dLeft, dRight, dTop, dBottom);
        if (minEdge === dLeft) normalX = -1;
        else if (minEdge === dRight) normalX = 1;
        else if (minEdge === dTop) normalZ = -1;
        else normalZ = 1;
      }

      return {
        collided: true,
        normalX,
        normalZ,
        penetration: radius - dist,
      };
    }
  }

  return { collided: false, normalX: 0, normalZ: 0, penetration: 0 };
}
