import React, { useMemo, useRef, useEffect } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import { ARENA_OBSTACLES, ARENA_SIZE, GRASS_PATCHES, WINDING_ROADS } from '../../shared/arena.ts';
import { FirePuddleNetState, PlayerNetState, WindingRoad } from '../../shared/types.ts';
import { ExplosionEffectEvent, networkManager } from '../../services/network.ts';
import {
  getGrassTexture,
  getForestTexture,
  getCobbleTexture,
  getSandTexture,
  getSnowTexture,
  getStoneWallTexture,
  getWoodTexture,
  getRoofTexture,
} from '../../utils/textures.ts';

interface VoxelArenaProps {
  firePuddles: FirePuddleNetState[];
  explosions: ExplosionEffectEvent[];
}

interface GrassBladeData {
  x: number;
  z: number;
  height: number;
  scaleXZ: number;
  rotY: number;
  phase: number;
  color: THREE.Color;
}

/**
 * Membangun BufferGeometry pita jalan datar yang mengikuti kurva CatmullRom halus (berkelok-kelok)
 */
function buildWindingRoadGeometry(road: WindingRoad, widthOffset = 0, segments = 64): THREE.BufferGeometry {
  const vecPoints = road.points.map((p) => new THREE.Vector3(p.x, 0, p.z));
  const curve = new THREE.CatmullRomCurve3(vecPoints, false, 'catmullrom', 0.45);
  const halfW = (road.width + widthOffset) / 2;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  let accumDist = 0;
  let prevPt: THREE.Vector3 | null = null;

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const pt = curve.getPointAt(t);
    const tan = curve.getTangentAt(t).normalize();
    if (prevPt) {
      accumDist += pt.distanceTo(prevPt);
    }
    prevPt = pt.clone();

    // Vektor tegak lurus di bidang XZ
    const nx = -tan.z;
    const nz = tan.x;

    positions.push(pt.x - nx * halfW, 0, pt.z - nz * halfW);
    positions.push(pt.x + nx * halfW, 0, pt.z + nz * halfW);

    const vCoord = accumDist / 7;
    uvs.push(0, vCoord);
    uvs.push(1, vCoord);

    if (i < segments) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export const VoxelArena: React.FC<VoxelArenaProps> = ({ firePuddles, explosions }) => {
  const grassTex = useMemo(() => getGrassTexture(22), []);
  const forestTex = useMemo(() => getForestTexture(7), []);
  const cobbleTex = useMemo(() => getCobbleTexture(4), []);
  const roadCobbleTex = useMemo(() => getCobbleTexture(1), []);
  const sandTex = useMemo(() => getSandTexture(8), []);
  const snowTex = useMemo(() => getSnowTexture(8), []);
  const wallTex = useMemo(() => getStoneWallTexture(16, 1), []);
  const rockTex = useMemo(() => getStoneWallTexture(3, 2), []);
  const woodTex = useMemo(() => getWoodTexture(2, 2), []);
  const redRoofTex = useMemo(() => getRoofTexture('#dc2626', 3), []);
  const greenRoofTex = useMemo(() => getRoofTexture('#15803d', 3), []);

  // Pre-build geometries untuk jalan berkelok-kelok + tepian batunya + lentera pinggir jalan
  const roadGeometries = useMemo(() => {
    const lanternPositions: Array<{ x: number; z: number }> = [];
    const items = WINDING_ROADS.map((road) => {
      const mainGeo = buildWindingRoadGeometry(road, 0, 72);
      const curbGeo = buildWindingRoadGeometry(road, 1.35, 72);

      // Tambahkan lentera kayu di tepi beberapa titik belokan
      const curve = new THREE.CatmullRomCurve3(
        road.points.map((p) => new THREE.Vector3(p.x, 0, p.z)),
        false,
        'catmullrom',
        0.45
      );
      for (const t of [0.18, 0.42, 0.68, 0.88]) {
        const pt = curve.getPointAt(t);
        const tan = curve.getTangentAt(t).normalize();
        const side = t === 0.42 ? -1 : 1;
        const offset = (road.width / 2 + 1.4) * side;
        lanternPositions.push({
          x: pt.x + -tan.z * offset,
          z: pt.z + tan.x * offset,
        });
      }

      return { road, mainGeo, curbGeo };
    });
    return { items, lanternPositions };
  }, []);

  useEffect(() => {
    return () => {
      roadGeometries.items.forEach((item) => {
        item.mainGeo.dispose();
        item.curbGeo.dispose();
      });
    };
  }, [roadGeometries]);

  // Pohon-pohon & batu kecil dekoratif agar peta penuh warna dan tidak kosong
  const trees = useMemo(() => {
    const list: Array<{ x: number; z: number; scale: number; type: 'pine' | 'oak' | 'snow' }> = [];
    let s = 12345;
    const rnd = () => {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };

    const overlapsObstacleOrRoad = (x: number, z: number) => {
      for (const obs of ARENA_OBSTACLES) {
        if (Math.abs(x - obs.x) < obs.width / 2 + 3.0 && Math.abs(z - obs.z) < obs.depth / 2 + 3.0) {
          return true;
        }
      }
      for (const road of WINDING_ROADS) {
        for (const pt of road.points) {
          if (Math.hypot(x - pt.x, z - pt.z) < road.width + 2.5) return true;
        }
      }
      return false;
    };

    // Pohon Hutan Rimba
    for (let i = 0; i < 32; i++) {
      const angle = rnd() * Math.PI * 2;
      const dist = 12 + rnd() * 32;
      const x = -60 + Math.cos(angle) * dist;
      const z = -60 + Math.sin(angle) * dist;
      if (!overlapsObstacleOrRoad(x, z)) {
        list.push({ x, z, scale: 0.85 + rnd() * 0.45, type: i % 4 === 0 ? 'oak' : 'pine' });
      }
    }

    // Pohon Salju
    for (let i = 0; i < 22; i++) {
      const angle = rnd() * Math.PI * 2;
      const dist = 12 + rnd() * 28;
      const x = 60 + Math.cos(angle) * dist;
      const z = -60 + Math.sin(angle) * dist;
      if (!overlapsObstacleOrRoad(x, z)) {
        list.push({ x, z, scale: 0.8 + rnd() * 0.4, type: 'snow' });
      }
    }

    // Pohon Taman Desa & Tepi Jalan
    const parkTrees = [
      { x: -34, z: -26, type: 'oak' as const },
      { x: 34, z: -26, type: 'oak' as const },
      { x: -36, z: 26, type: 'oak' as const },
      { x: 36, z: 26, type: 'oak' as const },
      { x: -16, z: 48, type: 'pine' as const },
      { x: 18, z: 48, type: 'oak' as const },
      { x: -42, z: -6, type: 'oak' as const },
      { x: 42, z: 10, type: 'oak' as const },
    ];
    for (const pt of parkTrees) {
      list.push({ x: pt.x, z: pt.z, scale: 1.0, type: pt.type });
    }

    // Pohon Tepi Dinding Arena
    const border = ARENA_SIZE / 2 - 6;
    for (let p = -border + 12; p <= border - 12; p += 16) {
      list.push({ x: p, z: -border, scale: 1.15, type: 'pine' });
      list.push({ x: p, z: border, scale: 1.15, type: 'pine' });
      list.push({ x: -border, z: p, scale: 1.15, type: 'pine' });
      list.push({ x: border, z: p, scale: 1.15, type: 'pine' });
    }

    return list;
  }, []);

  const horizonMountains = useMemo(() => {
    const peaks: Array<{ x: number; z: number; radius: number; height: number; color: string }> = [];
    const dist = ARENA_SIZE / 2 + 55;
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const r = dist + (i % 3) * 22;
      const h = 24 + (i % 4) * 11;
      peaks.push({
        x: Math.cos(a) * r,
        z: Math.sin(a) * r,
        radius: 26 + (i % 3) * 8,
        height: h,
        color: i % 5 === 1 ? '#e2e8f0' : i % 2 === 0 ? '#15803d' : '#166534',
      });
    }
    return peaks;
  }, []);

  const clouds = useMemo(() => {
    return [
      { x: -65, y: 42, z: -70, s: 1.2 },
      { x: 35, y: 48, z: -85, s: 1.5 },
      { x: 80, y: 44, z: -15, s: 1.1 },
      { x: -85, y: 46, z: 30, s: 1.4 },
      { x: 15, y: 50, z: 75, s: 1.3 },
      { x: -35, y: 43, z: 15, s: 1.0 },
    ];
  }, []);

  // Tall Stealth Grass Blades (InstancedMesh membaca networkManager.players di ~20fps agar ringan & ping stabil)
  const grassMeshRef = useRef<THREE.InstancedMesh>(null);
  const cloudsGroupRef = useRef<THREE.Group>(null);
  const grassUpdateAccumRef = useRef(0);
  const tempObj = useMemo(() => new THREE.Object3D(), []);

  const grassBlades = useMemo<GrassBladeData[]>(() => {
    const blades: GrassBladeData[] = [];
    let s = 98765;
    const rnd = () => {
      s = (s * 1664525 + 1013904223) % 4294967296;
      return s / 4294967296;
    };

    for (const patch of GRASS_PATCHES) {
      const bladeCount = Math.round(patch.radius * 18);
      for (let i = 0; i < bladeCount; i++) {
        const angle = rnd() * Math.PI * 2;
        const r = Math.sqrt(rnd()) * (patch.radius - 0.35);
        const bx = patch.x + Math.cos(angle) * r;
        const bz = patch.z + Math.sin(angle) * r;

        let baseHex = '#22c55e';
        if (patch.biome === 'forest') baseHex = rnd() > 0.4 ? '#15803d' : '#16a34a';
        else if (patch.biome === 'lake') baseHex = rnd() > 0.4 ? '#10b981' : '#059669';
        else if (patch.biome === 'desert') baseHex = rnd() > 0.4 ? '#84cc16' : '#ca8a04';
        else baseHex = rnd() > 0.35 ? '#16a34a' : '#4ade80';

        const c = new THREE.Color(baseHex);
        c.offsetHSL(0, 0, (rnd() - 0.5) * 0.08);

        blades.push({
          x: bx,
          z: bz,
          height: 1.55 + rnd() * 0.75,
          scaleXZ: 0.28 + rnd() * 0.2,
          rotY: rnd() * Math.PI,
          phase: rnd() * Math.PI * 2,
          color: c,
        });
      }
    }
    return blades;
  }, []);

  useEffect(() => {
    const mesh = grassMeshRef.current;
    if (!mesh) return;
    grassBlades.forEach((b, idx) => {
      tempObj.position.set(b.x, b.height * 0.45, b.z);
      tempObj.rotation.set(0, b.rotY, 0);
      tempObj.scale.set(b.scaleXZ, b.height, b.scaleXZ);
      tempObj.updateMatrix();
      mesh.setMatrixAt(idx, tempObj.matrix);
      mesh.setColorAt(idx, b.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [grassBlades, tempObj]);

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();

    if (cloudsGroupRef.current) {
      cloudsGroupRef.current.children.forEach((c, idx) => {
        c.position.y += Math.sin(t * 0.4 + idx) * 0.004;
      });
    }

    grassUpdateAccumRef.current += delta;
    if (grassUpdateAccumRef.current < 0.05) return;
    grassUpdateAccumRef.current = 0;

    const mesh = grassMeshRef.current;
    if (!mesh) return;
    const activePlayers = Array.from(networkManager.players.values());

    for (let i = 0; i < grassBlades.length; i++) {
      const b = grassBlades[i];
      let swayX = Math.sin(t * 2.1 + b.phase) * 0.14;
      let swayZ = Math.cos(t * 1.7 + b.phase) * 0.11;
      let scaleY = b.height;

      for (let p = 0; p < activePlayers.length; p++) {
        const pl = activePlayers[p];
        if (pl.isDead) continue;
        const dx = b.x - pl.x;
        const dz = b.z - pl.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < 5.5) {
          const d = Math.sqrt(dSq) + 0.05;
          const push = (1 - d / 2.4) * 0.55;
          swayX += (dz / d) * push;
          swayZ -= (dx / d) * push;
          scaleY = b.height * 0.85;
        }
      }

      tempObj.position.set(b.x, scaleY * 0.44, b.z);
      tempObj.rotation.set(swayX, b.rotY, swayZ);
      tempObj.scale.set(b.scaleXZ, scaleY, b.scaleXZ);
      tempObj.updateMatrix();
      mesh.setMatrixAt(i, tempObj.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      {/* 0. LEMBAH LUAR HORIZON & AWAN */}
      <mesh position={[0, -1.2, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[900, 900]} />
        <meshStandardMaterial color="#22c55e" roughness={0.95} />
      </mesh>

      {horizonMountains.map((m, idx) => (
        <mesh key={`mtn_${idx}`} position={[m.x, m.height / 2 - 2, m.z]}>
          <coneGeometry args={[m.radius, m.height, 6]} />
          <meshStandardMaterial color={m.color} roughness={0.9} flatShading />
        </mesh>
      ))}

      <group ref={cloudsGroupRef}>
        {clouds.map((c, idx) => (
          <group key={`cloud_${idx}`} position={[c.x, c.y, c.z]} scale={c.s}>
            <RoundedBox args={[14, 4, 8]} radius={0.8} smoothness={2}>
              <meshStandardMaterial color="#ffffff" roughness={0.9} />
            </RoundedBox>
            <RoundedBox args={[8, 4, 6]} radius={0.8} smoothness={2} position={[3, 2.2, 0]}>
              <meshStandardMaterial color="#f8fafc" roughness={0.9} />
            </RoundedBox>
            <RoundedBox args={[7, 3.5, 5]} radius={0.8} smoothness={2} position={[-4, 1.5, 1]}>
              <meshStandardMaterial color="#f8fafc" roughness={0.9} />
            </RoundedBox>
          </group>
        ))}
      </group>

      {/* 1. LANTAI UTAMA ARENA */}
      <mesh position={[0, -0.5, 0]} receiveShadow>
        <boxGeometry args={[ARENA_SIZE, 1, ARENA_SIZE]} />
        <meshStandardMaterial map={grassTex} roughness={0.88} />
      </mesh>

      {/* 2. BIOMA ZONA */}
      <group position={[0, 0, -55]}>
        <mesh position={[0, 0.02, 0]} receiveShadow>
          <cylinderGeometry args={[28.2, 28.8, 0.14, 32]} />
          <meshStandardMaterial map={rockTex} color="#cbd5e1" roughness={0.85} />
        </mesh>
        <mesh position={[0, 0.09, 0]} receiveShadow>
          <cylinderGeometry args={[26.2, 26.2, 0.12, 32]} />
          <meshPhysicalMaterial
            color="#38bdf8"
            roughness={0.08}
            metalness={0.15}
            transmission={0.25}
            transparent
            opacity={0.88}
          />
        </mesh>
        <mesh position={[0, 0.28, 22]} castShadow receiveShadow>
          <boxGeometry args={[5.5, 0.3, 12]} />
          <meshStandardMaterial map={woodTex} roughness={0.8} />
        </mesh>
        <mesh position={[0, 1.2, 0]} castShadow>
          <octahedronGeometry args={[1.4, 0]} />
          <meshPhysicalMaterial
            color="#7dd3fc"
            emissive="#0284c7"
            emissiveIntensity={0.45}
            roughness={0.1}
            metalness={0.2}
          />
        </mesh>
        {[
          [-9, 6],
          [11, -5],
          [-6, -12],
          [8, 12],
        ].map(([lx, lz], i) => (
          <mesh key={`lily_${i}`} position={[lx, 0.18, lz]}>
            <cylinderGeometry args={[1.2, 1.2, 0.06, 10]} />
            <meshStandardMaterial color="#16a34a" roughness={0.7} />
          </mesh>
        ))}
      </group>

      <mesh position={[-60, 0.02, 60]} receiveShadow>
        <boxGeometry args={[76, 0.1, 76]} />
        <meshStandardMaterial map={sandTex} roughness={0.92} />
      </mesh>
      <mesh position={[60, 0.02, -60]} receiveShadow>
        <boxGeometry args={[76, 0.1, 76]} />
        <meshStandardMaterial map={snowTex} roughness={0.65} />
      </mesh>
      <mesh position={[60, 0.02, 60]} receiveShadow>
        <boxGeometry args={[76, 0.1, 76]} />
        <meshStandardMaterial map={rockTex} color="#94a3b8" roughness={0.85} />
      </mesh>
      <mesh position={[-60, 0.02, -60]} receiveShadow>
        <boxGeometry args={[76, 0.1, 76]} />
        <meshStandardMaterial map={forestTex} roughness={0.85} />
      </mesh>

      {/* Plaza Alun-Alun Tengah */}
      <group>
        <mesh position={[0, 0.05, 0]} receiveShadow>
          <cylinderGeometry args={[14.5, 15.2, 0.12, 24]} />
          <meshStandardMaterial map={cobbleTex} roughness={0.75} />
        </mesh>
        <mesh position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 4]} receiveShadow>
          <ringGeometry args={[3.4, 4.6, 8]} />
          <meshStandardMaterial color="#f59e0b" roughness={0.4} metalness={0.3} />
        </mesh>
      </group>

      {/* 2B. JALAN BERKELOK-KELOK + TEPIAN BATU + LENTERA PETUALANGAN */}
      {roadGeometries.items.map(({ road, mainGeo, curbGeo }) => {
        const roadColor =
          road.style === 'cobble'
            ? '#e2e8f0'
            : road.style === 'sand_trail'
            ? '#f59e0b'
            : road.style === 'snow_trail'
            ? '#bae6fd'
            : '#d97706';
        const curbColor =
          road.style === 'sand_trail'
            ? '#b45309'
            : road.style === 'snow_trail'
            ? '#64748b'
            : '#78716c';
        return (
          <group key={road.id}>
            <mesh geometry={curbGeo} position={[0, 0.065, 0]} receiveShadow>
              <meshStandardMaterial color={curbColor} roughness={0.9} side={THREE.DoubleSide} />
            </mesh>
            <mesh geometry={mainGeo} position={[0, 0.08, 0]} receiveShadow>
              <meshStandardMaterial
                map={roadCobbleTex}
                color={roadColor}
                roughness={0.78}
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>
        );
      })}

      {/* Lentera Kayu Hangat di Tikungan Jalan */}
      {roadGeometries.lanternPositions.map((lp, idx) => (
        <group key={`lantern_${idx}`} position={[lp.x, 0, lp.z]}>
          <mesh position={[0, 1.5, 0]} castShadow>
            <cylinderGeometry args={[0.14, 0.18, 3.0, 6]} />
            <meshStandardMaterial map={woodTex} roughness={0.85} />
          </mesh>
          <mesh position={[0, 3.1, 0]}>
            <boxGeometry args={[0.6, 0.65, 0.6]} />
            <meshStandardMaterial color="#fde047" emissive="#f59e0b" emissiveIntensity={0.85} />
          </mesh>
          <mesh position={[0, 3.55, 0]}>
            <coneGeometry args={[0.55, 0.4, 4]} />
            <meshStandardMaterial color="#475569" roughness={0.6} />
          </mesh>
        </group>
      ))}

      {/* 3. DINDING TEBING NGARAI PENGELILING SIRKUIT */}
      {[
        { pos: [0, 4.5, -ARENA_SIZE / 2] as [number, number, number], size: [ARENA_SIZE, 9.0, 4.8] as [number, number, number], cap: '#15803d' },
        { pos: [0, 4.5, ARENA_SIZE / 2] as [number, number, number], size: [ARENA_SIZE, 9.0, 4.8] as [number, number, number], cap: '#ca8a04' },
        { pos: [-ARENA_SIZE / 2, 4.5, 0] as [number, number, number], size: [4.8, 9.0, ARENA_SIZE] as [number, number, number], cap: '#475569' },
        { pos: [ARENA_SIZE / 2, 4.5, 0] as [number, number, number], size: [4.8, 9.0, ARENA_SIZE] as [number, number, number], cap: '#e2e8f0' },
      ].map((w, i) => (
        <group key={`outer_wall_${i}`} position={w.pos}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={w.size} />
            <meshStandardMaterial map={wallTex} color="#94a3b8" roughness={0.88} />
          </mesh>
          <mesh position={[0, w.size[1] / 2 + 0.55, 0]}>
            <boxGeometry args={[w.size[0] + 0.6, 1.1, w.size[2] + 0.8]} />
            <meshStandardMaterial color={w.cap} roughness={0.78} />
          </mesh>
        </group>
      ))}

      {/* 4. SEMAK RUMPUT TINGGI TEMPAT BERSEMBUNYI */}
      {GRASS_PATCHES.map((patch) => (
        <group key={patch.id} position={[patch.x, 0.06, patch.z]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <circleGeometry args={[patch.radius, 20]} />
            <meshStandardMaterial
              color={
                patch.biome === 'forest'
                  ? '#14532d'
                  : patch.biome === 'desert'
                  ? '#65a30d'
                  : '#166534'
              }
              roughness={0.95}
            />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
            <ringGeometry args={[patch.radius - 0.25, patch.radius, 24]} />
            <meshStandardMaterial color="#86efac" transparent opacity={0.45} />
          </mesh>
        </group>
      ))}

      <instancedMesh
        ref={grassMeshRef}
        args={[undefined, undefined, grassBlades.length]}
        castShadow
        receiveShadow
        frustumCulled={false}
      >
        <coneGeometry args={[0.8, 1.0, 4]} />
        <meshStandardMaterial roughness={0.78} flatShading />
      </instancedMesh>

      {/* 5. BANGUNAN, MENARA, PAGAR TAMAN & RINTANGAN */}
      {ARENA_OBSTACLES.map((obs) => {
        if (obs.type === 'house' && obs.biome === 'desert') {
          return (
            <group key={obs.id} position={[obs.x, 0, obs.z]}>
              <mesh position={[0, 1.5, 0]} castShadow receiveShadow>
                <boxGeometry args={[obs.width, 3, obs.depth]} />
                <meshStandardMaterial map={sandTex} color="#eab308" roughness={0.85} />
              </mesh>
              <mesh position={[0, 4.2, 0]} castShadow receiveShadow>
                <boxGeometry args={[obs.width * 0.72, 2.5, obs.depth * 0.72]} />
                <meshStandardMaterial map={sandTex} color="#facc15" roughness={0.8} />
              </mesh>
              <mesh position={[0, 6.6, 0]} castShadow receiveShadow>
                <boxGeometry args={[obs.width * 0.44, 2.4, obs.depth * 0.44]} />
                <meshStandardMaterial color="#fde047" roughness={0.7} />
              </mesh>
              <mesh position={[0, 8.8, 0]} castShadow>
                <coneGeometry args={[2.2, 2.6, 4]} />
                <meshStandardMaterial color="#f59e0b" metalness={0.6} roughness={0.25} />
              </mesh>
            </group>
          );
        }

        if (obs.type === 'house' && obs.biome === 'snow') {
          return (
            <group key={obs.id} position={[obs.x, 0, obs.z]}>
              <mesh position={[0, 1.4, 0]} castShadow receiveShadow>
                <cylinderGeometry args={[obs.width * 0.48, obs.width * 0.52, 2.8, 12]} />
                <meshStandardMaterial map={snowTex} color="#e0f2fe" roughness={0.6} />
              </mesh>
              <mesh position={[0, 2.8, 0]} castShadow>
                <sphereGeometry args={[obs.width * 0.48, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
                <meshStandardMaterial map={snowTex} color="#f8fafc" roughness={0.5} />
              </mesh>
              <mesh position={[0, 1.4, obs.depth * 0.45]} castShadow>
                <boxGeometry args={[3.2, 2.6, 2.8]} />
                <meshStandardMaterial color="#bae6fd" roughness={0.5} />
              </mesh>
              <mesh position={[0, 1.1, obs.depth * 0.59]}>
                <boxGeometry args={[1.8, 2.0, 0.2]} />
                <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={0.6} />
              </mesh>
            </group>
          );
        }

        if (obs.type === 'house') {
          const roofTex = obs.biome === 'forest' ? greenRoofTex : redRoofTex;
          const wallColor = obs.biome === 'forest' ? '#fef3c7' : '#f1f5f9';
          return (
            <group key={obs.id} position={[obs.x, 0, obs.z]}>
              <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
                <boxGeometry args={[obs.width + 0.5, 0.9, obs.depth + 0.5]} />
                <meshStandardMaterial map={rockTex} color="#64748b" roughness={0.85} />
              </mesh>
              <RoundedBox
                args={[obs.width, obs.height - 0.8, obs.depth]}
                radius={0.2}
                smoothness={2}
                position={[0, obs.height / 2 + 0.3, 0]}
                castShadow
                receiveShadow
              >
                <meshStandardMaterial color={wallColor} roughness={0.75} />
              </RoundedBox>
              {[
                [-obs.width / 2, -obs.depth / 2],
                [obs.width / 2, -obs.depth / 2],
                [-obs.width / 2, obs.depth / 2],
                [obs.width / 2, obs.depth / 2],
              ].map(([cx, cz], i) => (
                <mesh key={`beam_${i}`} position={[cx, obs.height / 2, cz]} castShadow>
                  <boxGeometry args={[0.55, obs.height, 0.55]} />
                  <meshStandardMaterial map={woodTex} roughness={0.85} />
                </mesh>
              ))}
              <mesh position={[0, obs.height + 0.8, 0]} castShadow>
                <boxGeometry args={[obs.width + 1.4, 1.3, obs.depth + 1.4]} />
                <meshStandardMaterial map={roofTex} roughness={0.65} />
              </mesh>
              <mesh position={[0, obs.height + 2.0, 0]} castShadow>
                <boxGeometry args={[obs.width * 0.72, 1.2, obs.depth * 0.72]} />
                <meshStandardMaterial map={roofTex} roughness={0.65} />
              </mesh>
              <mesh position={[obs.width * 0.25, obs.height + 2.6, -obs.depth * 0.2]} castShadow>
                <boxGeometry args={[1.1, 2.2, 1.1]} />
                <meshStandardMaterial map={rockTex} color="#78716c" roughness={0.9} />
              </mesh>
              <mesh position={[0, 1.9, obs.depth / 2 + 0.08]} castShadow>
                <boxGeometry args={[2.2, 3.4, 0.2]} />
                <meshStandardMaterial map={woodTex} roughness={0.85} />
              </mesh>
              <mesh position={[0.6, 1.8, obs.depth / 2 + 0.22]}>
                <sphereGeometry args={[0.14, 8, 8]} />
                <meshStandardMaterial color="#fbbf24" metalness={0.8} roughness={0.2} />
              </mesh>
              {[-obs.width / 3.2, obs.width / 3.2].map((wx, wi) => (
                <group key={`win_${wi}`} position={[wx, 3.2, obs.depth / 2 + 0.08]}>
                  <mesh>
                    <boxGeometry args={[1.6, 1.6, 0.16]} />
                    <meshStandardMaterial color="#78350f" roughness={0.8} />
                  </mesh>
                  <mesh position={[0, 0, 0.04]}>
                    <boxGeometry args={[1.25, 1.25, 0.16]} />
                    <meshStandardMaterial
                      color="#fef08a"
                      emissive="#fbbf24"
                      emissiveIntensity={0.45}
                      roughness={0.2}
                    />
                  </mesh>
                </group>
              ))}
            </group>
          );
        }

        if (obs.type === 'cliff') {
          const rockColor =
            obs.biome === 'desert'
              ? '#c2410c'
              : obs.biome === 'snow'
              ? '#64748b'
              : obs.biome === 'forest'
              ? '#57534e'
              : '#475569';
          const midStrata =
            obs.biome === 'desert'
              ? '#ea580c'
              : obs.biome === 'snow'
              ? '#94a3b8'
              : '#78716c';
          const topCapColor =
            obs.biome === 'desert'
              ? '#f59e0b'
              : obs.biome === 'snow'
              ? '#f1f5f9'
              : obs.biome === 'forest'
              ? '#16a34a'
              : '#94a3b8';
          return (
            <group key={obs.id} position={[obs.x, 0, obs.z]}>
              {/* Dasar Tebing Batu Utama */}
              <RoundedBox
                args={[obs.width, obs.height * 0.56, obs.depth]}
                radius={0.45}
                smoothness={2}
                position={[0, obs.height * 0.28, 0]}
                castShadow
                receiveShadow
              >
                <meshStandardMaterial map={rockTex} color={rockColor} roughness={0.92} />
              </RoundedBox>
              {/* Lapisan Tengah Tebing Berundak */}
              <RoundedBox
                args={[obs.width * 0.82, obs.height * 0.34, obs.depth * 0.82]}
                radius={0.4}
                smoothness={2}
                position={[0.25, obs.height * 0.68, -0.25]}
                castShadow
                receiveShadow
              >
                <meshStandardMaterial map={rockTex} color={midStrata} roughness={0.88} />
              </RoundedBox>
              {/* Puncak Tebing (Rumput / Salju / Batu Pasir) */}
              <RoundedBox
                args={[obs.width * 0.86, obs.height * 0.14, obs.depth * 0.86]}
                radius={0.3}
                smoothness={2}
                position={[0.25, obs.height * 0.9, -0.25]}
                castShadow
              >
                <meshStandardMaterial color={topCapColor} roughness={0.82} />
              </RoundedBox>
              {/* Tonjolan Batu Samping Tebing */}
              <RoundedBox
                args={[obs.width * 0.38, obs.height * 0.42, obs.depth * 0.45]}
                radius={0.35}
                smoothness={2}
                position={[-obs.width * 0.24, obs.height * 0.21, obs.depth * 0.25]}
                castShadow
              >
                <meshStandardMaterial map={rockTex} color={rockColor} roughness={0.92} />
              </RoundedBox>
            </group>
          );
        }

        if (obs.type === 'fence') {
          return (
            <group key={obs.id} position={[obs.x, 0, obs.z]}>
              <RoundedBox
                args={[obs.width, obs.height * 0.55, obs.depth]}
                radius={0.15}
                smoothness={2}
                position={[0, obs.height * 0.28, 0]}
                castShadow
                receiveShadow
              >
                <meshStandardMaterial map={rockTex} color="#78716c" roughness={0.85} />
              </RoundedBox>
              <RoundedBox
                args={[obs.width - 0.6, obs.height * 0.45, obs.depth - 0.3]}
                radius={0.2}
                smoothness={2}
                position={[0, obs.height * 0.72, 0]}
                castShadow
              >
                <meshStandardMaterial color="#16a34a" roughness={0.8} />
              </RoundedBox>
            </group>
          );
        }

        if (obs.type === 'rock') {
          return (
            <group key={obs.id} position={[obs.x, 0, obs.z]}>
              <RoundedBox
                args={[obs.width, obs.height, obs.depth]}
                radius={0.45}
                smoothness={2}
                position={[0, obs.height / 2, 0]}
                castShadow
                receiveShadow
              >
                <meshStandardMaterial map={rockTex} color="#64748b" roughness={0.9} />
              </RoundedBox>
              <RoundedBox
                args={[obs.width * 0.68, 2.4, obs.depth * 0.68]}
                radius={0.4}
                smoothness={2}
                position={[0.8, obs.height + 0.9, -0.6]}
                castShadow
              >
                <meshStandardMaterial map={rockTex} color="#475569" roughness={0.9} />
              </RoundedBox>
            </group>
          );
        }

        if (obs.type === 'tower') {
          const isSnow = obs.biome === 'snow';
          const isDesert = obs.biome === 'desert';
          return (
            <group key={obs.id} position={[obs.x, 0, obs.z]}>
              <mesh position={[0, obs.height / 2, 0]} castShadow receiveShadow>
                <boxGeometry args={[obs.width, obs.height, obs.depth]} />
                <meshStandardMaterial
                  map={isSnow ? snowTex : isDesert ? sandTex : rockTex}
                  color={isSnow ? '#7dd3fc' : isDesert ? '#f59e0b' : '#94a3b8'}
                  roughness={isSnow ? 0.2 : 0.8}
                  metalness={isSnow ? 0.25 : 0.05}
                />
              </mesh>
              <mesh position={[0, obs.height + 0.6, 0]} castShadow>
                <boxGeometry args={[obs.width + 0.9, 1.2, obs.depth + 0.9]} />
                <meshStandardMaterial color={isSnow ? '#bae6fd' : isDesert ? '#fbbf24' : '#475569'} roughness={0.5} />
              </mesh>
              {isSnow && (
                <mesh position={[0, obs.height + 2.2, 0]} castShadow>
                  <octahedronGeometry args={[1.4, 0]} />
                  <meshStandardMaterial color="#38bdf8" emissive="#0284c7" emissiveIntensity={0.4} roughness={0.15} />
                </mesh>
              )}
              {!isSnow && !isDesert && (
                <group position={[0, obs.height + 1.2, 0]}>
                  <mesh position={[0, 1.4, 0]}>
                    <cylinderGeometry args={[0.1, 0.1, 2.8, 8]} />
                    <meshStandardMaterial color="#78350f" />
                  </mesh>
                  <mesh position={[0.85, 2.2, 0]}>
                    <boxGeometry args={[1.6, 0.95, 0.1]} />
                    <meshStandardMaterial color="#ef4444" roughness={0.6} />
                  </mesh>
                </group>
              )}
            </group>
          );
        }

        if (obs.type === 'tree') {
          return (
            <group key={obs.id} position={[obs.x, 0, obs.z]}>
              <mesh position={[0, obs.height / 2, 0]} castShadow receiveShadow>
                <cylinderGeometry args={[obs.width * 0.42, obs.width * 0.52, obs.height, 8]} />
                <meshStandardMaterial map={woodTex} roughness={0.9} />
              </mesh>
              <mesh position={[0, obs.height + 0.25, 0]} receiveShadow>
                <cylinderGeometry args={[obs.width * 0.44, obs.width * 0.44, 0.5, 8]} />
                <meshStandardMaterial color="#22c55e" roughness={0.85} />
              </mesh>
            </group>
          );
        }

        return (
          <group key={obs.id} position={[obs.x, 0, obs.z]}>
            <mesh position={[0, obs.height / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[obs.width, obs.height, obs.depth]} />
              <meshStandardMaterial map={wallTex} color="#cbd5e1" roughness={0.8} />
            </mesh>
            <mesh position={[0, obs.height + 0.25, 0]}>
              <boxGeometry args={[obs.width + 0.4, 0.5, obs.depth + 0.4]} />
              <meshStandardMaterial color="#64748b" roughness={0.75} />
            </mesh>
          </group>
        );
      })}

      {/* 6. POHON-POHON ADVENTURE */}
      {trees.map((t, idx) => (
        <group key={`tree_${idx}`} position={[t.x, 0, t.z]} scale={t.scale}>
          <mesh position={[0, 1.6, 0]} castShadow>
            <cylinderGeometry args={[0.42, 0.62, 3.2, 8]} />
            <meshStandardMaterial map={woodTex} roughness={0.9} />
          </mesh>
          {t.type === 'oak' ? (
            <group>
              <RoundedBox args={[3.4, 2.4, 3.4]} radius={0.5} smoothness={2} position={[0, 4.0, 0]} castShadow>
                <meshStandardMaterial color="#22c55e" roughness={0.78} />
              </RoundedBox>
              <RoundedBox args={[2.3, 1.8, 2.3]} radius={0.4} smoothness={2} position={[0.4, 5.4, -0.3]} castShadow>
                <meshStandardMaterial color="#4ade80" roughness={0.78} />
              </RoundedBox>
            </group>
          ) : (
            <group>
              <mesh position={[0, 3.8, 0]} castShadow>
                <coneGeometry args={[2.2, 2.6, 7]} />
                <meshStandardMaterial
                  color={t.type === 'snow' ? '#e2e8f0' : '#15803d'}
                  roughness={0.8}
                  flatShading
                />
              </mesh>
              <mesh position={[0, 5.2, 0]} castShadow>
                <coneGeometry args={[1.65, 2.3, 7]} />
                <meshStandardMaterial
                  color={t.type === 'snow' ? '#f8fafc' : '#16a34a'}
                  roughness={0.8}
                  flatShading
                />
              </mesh>
              <mesh position={[0, 6.4, 0]} castShadow>
                <coneGeometry args={[1.05, 1.8, 7]} />
                <meshStandardMaterial
                  color={t.type === 'snow' ? '#ffffff' : '#22c55e'}
                  roughness={0.8}
                  flatShading
                />
              </mesh>
            </group>
          )}
        </group>
      ))}

      {/* 7. GENANGAN API & LUMPUR HISAP */}
      {firePuddles.map((puddle) => {
        if (puddle.puddleType === 'mud') {
          return (
            <group key={puddle.id} position={[puddle.x, 0.08, puddle.z]}>
              {/* Rawa Lumpur Hisap Cokelat Berlapis */}
              <mesh rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[puddle.radius, 24]} />
                <meshStandardMaterial color="#713f12" roughness={0.65} transparent opacity={0.88} />
              </mesh>
              <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[puddle.radius * 0.66, 20]} />
                <meshStandardMaterial color="#451a03" roughness={0.5} />
              </mesh>
              <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[puddle.radius * 0.78, puddle.radius * 0.92, 24]} />
                <meshBasicMaterial color="#a16207" transparent opacity={0.75} side={THREE.DoubleSide} />
              </mesh>
              {/* Gelembung Lumpur Hisap */}
              <mesh position={[0.6, 0.18, 0.4]}>
                <sphereGeometry args={[0.26, 8, 8]} />
                <meshStandardMaterial color="#854d0e" roughness={0.35} />
              </mesh>
              <mesh position={[-0.75, 0.14, -0.5]}>
                <sphereGeometry args={[0.22, 8, 8]} />
                <meshStandardMaterial color="#92400e" roughness={0.35} />
              </mesh>
              <mesh position={[0.1, 0.22, -0.8]}>
                <sphereGeometry args={[0.18, 8, 8]} />
                <meshStandardMaterial color="#a16207" roughness={0.3} />
              </mesh>
            </group>
          );
        }

        return (
          <group key={puddle.id} position={[puddle.x, 0.1, puddle.z]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[puddle.radius, 20]} />
              <meshBasicMaterial color="#ef4444" transparent opacity={0.68} />
            </mesh>
            <mesh position={[0, 0.4, 0]} rotation={[0.2, 0.4, 0]}>
              <octahedronGeometry args={[0.5, 0]} />
              <meshStandardMaterial color="#f97316" emissive="#eab308" emissiveIntensity={1} />
            </mesh>
            <mesh position={[0.7, 0.3, -0.5]}>
              <boxGeometry args={[0.3, 0.55, 0.3]} />
              <meshStandardMaterial color="#facc15" emissive="#f97316" emissiveIntensity={0.9} />
            </mesh>
          </group>
        );
      })}

      {/* 8. EFEK LEDAKAN / PANTULAN */}
      {explosions.map((fx) => {
        const age = Math.min(1, (Date.now() - fx.createdAt) / 550);
        const currentR = 0.6 + fx.radius * age;
        const opacity = Math.max(0.05, 0.85 * (1 - age));
        return (
          <group key={fx.id} position={[fx.x, 0.5, fx.z]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[currentR * 0.72, currentR, 24]} />
              <meshBasicMaterial color={fx.color} transparent opacity={opacity} side={THREE.DoubleSide} />
            </mesh>
            <mesh scale={currentR * 0.5}>
              <icosahedronGeometry args={[1, 0]} />
              <meshBasicMaterial color="#fde047" transparent opacity={opacity * 0.7} wireframe />
            </mesh>
          </group>
        );
      })}
    </group>
  );
};
