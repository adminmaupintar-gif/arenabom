import React, { useRef, useEffect } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { WeaponType } from '../../shared/types.ts';
import { WeaponMesh3D } from './ProjectilesRenderer.tsx';

interface WeaponPreviewCanvasProps {
  weaponType: WeaponType;
}

const WeaponEnv: React.FC = () => {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const target = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = target.texture;
    scene.environmentIntensity = 0.65;
    return () => {
      scene.environment = null;
      target.dispose();
      roomEnv.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
};

const RotatingWeaponMesh: React.FC<{ weaponType: WeaponType }> = ({ weaponType }) => {
  const meshRef = useRef<THREE.Group>(null);

  useFrame((state, delta) => {
    if (meshRef.current) {
      meshRef.current.rotation.y += delta * 1.35;
      meshRef.current.rotation.x = Math.sin(state.clock.getElapsedTime() * 1.6) * 0.18;
    }
  });

  return (
    <group ref={meshRef}>
      <WeaponMesh3D weaponType={weaponType} scale={1.75} />
    </group>
  );
};

export const WeaponPreviewCanvas: React.FC<WeaponPreviewCanvasProps> = ({ weaponType }) => {
  return (
    <div className="w-full h-full relative">
      <Canvas
        camera={{ position: [0, 0.1, 3.2], fov: 45 }}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
      >
        <WeaponEnv />
        <ambientLight intensity={0.5} />
        <directionalLight position={[4, 5, 4]} intensity={1.4} />
        <directionalLight position={[-4, -2, -3]} intensity={0.55} />
        <RotatingWeaponMesh weaponType={weaponType} />
      </Canvas>
    </div>
  );
};
