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
  PLAYER_SLOW_SPEED: 6.75, // When slowed by mud
  PLAYER_RADIUS: 1.1,
  RESPAWN_SHIELD_SECONDS: 3.0,
  FREEZE_IMMUNITY_SECONDS: 3.0,
  GRASS_REVEAL_SECONDS: 1.4,
  GRASS_PROXIMITY_DETECT: 6.0,
  MAX_LIVES: 2,
  STARTING_LIVES: 2,
  MAX_HP: 100,
  WEAPON_SWAP_QUESTIONS_REQUIRED: 3,
  POTION_RECOVERY_LIVES: 1,
  MAX_PLAYERS_PER_ROOM: 40,
  MIN_BOTS: 4,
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
  { id: 'desa', name: 'Desa Petualang', centerX: 0, centerZ: 0, radius: 45, groundColor: '#65a30d' },
  { id: 'hutan', name: 'Hutan Rimba Blocky', centerX: -60, centerZ: -60, radius: 45, groundColor: '#22c55e' },
  { id: 'salju', name: 'Lembah Salju Kristal', centerX: 60, centerZ: -60, radius: 45, groundColor: '#f1f5f9' },
  { id: 'gurun', name: 'Gurun Piramida Emas', centerX: -60, centerZ: 60, radius: 45, groundColor: '#facc15' },
  { id: 'batu', name: 'Benteng Bukit Batu', centerX: 60, centerZ: 60, radius: 45, groundColor: '#94a3b8' },
  { id: 'danau', name: 'Danau Kristal Biru', centerX: 0, centerZ: -55, radius: 28, groundColor: '#0ea5e9' },
];

/**
 * Jaringan Jalan Berkelok-Kelok yang menghubungkan seluruh bioma arena
 * sehingga peta terasa hidup seperti dunia petualangan (bukan lahan datar kosong).
 */
export const WINDING_ROADS: WindingRoad[] = [
  {
    id: 'road_north_south',
    name: 'Jalan Berkelok Utama',
    width: 6.2,
    style: 'cobble',
    points: [
      { x: -12, z: -105 },
      { x: 18, z: -92 },
      { x: 34, z: -64 },
      { x: 26, z: -34 },
      { x: -6, z: -16 },
      { x: 0, z: 0 },
      { x: 14, z: 12 },
      { x: -12, z: 32 },
      { x: -26, z: 58 },
      { x: -8, z: 86 },
      { x: 16, z: 104 },
    ],
  },
  {
    id: 'road_west_east',
    name: 'Jalur Rimba ke Salju',
    width: 5.6,
    style: 'dirt',
    points: [
      { x: -104, z: -76 },
      { x: -82, z: -56 },
      { x: -50, z: -36 },
      { x: -28, z: -10 },
      { x: 0, z: 0 },
      { x: 30, z: -12 },
      { x: 54, z: -38 },
      { x: 84, z: -56 },
      { x: 102, z: -82 },
    ],
  },
  {
    id: 'road_south_loop',
    name: 'Jalur Gurun ke Benteng Batu',
    width: 5.6,
    style: 'sand_trail',
    points: [
      { x: -102, z: 72 },
      { x: -78, z: 88 },
      { x: -46, z: 72 },
      { x: -14, z: 62 },
      { x: 18, z: 76 },
      { x: 46, z: 60 },
      { x: 78, z: 86 },
      { x: 102, z: 66 },
    ],
  },
  {
    id: 'road_west_flank',
    name: 'Jalur Barat Berliku',
    width: 5.0,
    style: 'dirt',
    points: [
      { x: -82, z: -56 },
      { x: -94, z: -24 },
      { x: -74, z: 4 },
      { x: -92, z: 34 },
      { x: -78, z: 88 },
    ],
  },
  {
    id: 'road_east_flank',
    name: 'Jalur Timur Berliku',
    width: 5.0,
    style: 'snow_trail',
    points: [
      { x: 84, z: -56 },
      { x: 96, z: -24 },
      { x: 74, z: 6 },
      { x: 94, z: 36 },
      { x: 78, z: 86 },
    ],
  },
];

export const SPAWN_POINTS = [
  { x: 0, z: 0 },
  { x: -28, z: -10 },
  { x: 30, z: -12 },
  { x: -12, z: 32 },
  { x: -82, z: -56 },
  { x: 84, z: -56 },
  { x: -78, z: 88 },
  { x: 78, z: 86 },
  { x: -74, z: 4 },
  { x: 74, z: 6 },
  { x: 18, z: -92 },
  { x: -14, z: 62 },
];

/**
 * 28 Semak Rumput Tinggi di sepanjang tikungan jalan & jembatan untuk bersembunyi!
 */
export const GRASS_PATCHES: GrassPatch[] = [
  // Desa Tengah & Tikungan Jalan Utama
  { id: 'grass_center_nw', x: -11, z: -8, radius: 4.2, biome: 'grass' },
  { id: 'grass_center_ne', x: 12, z: -10, radius: 4.2, biome: 'grass' },
  { id: 'grass_center_sw', x: -11, z: 12, radius: 4.2, biome: 'grass' },
  { id: 'grass_center_se', x: 13, z: 22, radius: 4.2, biome: 'grass' },
  { id: 'grass_bend_n', x: 17, z: -26, radius: 4.6, biome: 'grass' },
  { id: 'grass_bend_w', x: -34, z: 12, radius: 4.6, biome: 'grass' },
  { id: 'grass_bend_e', x: 34, z: 10, radius: 4.6, biome: 'grass' },
  { id: 'grass_bend_s', x: -3, z: 54, radius: 4.6, biome: 'grass' },

  // Sepanjang Jalur Barat & Timur Berliku
  { id: 'grass_flank_w1', x: -84, z: -12, radius: 4.8, biome: 'forest' },
  { id: 'grass_flank_w2', x: -82, z: 20, radius: 4.8, biome: 'grass' },
  { id: 'grass_flank_e1', x: 84, z: -10, radius: 4.8, biome: 'grass' },
  { id: 'grass_flank_e2', x: 84, z: 22, radius: 4.8, biome: 'grass' },

  // Hutan Rimba
  { id: 'grass_forest_1', x: -46, z: -50, radius: 5.2, biome: 'forest' },
  { id: 'grass_forest_2', x: -72, z: -64, radius: 5.0, biome: 'forest' },
  { id: 'grass_forest_3', x: -60, z: -84, radius: 5.2, biome: 'forest' },
  { id: 'grass_forest_4', x: -94, z: -52, radius: 4.6, biome: 'forest' },

  // Tepi Danau Kristal
  { id: 'grass_lake_1', x: -24, z: -48, radius: 4.6, biome: 'lake' },
  { id: 'grass_lake_2', x: 24, z: -76, radius: 4.6, biome: 'lake' },
  { id: 'grass_lake_3', x: 0, z: -28, radius: 4.2, biome: 'lake' },

  // Oasis Gurun
  { id: 'grass_desert_1', x: -42, z: 56, radius: 4.6, biome: 'desert' },
  { id: 'grass_desert_2', x: -66, z: 76, radius: 4.6, biome: 'desert' },
  { id: 'grass_desert_3', x: -92, z: 56, radius: 4.6, biome: 'desert' },

  // Bukit Batu & Salju
  { id: 'grass_rock_1', x: 42, z: 46, radius: 4.8, biome: 'grass' },
  { id: 'grass_rock_2', x: 64, z: 72, radius: 4.8, biome: 'grass' },
  { id: 'grass_rock_3', x: 34, z: 82, radius: 4.6, biome: 'grass' },
  { id: 'grass_snow_1', x: 44, z: -48, radius: 4.6, biome: 'grass' },
  { id: 'grass_snow_2', x: 70, z: -74, radius: 4.6, biome: 'grass' },
  { id: 'grass_snow_3', x: 34, z: -92, radius: 4.6, biome: 'grass' },
];

/**
 * Rintangan & Landmark padat di sela-sela tikungan jalan berkelok
 * (diletakkan dengan teliti agar tidak menghalangi jalur jalan maupun titik spawn).
 */
export const ARENA_OBSTACLES: ArenaObstacle[] = [
  // Desa Petualang (Rumah, Menara, & Taman Pagar Sudut)
  { id: 'house_1', type: 'house', x: -20, z: -24, width: 8.5, depth: 8.5, height: 6.5, bouncable: true, biome: 'village' },
  { id: 'house_2', type: 'house', x: 22, z: -20, width: 8, depth: 8, height: 6, bouncable: true, biome: 'village' },
  { id: 'house_3', type: 'house', x: -24, z: 20, width: 8.5, depth: 8, height: 6.5, bouncable: true, biome: 'village' },
  { id: 'house_4', type: 'house', x: 24, z: 24, width: 9, depth: 8.5, height: 7, bouncable: true, biome: 'village' },
  { id: 'tower_center', type: 'tower', x: 2, z: 40, width: 6, depth: 6, height: 11.5, bouncable: true, biome: 'village' },

  // Tembok Taman & Pagar Penuh Liku di Sekitar Desa & Jalan
  { id: 'wall_west', type: 'wall', x: -48, z: 6, width: 3.5, depth: 16, height: 4.2, bouncable: true, biome: 'village' },
  { id: 'wall_east', type: 'wall', x: 48, z: -2, width: 3.5, depth: 16, height: 4.2, bouncable: true, biome: 'village' },
  { id: 'fence_nw', type: 'fence', x: -58, z: -14, width: 10, depth: 2.6, height: 2.8, bouncable: true, biome: 'forest' },
  { id: 'fence_ne', type: 'fence', x: 56, z: 16, width: 10, depth: 2.6, height: 2.8, bouncable: true, biome: 'rock' },
  { id: 'fence_sw', type: 'fence', x: -34, z: 38, width: 12, depth: 2.6, height: 2.8, bouncable: true, biome: 'village' },
  { id: 'fence_se', type: 'fence', x: 34, z: 42, width: 12, depth: 2.6, height: 2.8, bouncable: true, biome: 'village' },
  { id: 'wall_south', type: 'wall', x: 4, z: 92, width: 16, depth: 3.2, height: 4.2, bouncable: true, biome: 'village' },

  // Bukit Batu Raksasa
  { id: 'rock_1', type: 'rock', x: 58, z: 42, width: 11, depth: 9, height: 6.2, bouncable: true, biome: 'rock' },
  { id: 'rock_2', type: 'rock', x: 76, z: 62, width: 12, depth: 11, height: 8, bouncable: true, biome: 'rock' },
  { id: 'rock_3', type: 'rock', x: 46, z: 80, width: 9, depth: 8, height: 5.5, bouncable: true, biome: 'rock' },
  { id: 'rock_mid_w', type: 'rock', x: -62, z: 22, width: 8, depth: 7, height: 4.8, bouncable: true, biome: 'village' },
  { id: 'rock_mid_e', type: 'rock', x: 62, z: -20, width: 8, depth: 7, height: 4.8, bouncable: true, biome: 'snow' },

  // Piramida & Pilar Gurun
  { id: 'desert_shrine', type: 'house', x: -66, z: 54, width: 13, depth: 13, height: 9.5, bouncable: true, biome: 'desert' },
  { id: 'desert_pillar_1', type: 'tower', x: -86, z: 42, width: 4, depth: 4, height: 7.5, bouncable: true, biome: 'desert' },
  { id: 'desert_pillar_2', type: 'tower', x: -48, z: 44, width: 4, depth: 4, height: 7.5, bouncable: true, biome: 'desert' },
  { id: 'rock_4', type: 'rock', x: -58, z: 92, width: 8.5, depth: 8, height: 5.2, bouncable: true, biome: 'desert' },

  // Igloo & Menara Es Lembah Salju
  { id: 'snow_igloo', type: 'house', x: 64, z: -58, width: 10.5, depth: 10.5, height: 6.2, bouncable: true, biome: 'snow' },
  { id: 'ice_pillar_1', type: 'tower', x: 48, z: -78, width: 4.8, depth: 4.8, height: 8, bouncable: true, biome: 'snow' },
  { id: 'ice_pillar_2', type: 'tower', x: 84, z: -38, width: 4.8, depth: 4.8, height: 8, bouncable: true, biome: 'snow' },

  // Pondokan & Tunggul Pohon Raksasa Hutan Rimba
  { id: 'forest_lodge', type: 'house', x: -64, z: -58, width: 10.5, depth: 9.5, height: 6.8, bouncable: true, biome: 'forest' },
  { id: 'forest_stump_1', type: 'tree', x: -44, z: -74, width: 5.5, depth: 5.5, height: 5.2, bouncable: true, biome: 'forest' },
  { id: 'forest_stump_2', type: 'tree', x: -84, z: -38, width: 5.5, depth: 5.5, height: 5.2, bouncable: true, biome: 'forest' },
  { id: 'lake_tower_n', type: 'tower', x: -6, z: -88, width: 5, depth: 5, height: 9, bouncable: true, biome: 'village' },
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
 * Checks circle (player/projectile) collision against all arena obstacles and outer walls.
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
