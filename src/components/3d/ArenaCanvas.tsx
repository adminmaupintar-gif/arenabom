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
  onCanvasAttackStart?: () => void;
  onCanvasAttackEnd?: () => void;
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

function checkWebGLAvailable(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl'));
  } catch {
    return false;
  }
}

const EnvironmentSetup: React.FC = () => {
  const { gl, scene } = useThree();

  useEffect(() => {
    let pmrem: THREE.PMREMGenerator | null = null;
    let roomEnv: RoomEnvironment | null = null;
    let envTarget: THREE.WebGLRenderTarget | null = null;

    try {
      pmrem = new THREE.PMREMGenerator(gl);
      roomEnv = new RoomEnvironment();
      envTarget = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envTarget.texture;
      scene.environmentIntensity = 0.55;
    } catch {
      // Tetap lanjutkan render memakai ambient & directional lights jika PMREM gagal di GPU mobile lama
    }

    return () => {
      scene.environment = null;
      try {
        envTarget?.dispose();
        roomEnv?.dispose();
        pmrem?.dispose();
      } catch {
        // ignore cleanup error
      }
    };
  }, [gl, scene]);

  return null;
};

// 60fps Local Physics Step + Raycast Mouse Aim + Smooth Camera Follower
const AIM_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.2);
const RAYCASTER = new THREE.Raycaster();
const AIM_HIT_POINT = new THREE.Vector3();

const CameraController: React.FC<{
  localPlayerId: string;
  spectateTargetId?: string;
  pointerNdcRef: React.MutableRefObject<{ x: number; y: number; active: boolean }>;
  onPointerAim?: (angle: number) => void;
}> = ({ localPlayerId, spectateTargetId, pointerNdcRef, onPointerAim }) => {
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

    // Hitung sudut bidikan mouse presisi pada bidang horizontal karakter saat bergerak
    if (!spectateTargetId && pointerNdcRef.current.active && onPointerAim) {
      const localLive = networkManager.players.get(localPlayerId);
      if (localLive && !localLive.isDead) {
        RAYCASTER.setFromCamera(
          pointerNdcRef.current as unknown as THREE.Vector2,
          camera
        );
        if (RAYCASTER.ray.intersectPlane(AIM_PLANE, AIM_HIT_POINT)) {
          const dx = AIM_HIT_POINT.x - localLive.x;
          const dz = AIM_HIT_POINT.z - localLive.z;
          if (Math.hypot(dx, dz) > 0.25) {
            onPointerAim(Math.atan2(dx, dz));
          }
        }
      }
    }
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
  onCanvasAttackStart,
  onCanvasAttackEnd,
}) => {
  const [isSoftwareGl] = useState(() => detectSoftwareWebGL());
  const [webglSupported] = useState(() => checkWebGLAvailable());
  const [contextLost, setContextLost] = useState(false);
  const pointerNdcRef = useRef({ x: 0, y: 0, active: false });

  const localPlayer = useMemo(() => {
    return players.find((p) => p.id === localPlayerId) || players[0];
  }, [players, localPlayerId]);

  const updatePointerNdc = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    pointerNdcRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdcRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    pointerNdcRef.current.active = true;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    updatePointerNdc(e);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || e.button !== 0) return;
    updatePointerNdc(e);
    if (localPlayer && !localPlayer.isDead) {
      onCanvasAttackStart?.();
    }
  };

  const handlePointerUp = () => {
    onCanvasAttackEnd?.();
  };

  if (!webglSupported || contextLost) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-950 text-white p-6 text-center">
        <div className="max-w-sm bg-slate-900 border-2 border-amber-400 rounded-3xl p-5 space-y-3 shadow-2xl">
          <p className="text-3xl">🛡️</p>
          <h3 className="text-lg font-black text-amber-300">
            {contextLost ? 'Grafis 3D Perlu Disegarkan' : 'Browser Belum Mendukung WebGL 3D'}
          </h3>
          <p className="text-xs text-slate-300">
            {contextLost
              ? 'Memori grafis perangkat penuh sementara. Ketuk tombol di bawah untuk memuat ulang arena 3D.'
              : 'Aktifkan akselerasi perangkat keras atau buka menggunakan Chrome / Safari versi terbaru.'}
          </p>
          {contextLost && (
            <button
              onClick={() => setContextLost(false)}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs rounded-xl cursor-pointer"
            >
              Muat Ulang Arena 3D
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="w-full h-full relative cursor-crosshair touch-none-all select-none"
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={() => {
        pointerNdcRef.current.active = false;
        onCanvasAttackEnd?.();
      }}
    >
      <Canvas
        shadows={!isSoftwareGl}
        dpr={isSoftwareGl ? 1 : [1, 1.75]}
        gl={{
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener('webglcontextlost', (ev) => {
            ev.preventDefault();
            setContextLost(true);
          });
          gl.domElement.addEventListener('webglcontextrestored', () => {
            setContextLost(false);
          });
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

        <CameraController
          localPlayerId={localPlayerId}
          spectateTargetId={spectateTargetId}
          pointerNdcRef={pointerNdcRef}
          onPointerAim={onPointerAim}
        />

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
