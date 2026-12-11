import React, { useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import { ProjectileNetState, WeaponType } from '../../shared/types.ts';
import { networkManager } from '../../services/network.ts';

interface WeaponMesh3DProps {
  weaponType: WeaponType | string;
  scale?: number;
}

export const WeaponMesh3D: React.FC<WeaponMesh3DProps> = ({ weaponType, scale = 1 }) => {
  if (weaponType === 'bom') {
    return (
      <group scale={scale}>
        {/* Badan Bom Logam Gelap + Sabuk Kuning Bahaya */}
        <RoundedBox args={[0.68, 0.68, 0.68]} radius={0.14} smoothness={3} castShadow>
          <meshStandardMaterial color="#1e293b" roughness={0.28} metalness={0.65} />
        </RoundedBox>
        <mesh>
          <boxGeometry args={[0.72, 0.16, 0.72]} />
          <meshStandardMaterial color="#f59e0b" roughness={0.35} metalness={0.4} />
        </mesh>
        {/* Tutup & Sumbu Menyala */}
        <mesh position={[0, 0.38, 0]}>
          <cylinderGeometry args={[0.14, 0.18, 0.12, 10]} />
          <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.54, 0]}>
          <cylinderGeometry args={[0.05, 0.05, 0.25, 8]} />
          <meshStandardMaterial color="#d97706" roughness={0.7} />
        </mesh>
        <mesh position={[0, 0.7, 0]}>
          <octahedronGeometry args={[0.14, 0]} />
          <meshStandardMaterial color="#fde047" emissive="#f97316" emissiveIntensity={1.2} />
        </mesh>
      </group>
    );
  }

  if (weaponType === 'es') {
    return (
      <group scale={scale}>
        {/* Inti Kristal Es Faceted + Serpihan Satelit */}
        <mesh castShadow>
          <octahedronGeometry args={[0.52, 0]} />
          <meshPhysicalMaterial
            color="#bae6fd"
            roughness={0.08}
            metalness={0.15}
            transmission={0.35}
            emissive="#0284c7"
            emissiveIntensity={0.45}
          />
        </mesh>
        <mesh rotation={[0, Math.PI / 4, Math.PI / 4]} scale={[0.65, 1.15, 0.65]}>
          <octahedronGeometry args={[0.42, 0]} />
          <meshStandardMaterial color="#38bdf8" emissive="#0ea5e9" emissiveIntensity={0.35} roughness={0.15} />
        </mesh>
      </group>
    );
  }

  if (weaponType === 'api') {
    return (
      <group scale={scale}>
        {/* Inti Magma + Lidah Api Mengelilingi */}
        <mesh>
          <icosahedronGeometry args={[0.42, 0]} />
          <meshStandardMaterial color="#ef4444" emissive="#f97316" emissiveIntensity={1.1} roughness={0.3} />
        </mesh>
        <mesh rotation={[0.4, 0.6, 0.2]}>
          <octahedronGeometry args={[0.56, 0]} />
          <meshBasicMaterial color="#facc15" transparent opacity={0.55} />
        </mesh>
      </group>
    );
  }

  if (weaponType === 'batu') {
    return (
      <group scale={scale}>
        {/* Batu Granit Berlapis dengan Pita Pantul Biru */}
        <mesh castShadow>
          <dodecahedronGeometry args={[0.48, 0]} />
          <meshStandardMaterial color="#78716c" roughness={0.75} metalness={0.1} flatShading />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.46, 0.05, 8, 16]} />
          <meshStandardMaterial color="#38bdf8" emissive="#0284c7" emissiveIntensity={0.6} />
        </mesh>
      </group>
    );
  }

  if (weaponType === 'lumpur') {
    return (
      <group scale={scale}>
        {/* Bola Lumpur Hisap Besar dengan Gelembung Mengkilap */}
        <mesh castShadow>
          <dodecahedronGeometry args={[0.48, 1]} />
          <meshStandardMaterial color="#713f12" roughness={0.55} metalness={0.05} />
        </mesh>
        <mesh position={[0.26, 0.24, 0.18]}>
          <sphereGeometry args={[0.18, 8, 8]} />
          <meshStandardMaterial color="#a16207" roughness={0.28} />
        </mesh>
        <mesh position={[-0.24, -0.18, 0.22]}>
          <sphereGeometry args={[0.15, 8, 8]} />
          <meshStandardMaterial color="#854d0e" roughness={0.28} />
        </mesh>
        <mesh position={[0.05, 0.34, -0.22]}>
          <sphereGeometry args={[0.13, 8, 8]} />
          <meshStandardMaterial color="#92400e" roughness={0.3} />
        </mesh>
      </group>
    );
  }

  // Petir
  return (
    <group scale={scale}>
      <mesh rotation={[0, 0, Math.PI / 6]}>
        <coneGeometry args={[0.26, 1.0, 5]} />
        <meshStandardMaterial color="#fde047" emissive="#eab308" emissiveIntensity={1.25} />
      </mesh>
      <mesh position={[0.1, -0.15, 0]} rotation={[0, 0, -Math.PI * 0.8]}>
        <coneGeometry args={[0.24, 0.9, 5]} />
        <meshStandardMaterial color="#facc15" emissive="#f59e0b" emissiveIntensity={1.15} />
      </mesh>
    </group>
  );
};

const ProjectileMeshItem: React.FC<{ proj: ProjectileNetState }> = ({ proj }) => {
  const rootRef = useRef<THREE.Group>(null);
  const spinRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);
  const lastServerPos = useRef({ x: proj.x, y: proj.y, z: proj.z });

  useFrame((_, delta) => {
    const root = rootRef.current;
    const spin = spinRef.current;
    if (!root || !spin) return;

    const live = networkManager.projectiles.get(proj.id) || proj;

    // Sinkronisasi halus dengan server + ekstrapolasi kecepatan 60fps
    const dxServer = live.x - lastServerPos.current.x;
    const dyServer = live.y - lastServerPos.current.y;
    const dzServer = live.z - lastServerPos.current.z;
    if (Math.abs(dxServer) + Math.abs(dyServer) + Math.abs(dzServer) > 0.001) {
      lastServerPos.current.x = live.x;
      lastServerPos.current.y = live.y;
      lastServerPos.current.z = live.z;
      root.position.x = THREE.MathUtils.lerp(root.position.x, live.x, 0.65);
      root.position.y = THREE.MathUtils.lerp(root.position.y, live.y, 0.65);
      root.position.z = THREE.MathUtils.lerp(root.position.z, live.z, 0.65);
    } else {
      const clampedDt = Math.min(0.05, delta);
      root.position.x += live.vx * clampedDt;
      root.position.y = Math.max(0.45, root.position.y + live.vy * clampedDt);
      root.position.z += live.vz * clampedDt;
    }

    // Bayangan penanda posisi jatuh/gelinding tepat di tanah agar mudah dilihat & dihindari
    if (shadowRef.current) {
      shadowRef.current.position.y = -root.position.y + 0.08;
    }

    const speed = Math.hypot(live.vx, live.vz);
    if (live.weaponType === 'petir') {
      spin.rotation.set(Math.PI / 2, 0, -Math.atan2(live.vx, live.vz));
    } else {
      // Animasi menggelinding ke arah gerak (lebih lambat & berat karena ukuran besar)
      const rollAngle = delta * Math.max(4.5, speed * 0.65);
      const travelAngle = Math.atan2(live.vx, live.vz);
      spin.rotation.y = travelAngle;
      spin.rotation.x += rollAngle;
    }
  });

  const shadowColor =
    proj.weaponType === 'lumpur'
      ? '#451a03'
      : proj.weaponType === 'api'
      ? '#dc2626'
      : proj.weaponType === 'es'
      ? '#0284c7'
      : proj.weaponType === 'bom'
      ? '#ea580c'
      : '#0f172a';

  return (
    <group ref={rootRef} position={[proj.x, proj.y, proj.z]}>
      <group ref={spinRef}>
        <WeaponMesh3D weaponType={proj.weaponType} scale={1.85} />
      </group>
      <mesh ref={shadowRef} position={[0, -proj.y + 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.45, 0.95, 20]} />
        <meshBasicMaterial color={shadowColor} transparent opacity={0.45} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
};

interface ProjectilesRendererProps {
  projectiles: ProjectileNetState[];
}

export const ProjectilesRenderer: React.FC<ProjectilesRendererProps> = ({ projectiles }) => {
  return (
    <group>
      {projectiles.map((proj) => (
        <ProjectileMeshItem key={proj.id} proj={proj} />
      ))}
    </group>
  );
};
