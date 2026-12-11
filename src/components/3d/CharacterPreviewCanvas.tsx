import React, { useRef, useEffect } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { VoxelCharacter } from './VoxelCharacter.tsx';
import { PlayerNetState } from '../../shared/types.ts';

interface CharacterPreviewCanvasProps {
  characterId: string;
  colorVariant: number;
}

const PreviewEnvironment: React.FC = () => {
  const { gl, scene } = useThree();
  useEffect(() => {
    let pmrem: THREE.PMREMGenerator | null = null;
    let roomEnv: RoomEnvironment | null = null;
    let target: THREE.WebGLRenderTarget | null = null;
    try {
      pmrem = new THREE.PMREMGenerator(gl);
      roomEnv = new RoomEnvironment();
      target = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = target.texture;
      scene.environmentIntensity = 0.6;
    } catch {
      // Abaikan jika PMREM tidak didukung GPU mobile lama
    }
    return () => {
      scene.environment = null;
      try {
        target?.dispose();
        roomEnv?.dispose();
        pmrem?.dispose();
      } catch {
        // ignore
      }
    };
  }, [gl, scene]);
  return null;
};

const RotatingShowcase: React.FC<{
  characterId: string;
  colorVariant: number;
}> = ({ characterId, colorVariant }) => {
  const pivotRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (pivotRef.current) {
      pivotRef.current.rotation.y += delta * 0.85;
    }
  });

  const dummyPlayer: PlayerNetState = {
    id: 'preview',
    deviceId: 'preview',
    name: 'Preview',
    characterId,
    colorVariant,
    x: 0,
    z: 0,
    rotation: 0,
    vx: 0,
    vz: 0,
    hp: 100,
    maxHp: 100,
    lives: 2,
    selectedWeapon: 'bom',
    statusEffect: 'none',
    statusEffectTimer: 0,
    isShielded: false,
    shieldTimer: 0,
    isHiddenInGrass: false,
    isDead: false,
    kills: 0,
    ping: 0,
  };

  return (
    <group ref={pivotRef} position={[0, -1.25, 0]}>
      <VoxelCharacter player={dummyPlayer} isLocal={true} />
      <mesh position={[0, -0.06, 0]} receiveShadow>
        <cylinderGeometry args={[1.45, 1.65, 0.18, 24]} />
        <meshStandardMaterial color="#3b82f6" roughness={0.35} metalness={0.35} />
      </mesh>
      <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.3, 1.45, 24]} />
        <meshStandardMaterial color="#fbbf24" metalness={0.6} roughness={0.25} />
      </mesh>
    </group>
  );
};

export const CharacterPreviewCanvas: React.FC<CharacterPreviewCanvasProps> = ({
  characterId,
  colorVariant,
}) => {
  return (
    <div className="w-full h-full relative">
      <Canvas
        dpr={[1, 1.75]}
        camera={{ position: [0, 1.7, 4.4], fov: 44 }}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
      >
        <PreviewEnvironment />
        <ambientLight intensity={0.45} />
        <directionalLight position={[5, 8, 5]} intensity={1.35} />
        <directionalLight position={[-5, 4, -3]} intensity={0.5} />
        <RotatingShowcase characterId={characterId} colorVariant={colorVariant} />
      </Canvas>
    </div>
  );
};
