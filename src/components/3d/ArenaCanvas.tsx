import React, { useRef, useMemo, useEffect, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { VoxelArena } from './VoxelArena.tsx';
import { VoxelCharacter } from './VoxelCharacter.tsx';
import { ProjectilesRenderer } from './ProjectilesRenderer.tsx';
import { PlayerNetState, ProjectileNetState, FirePuddleNetState } from '../../shared/types.ts';
import { ExplosionEffectEvent, networkManager } from '../../services/network.ts';

interface ArenaCanvasProps {
  players: PlayerNetState[];
  projectiles: ProjectileNetState[];
  firePuddles: FirePuddleNetState[];
  explosions: ExplosionEffectEvent[];
  localPlayerId: string;
  spectateTargetId?: string;
  onPointerAim?: (angle: number) => void;
}

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      return /SwiftShader|llvmpipe|Software/i.test(renderer);
    }
    return false;
  } catch {
    return false;
  }
}

const EnvironmentSetup: React.FC = () => {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.55;

    return () => {
      scene.environment = null;
      envTarget.dispose();
      roomEnv.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);

  return null;
};

// 60fps Local Physics Step + Smooth Camera Follower (supports Spectator Target switching)
const CameraController: React.FC<{
  localPlayerId: string;
  spectateTargetId?: string;
}> = ({ localPlayerId, spectateTargetId }) => {
  const { camera } = useThree();
  const currentTarget = useRef(new THREE.Vector3(0, 0, 0));

  useFrame((_, delta) => {
    // Jalankan fisika lokal 60fps sebelum membaca posisi agar pergerakan 100% bebas lag!
    networkManager.stepLocalPrediction(delta);

    const followId = spectateTargetId || localPlayerId;
    let targetPlayer = networkManager.players.get(followId);

    // Fallback ke pemain aktif lain jika target penonton sedang kosong/mati
    if (!targetPlayer || (spectateTargetId && targetPlayer.isDead)) {
      for (const p of networkManager.players.values()) {
        if (!p.isDead) {
          targetPlayer = p;
          break;
        }
      }
      if (!targetPlayer) {
        targetPlayer = networkManager.players.get(localPlayerId);
      }
    }

    if (!targetPlayer) return;

    currentTarget.current.x = THREE.MathUtils.damp(currentTarget.current.x, targetPlayer.x, 12, delta);
    currentTarget.current.z = THREE.MathUtils.damp(currentTarget.current.z, targetPlayer.z, 12, delta);
    currentTarget.current.y = 1.3;

    const camDist = spectateTargetId ? 20 : 17.5;
    const camHeight = spectateTargetId ? 16.5 : 14.5;
    const desiredX = currentTarget.current.x;
    const desiredY = currentTarget.current.y + camHeight;
    const desiredZ = currentTarget.current.z + camDist;

    camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredX, 12, delta);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredY, 12, delta);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredZ, 12, delta);

    camera.lookAt(currentTarget.current.x, currentTarget.current.y + 0.5, currentTarget.current.z);
  });

  return null;
};

export const ArenaCanvas: React.FC<ArenaCanvasProps> = ({
  players,
  projectiles,
  firePuddles,
  explosions,
  localPlayerId,
  spectateTargetId,
  onPointerAim,
}) => {
  const [isSoftwareGl] = useState(() => detectSoftwareWebGL());

  const localPlayer = useMemo(() => {
    return players.find((p) => p.id === localPlayerId) || players[0];
  }, [players, localPlayerId]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!onPointerAim || !localPlayer || localPlayer.isDead) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    const dx = e.clientX - rect.left - centerX;
    const dy = e.clientY - rect.top - centerY;
    const angle = Math.atan2(dx, dy);
    onPointerAim(angle);
  };

  return (
    <div
      className="w-full h-full relative cursor-crosshair touch-none-all select-none"
      onPointerMove={handlePointerMove}
    >
      <Canvas
        shadows={!isSoftwareGl}
        dpr={isSoftwareGl ? 1 : [1, 2]}
        gl={{
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
        camera={{ position: [0, 22, 22], fov: 48 }}
        style={{ width: '100%', height: '100%' }}
      >
        <EnvironmentSetup />

        <color attach="background" args={['#7dd3fc']} />
        <fog attach="fog" args={['#bae6fd', 55, 195]} />

        <ambientLight intensity={0.3} />
        <hemisphereLight args={['#e0f2fe', '#4ade80', 0.65]} position={[0, 60, 0]} />
        <directionalLight
          position={[50, 75, 40]}
          intensity={1.35}
          castShadow={!isSoftwareGl}
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-camera-near={10}
          shadow-camera-far={220}
          shadow-camera-left={-95}
          shadow-camera-right={95}
          shadow-camera-top={95}
          shadow-camera-bottom={-95}
          shadow-bias={-0.0002}
        />

        <CameraController localPlayerId={localPlayerId} spectateTargetId={spectateTargetId} />

        <VoxelArena firePuddles={firePuddles} explosions={explosions} />

        <ProjectilesRenderer projectiles={projectiles} />

        {players.map((p) => (
          <VoxelCharacter
            key={p.id}
            player={p}
            isLocal={p.id === localPlayerId}
            localPlayerId={localPlayerId}
          />
        ))}
      </Canvas>
    </div>
  );
};
