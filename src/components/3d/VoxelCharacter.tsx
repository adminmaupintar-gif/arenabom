import React, { useRef, useMemo, useEffect } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import { CHARACTERS } from '../../shared/characters.ts';
import { GAME_CONSTANTS } from '../../shared/arena.ts';
import { PlayerNetState } from '../../shared/types.ts';
import { getContactShadowTexture } from '../../utils/textures.ts';
import { WeaponMesh3D } from './ProjectilesRenderer.tsx';
import { networkManager } from '../../services/network.ts';

interface VoxelCharacterProps {
  player: PlayerNetState;
  isLocal: boolean;
  localPlayerId?: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function createNameplateTexture(
  name: string,
  hp: number,
  maxHp: number,
  emoji: string,
  isLocal: boolean
) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 384, 128);

  if (emoji) {
    ctx.font = '38px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emoji, 192, 22);
  }

  // Kotak latar nama bertepi jelas di atas kepala pemain
  ctx.fillStyle = isLocal ? 'rgba(15, 23, 42, 0.92)' : 'rgba(15, 23, 42, 0.86)';
  drawRoundedRect(ctx, 20, 40, 344, 46, 16);
  ctx.fill();
  ctx.strokeStyle = isLocal ? '#facc15' : '#38bdf8';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Teks nama pemain dengan outline tipis agar terbaca jelas di atas rumput/tebing terang
  const label = (name || 'Pemain').slice(0, 14);
  ctx.font = '900 28px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  ctx.strokeText(label, 192, 64);
  ctx.fillStyle = isLocal ? '#fde047' : '#ffffff';
  ctx.fillText(label, 192, 64);

  // Bar HP di bawah nama
  const pct = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  drawRoundedRect(ctx, 64, 94, 256, 20, 10);
  ctx.fill();

  const barW = Math.max(8, 246 * pct);
  ctx.fillStyle = pct > 0.5 ? '#22c55e' : pct > 0.25 ? '#f59e0b' : '#ef4444';
  drawRoundedRect(ctx, 69, 98, barW, 12, 6);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export const VoxelCharacter: React.FC<VoxelCharacterProps> = ({ player, isLocal, localPlayerId }) => {
  const groupRef = useRef<THREE.Group>(null);
  const bodyRigRef = useRef<THREE.Group>(null);
  const lowerBodyRef = useRef<THREE.Group>(null);
  const upperBodyRef = useRef<THREE.Group>(null);
  const aimIndicatorRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const headGroupRef = useRef<THREE.Group>(null);

  const shadowTex = useMemo(() => getContactShadowTexture(), []);

  const charDef = CHARACTERS.find((c) => c.id === player.characterId) || CHARACTERS[0];
  const variant = charDef.variants[player.colorVariant % charDef.variants.length] || charDef.variants[0];

  const liveLocal = localPlayerId ? networkManager.players.get(localPlayerId) : undefined;
  const isStealthLocal = isLocal && player.isHiddenInGrass;
  const distToLocal = liveLocal ? Math.hypot(player.x - liveLocal.x, player.z - liveLocal.z) : 0;
  const isEnemyHiddenFar = !isLocal && player.isHiddenInGrass && distToLocal > GAME_CONSTANTS.GRASS_PROXIMITY_DETECT;
  const isEnemyHiddenNear = !isLocal && player.isHiddenInGrass && distToLocal <= GAME_CONSTANTS.GRASS_PROXIMITY_DETECT;

  const opacity = isStealthLocal ? 0.55 : isEnemyHiddenNear ? 0.6 : 1;
  const transparent = opacity < 1;
  const isMetallic = charDef.bodyType === 'armored';

  const mats = useMemo(() => {
    const primary = new THREE.MeshStandardMaterial({
      color: variant.primary,
      roughness: isMetallic ? 0.35 : 0.62,
      metalness: isMetallic ? 0.45 : 0.08,
      transparent,
      opacity,
    });
    const secondary = new THREE.MeshStandardMaterial({
      color: variant.secondary,
      roughness: 0.68,
      metalness: isMetallic ? 0.25 : 0.05,
      transparent,
      opacity,
    });
    const accent = new THREE.MeshStandardMaterial({
      color: variant.accent,
      roughness: 0.38,
      metalness: 0.25,
      transparent,
      opacity,
    });
    const skin = new THREE.MeshStandardMaterial({
      color: variant.skin,
      roughness: 0.72,
      transparent,
      opacity,
    });
    const dark = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, transparent, opacity });
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent, opacity });
    const boot = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75, transparent, opacity });
    return { primary, secondary, accent, skin, dark, white, boot };
  }, [variant, isMetallic, transparent, opacity]);

  useEffect(() => {
    return () => {
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [mats]);

  const nameplateTex = useMemo(() => {
    if (player.id === 'preview') return null;
    return createNameplateTexture(
      player.name,
      player.hp,
      player.maxHp,
      player.activeEmoji || '',
      isLocal
    );
  }, [player.id, player.name, player.hp, player.maxHp, player.activeEmoji, isLocal]);

  useEffect(() => {
    return () => {
      nameplateTex?.dispose();
    };
  }, [nameplateTex]);

  useFrame((state, delta) => {
    if (!groupRef.current) return;

    // Ambil state real-time langsung dari Map networkManager agar 60fps tanpa tunggu re-render React
    const live = networkManager.players.get(player.id) || player;
    const localRef = localPlayerId ? networkManager.players.get(localPlayerId) : undefined;

    if (!isLocal && live.isHiddenInGrass && localRef) {
      const d = Math.hypot(live.x - localRef.x, live.z - localRef.z);
      groupRef.current.visible = d <= GAME_CONSTANTS.GRASS_PROXIMITY_DETECT;
    } else {
      groupRef.current.visible = true;
    }

    if (isLocal && player.id !== 'preview') {
      // Pemain lokal mengikuti fisika prediksi 60fps langsung tanpa jeda
      groupRef.current.position.x = live.x;
      groupRef.current.position.z = live.z;
    } else {
      groupRef.current.position.x = THREE.MathUtils.damp(groupRef.current.position.x, live.x, 16, delta);
      groupRef.current.position.z = THREE.MathUtils.damp(groupRef.current.position.z, live.z, 16, delta);
    }

    const speed = Math.hypot(live.vx, live.vz);
    const isMoving = speed > 0.8;
    const t = state.clock.getElapsedTime();
    const walkTime = t * 14.5;

    const attackAge = live.lastAttackAt ? Date.now() - live.lastAttackAt : 9999;
    const throwDuration = 340;
    const isThrowing = attackAge < throwDuration;
    const throwProgress = isThrowing ? Math.min(1, attackAge / throwDuration) : 0;

    // Sudut hadap bidikan (Upper body & indikator bidik)
    const aimAngle = live.rotation;
    const lerpYaw = (current: number, target: number, rate: number) => {
      let diff = target - current;
      while (diff < -Math.PI) diff += Math.PI * 2;
      while (diff > Math.PI) diff -= Math.PI * 2;
      return current + diff * Math.min(1, delta * rate);
    };

    if (aimIndicatorRef.current) {
      aimIndicatorRef.current.rotation.y = aimAngle;
      const pulse = isThrowing ? 1.16 : 1 + Math.sin(t * 5) * 0.03;
      aimIndicatorRef.current.scale.set(pulse, 1, pulse);
    }

    // Kaki mengikuti arah gerak lari agar strafing / kiting sambil melempar terlihat lincah alami
    let strideSign = 1;
    if (lowerBodyRef.current) {
      let targetLegYaw = aimAngle;
      if (isMoving) {
        const moveAngle = Math.atan2(live.vx, live.vz);
        const aimX = Math.sin(aimAngle);
        const aimZ = Math.cos(aimAngle);
        const moveDotAim = (live.vx * aimX + live.vz * aimZ) / speed;
        if (moveDotAim < -0.28) {
          // Mundur sambil tetap membidik lawan di depan -> kaki mundur lincah
          targetLegYaw = Math.atan2(-live.vx, -live.vz);
          strideSign = -1;
        } else {
          targetLegYaw = moveAngle;
        }
      }
      lowerBodyRef.current.rotation.y = lerpYaw(lowerBodyRef.current.rotation.y, targetLegYaw, 18);
    }

    // Tubuh atas menghadap arah lemparan + efek puntiran pinggang (torso twist) saat melempar
    let torsoTwist = 0;
    let throwPitch = 0;
    let rightArmThrowX = -0.25;
    let rightArmThrowZ = 0;
    let leftArmCounterX = 0;

    if (isThrowing) {
      if (throwProgress < 0.28) {
        // Fase 1: Tarik lengan ke belakang (wind-up cepat)
        const p = throwProgress / 0.28;
        torsoTwist = -0.36 * p;
        throwPitch = -0.08 * p;
        rightArmThrowX = -0.3 - 1.75 * p;
        rightArmThrowZ = -0.22 * p;
        leftArmCounterX = 0.55 * p;
      } else {
        // Fase 2: Cambuk lemparan ke depan + follow-through atletis
        const p = (throwProgress - 0.28) / 0.72;
        const easeOut = 1 - Math.pow(1 - p, 2);
        torsoTwist = -0.36 + 0.68 * Math.sin(easeOut * Math.PI * 0.85);
        throwPitch = 0.16 * Math.sin(easeOut * Math.PI);
        rightArmThrowX = -2.05 + 2.85 * easeOut;
        rightArmThrowZ = -0.22 * (1 - easeOut);
        leftArmCounterX = 0.55 - 0.95 * easeOut;
      }
    }

    if (upperBodyRef.current) {
      const targetUpperYaw = aimAngle + torsoTwist;
      upperBodyRef.current.rotation.y = lerpYaw(upperBodyRef.current.rotation.y, targetUpperYaw, 24);
      const sprintLean = isMoving && !live.isDead && live.statusEffect !== 'frozen' ? 0.12 : 0;
      upperBodyRef.current.rotation.x = THREE.MathUtils.damp(
        upperBodyRef.current.rotation.x,
        sprintLean + throwPitch,
        18,
        delta
      );
    }

    if (headGroupRef.current) {
      // Kepala tetap fokus menatap arah bidikan meski bahu memuntir saat melempar
      headGroupRef.current.rotation.y = THREE.MathUtils.damp(
        headGroupRef.current.rotation.y,
        -torsoTwist * 0.75,
        20,
        delta
      );
    }

    if (isMoving && !live.isDead && live.statusEffect !== 'frozen') {
      const swing = Math.sin(walkTime * strideSign) * 0.76;
      if (leftArmRef.current) {
        leftArmRef.current.rotation.x = isThrowing ? leftArmCounterX : -swing * 0.85;
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.x = isThrowing ? rightArmThrowX : swing * 0.75 - 0.25;
        rightArmRef.current.rotation.z = isThrowing ? rightArmThrowZ : 0;
      }
      if (leftLegRef.current) leftLegRef.current.rotation.x = swing;
      if (rightLegRef.current) rightLegRef.current.rotation.x = -swing;

      const strideBounce = Math.abs(Math.sin(walkTime)) * 0.17;
      const throwHop = isThrowing ? Math.sin(throwProgress * Math.PI) * 0.12 : 0;
      if (bodyRigRef.current) {
        bodyRigRef.current.position.y = strideBounce + throwHop;
      }
    } else {
      const idle = Math.sin(t * 2.8) * 0.045;
      if (leftArmRef.current) {
        leftArmRef.current.rotation.x = isThrowing ? leftArmCounterX : idle;
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.x = isThrowing ? rightArmThrowX : -idle - 0.2;
        rightArmRef.current.rotation.z = isThrowing ? rightArmThrowZ : 0;
      }
      if (leftLegRef.current) leftLegRef.current.rotation.x = THREE.MathUtils.damp(leftLegRef.current.rotation.x, 0, 16, delta);
      if (rightLegRef.current) rightLegRef.current.rotation.x = THREE.MathUtils.damp(rightLegRef.current.rotation.x, 0, 16, delta);
      const throwHop = isThrowing ? Math.sin(throwProgress * Math.PI) * 0.1 : 0;
      if (bodyRigRef.current) {
        bodyRigRef.current.position.y =
          (charDef.headShape === 'ghost' ? 0.25 + Math.sin(t * 3.5) * 0.14 : idle * 0.4) + throwHop;
      }
    }
  });

  // Sembunyikan musuh sepenuhnya jika bersembunyi di semak rumput jauh dari pemain lokal!
  if (isEnemyHiddenFar) {
    return null;
  }

  if (player.isDead) {
    return (
      <group position={[player.x, 0.5, player.z]}>
        <mesh position={[0, 0.5, 0]}>
          <octahedronGeometry args={[0.5, 0]} />
          <meshStandardMaterial color="#facc15" emissive="#eab308" emissiveIntensity={0.7} />
        </mesh>
        {nameplateTex && (
          <sprite position={[0, 2.0, 0]} scale={[3.8, 1.25, 1]} renderOrder={100}>
            <spriteMaterial map={nameplateTex} transparent opacity={0.85} depthTest={false} depthWrite={false} />
          </sprite>
        )}
      </group>
    );
  }

  const isFrozen = player.statusEffect === 'frozen';
  const isBurning = player.statusEffect === 'burning';

  return (
    <group ref={groupRef} position={[player.x, 0, player.z]}>
      {/* BAYANGAN KONTAK DI TANAH + CINCIN STEALTH RUMPUT */}
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[2.1, 2.1]} />
        <meshBasicMaterial map={shadowTex} transparent depthWrite={false} />
      </mesh>
      {isStealthLocal && (
        <mesh position={[0, 0.07, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.05, 1.32, 24]} />
          <meshBasicMaterial color="#10b981" transparent opacity={0.8} />
        </mesh>
      )}

      {/* INDIKATOR ARAH BIDIKAN LOKAL (Memudahkan serang sambil bergerak lincah) */}
      {isLocal && player.id !== 'preview' && (
        <group ref={aimIndicatorRef} position={[0, 0.08, 0]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[1.38, 1.52, 28]} />
            <meshBasicMaterial color="#fbbf24" transparent opacity={0.68} />
          </mesh>
          <mesh position={[0, 0.02, 1.95]} rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.32, 0.65, 3]} />
            <meshBasicMaterial color="#f97316" transparent opacity={0.92} />
          </mesh>
          <mesh position={[0, 0.01, 3.0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.14, 1.65]} />
            <meshBasicMaterial color="#fde047" transparent opacity={0.55} />
          </mesh>
        </group>
      )}

      <group ref={bodyRigRef}>
        {/* 1. KAKI BERSEPATU (Mengikuti arah lari / strafing) */}
        <group ref={lowerBodyRef}>
          <group ref={leftLegRef} position={[-0.27, 0.8, 0]}>
            <RoundedBox args={[0.38, 0.62, 0.42]} radius={0.08} smoothness={2} position={[0, -0.31, 0]} material={mats.secondary} castShadow />
            <RoundedBox args={[0.42, 0.22, 0.48]} radius={0.07} smoothness={2} position={[0, -0.69, 0.03]} material={mats.boot} castShadow />
          </group>
          <group ref={rightLegRef} position={[0.27, 0.8, 0]}>
            <RoundedBox args={[0.38, 0.62, 0.42]} radius={0.08} smoothness={2} position={[0, -0.31, 0]} material={mats.secondary} castShadow />
            <RoundedBox args={[0.42, 0.22, 0.48]} radius={0.07} smoothness={2} position={[0, -0.69, 0.03]} material={mats.boot} castShadow />
          </group>
        </group>

        {/* TUBUH ATAS INDEPENDEN (Torso + Lengan + Kepala menghadap arah bidik & memuntir saat melempar) */}
        <group ref={upperBodyRef}>
          {/* 2. BADAN ROBLOX ADVENTURE BEVELED + SABUK + BACKPACK/CAPE */}
          <group position={[0, 1.32, 0]}>
            <RoundedBox
              args={[charDef.bodyType === 'round' ? 1.12 : 1.0, 0.98, 0.58]}
              radius={charDef.bodyType === 'round' ? 0.22 : 0.12}
              smoothness={3}
              material={mats.primary}
              castShadow
              receiveShadow
            />
            {/* Sabuk & Gesper Emas/Aksen */}
            <mesh position={[0, -0.34, 0]} material={mats.secondary}>
              <boxGeometry args={[1.04, 0.16, 0.61]} />
            </mesh>
            <mesh position={[0, -0.34, 0.31]} material={mats.accent}>
              <boxGeometry args={[0.22, 0.18, 0.06]} />
            </mesh>
            {/* Lambang Dada */}
            <mesh position={[0, 0.14, 0.29]} material={mats.accent}>
              <boxGeometry args={[0.32, 0.32, 0.05]} />
            </mesh>
            {/* Backpack Petualang / Jubah */}
            {charDef.bodyType === 'robe' ? (
              <mesh position={[0, -0.1, -0.34]} material={mats.accent} castShadow>
                <boxGeometry args={[0.92, 1.2, 0.12]} />
              </mesh>
            ) : (
              <RoundedBox args={[0.68, 0.72, 0.26]} radius={0.08} smoothness={2} position={[0, 0.05, -0.38]} material={mats.accent} castShadow />
            )}
          </group>

          {/* 3. LENGAN BERSENDI + TANGAN + SENJATA 3D DI TANGAN KANAN */}
          <group ref={leftArmRef} position={[-0.7, 1.68, 0]}>
            <RoundedBox args={[0.36, 0.56, 0.38]} radius={0.08} smoothness={2} position={[0, -0.26, 0]} material={mats.primary} castShadow />
            <RoundedBox args={[0.32, 0.28, 0.34]} radius={0.08} smoothness={2} position={[0, -0.62, 0]} material={mats.skin} castShadow />
          </group>
          <group ref={rightArmRef} position={[0.7, 1.68, 0]}>
            <RoundedBox args={[0.36, 0.56, 0.38]} radius={0.08} smoothness={2} position={[0, -0.26, 0]} material={mats.primary} castShadow />
            <RoundedBox args={[0.32, 0.28, 0.34]} radius={0.08} smoothness={2} position={[0, -0.62, 0]} material={mats.skin} castShadow />
            {/* Senjata 3D aktif digenggam di tangan kanan */}
            <group position={[0.05, -0.7, 0.35]} scale={0.62}>
              <WeaponMesh3D weaponType={player.selectedWeapon} />
            </group>
          </group>

          {/* 4. KEPALA ROBLOX HD + EKSPRESI + AKSESORIS UNIK */}
          <group ref={headGroupRef} position={[0, 2.26, 0]}>
        {/* Leher */}
        <mesh position={[0, -0.44, 0]} material={mats.skin}>
          <cylinderGeometry args={[0.2, 0.22, 0.18, 10]} />
        </mesh>

        {/* Kepala Beveled */}
        <RoundedBox args={[0.88, 0.86, 0.86]} radius={0.14} smoothness={3} material={mats.skin} castShadow />

        {/* Mata dengan Kilau Specular */}
        <mesh position={[-0.21, 0.08, 0.435]} material={mats.white}>
          <boxGeometry args={[0.17, 0.19, 0.03]} />
        </mesh>
        <mesh position={[-0.21, 0.08, 0.445]} material={mats.dark}>
          <boxGeometry args={[0.1, 0.13, 0.03]} />
        </mesh>
        <mesh position={[-0.18, 0.12, 0.455]} material={mats.white}>
          <boxGeometry args={[0.04, 0.04, 0.02]} />
        </mesh>

        {/* Jika Bajak Laut: Penutup Mata Kanan */}
        {charDef.id === 'bajak_laut' ? (
          <mesh position={[0.21, 0.09, 0.445]} material={mats.dark}>
            <boxGeometry args={[0.2, 0.18, 0.04]} />
          </mesh>
        ) : (
          <>
            <mesh position={[0.21, 0.08, 0.435]} material={mats.white}>
              <boxGeometry args={[0.17, 0.19, 0.03]} />
            </mesh>
            <mesh position={[0.21, 0.08, 0.445]} material={mats.dark}>
              <boxGeometry args={[0.1, 0.13, 0.03]} />
            </mesh>
            <mesh position={[0.24, 0.12, 0.455]} material={mats.white}>
              <boxGeometry args={[0.04, 0.04, 0.02]} />
            </mesh>
          </>
        )}

        {/* Alien Mata Ketiga */}
        {charDef.id === 'alien_zorp' && (
          <mesh position={[0, 0.24, 0.44]} material={mats.dark}>
            <sphereGeometry args={[0.08, 8, 8]} />
          </mesh>
        )}

        {/* Senyum Ramah */}
        <mesh position={[0, -0.16, 0.44]} material={mats.dark}>
          <boxGeometry args={[0.24, 0.055, 0.02]} />
        </mesh>

        {/* Rambut / Topi Petualang default untuk 'cube' */}
        {charDef.headShape === 'cube' && (
          <group position={[0, 0.36, 0]}>
            <RoundedBox args={[0.92, 0.24, 0.92]} radius={0.08} smoothness={2} material={mats.accent} castShadow />
            <mesh position={[0, -0.06, 0.5]} material={mats.accent}>
              <boxGeometry args={[0.8, 0.08, 0.24]} />
            </mesh>
          </group>
        )}

        {/* Ninja & Bajak Laut: Ikat Kepala Berpita */}
        {charDef.headShape === 'ninja' && (
          <group position={[0, 0.26, 0]}>
            <mesh material={mats.accent}>
              <boxGeometry args={[0.92, 0.18, 0.92]} />
            </mesh>
            <mesh position={[0.2, 0, -0.52]} rotation={[0.3, 0.2, 0.2]} material={mats.accent}>
              <boxGeometry args={[0.14, 0.38, 0.08]} />
            </mesh>
            <mesh position={[-0.1, -0.04, -0.5]} rotation={[0.4, -0.2, -0.2]} material={mats.accent}>
              <boxGeometry args={[0.12, 0.32, 0.08]} />
            </mesh>
          </group>
        )}

        {/* Robot / Alien Antena */}
        {charDef.headShape === 'robot' && (
          <group position={[0, 0.48, 0]}>
            <mesh position={[0, 0.14, 0]} material={mats.secondary}>
              <cylinderGeometry args={[0.04, 0.05, 0.28, 8]} />
            </mesh>
            <mesh position={[0, 0.32, 0]} material={mats.accent}>
              <sphereGeometry args={[0.13, 10, 10]} />
            </mesh>
          </group>
        )}

        {/* Helm Ksatria / Astronot / Polisi */}
        {charDef.headShape === 'helmet' && (
          <group position={[0, 0.12, 0]}>
            <RoundedBox args={[0.95, 0.34, 0.95]} radius={0.1} smoothness={2} position={[0, 0.32, 0]} material={mats.accent} castShadow />
            <mesh position={[0, 0.04, 0.45]}>
              <boxGeometry args={[0.88, 0.22, 0.06]} />
              <meshStandardMaterial color="#38bdf8" transparent opacity={0.45} metalness={0.6} roughness={0.1} />
            </mesh>
          </group>
        )}

        {/* Topi Penyihir */}
        {charDef.headShape === 'wizard_hat' && (
          <group position={[0, 0.45, 0]}>
            <mesh material={mats.primary}>
              <cylinderGeometry args={[0.68, 0.68, 0.09, 14]} />
            </mesh>
            <mesh position={[0, 0.08, 0]} material={mats.accent}>
              <cylinderGeometry args={[0.44, 0.46, 0.1, 14]} />
            </mesh>
            <mesh position={[0, 0.46, 0]} material={mats.primary}>
              <coneGeometry args={[0.45, 0.92, 14]} />
            </mesh>
            <mesh position={[0, 0.92, 0]} material={mats.accent}>
              <octahedronGeometry args={[0.11, 0]} />
            </mesh>
          </group>
        )}

        {/* Telinga Kucing */}
        {charDef.headShape === 'ears_cat' && (
          <group position={[0, 0.46, 0]}>
            <mesh position={[-0.28, 0.12, 0]} material={mats.primary} rotation={[0, 0, 0.25]}>
              <coneGeometry args={[0.18, 0.32, 4]} />
            </mesh>
            <mesh position={[0.28, 0.12, 0]} material={mats.primary} rotation={[0, 0, -0.25]}>
              <coneGeometry args={[0.18, 0.32, 4]} />
            </mesh>
          </group>
        )}

        {/* Telinga Beruang */}
        {charDef.headShape === 'ears_bear' && (
          <group position={[0, 0.42, 0]}>
            <mesh position={[-0.34, 0.08, 0]} material={mats.primary}>
              <sphereGeometry args={[0.19, 10, 10]} />
            </mesh>
            <mesh position={[0.34, 0.08, 0]} material={mats.primary}>
              <sphereGeometry args={[0.19, 10, 10]} />
            </mesh>
          </group>
        )}

        {/* Duri Dino */}
        {charDef.headShape === 'dino' && (
          <group position={[0, 0.3, -0.34]}>
            <mesh position={[0, 0.2, 0]} material={mats.accent} rotation={[-0.5, 0, 0]}>
              <coneGeometry args={[0.15, 0.38, 4]} />
            </mesh>
            <mesh position={[0, -0.18, -0.05]} material={mats.accent} rotation={[-0.6, 0, 0]}>
              <coneGeometry args={[0.14, 0.34, 4]} />
            </mesh>
          </group>
        )}

        {/* Topi Koki */}
        {charDef.headShape === 'chef' && (
          <group position={[0, 0.56, 0]}>
            <mesh material={mats.white}>
              <cylinderGeometry args={[0.42, 0.42, 0.22, 12]} />
            </mesh>
            <mesh position={[0, 0.26, 0]} material={mats.white}>
              <cylinderGeometry args={[0.56, 0.42, 0.36, 12]} />
            </mesh>
          </group>
        )}
          </group>
        </group>
      </group>

      {/* 5. PERISAI KEBAL RESPAWN */}
      {player.isShielded && (
        <mesh position={[0, 1.45, 0]}>
          <sphereGeometry args={[1.65, 18, 18]} />
          <meshStandardMaterial
            color="#38bdf8"
            transparent
            opacity={0.32}
            roughness={0.15}
            emissive="#0284c7"
            emissiveIntensity={0.55}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {/* 6. STATUS BEKU */}
      {isFrozen && (
        <group position={[0, 1.4, 0]}>
          <mesh>
            <boxGeometry args={[1.65, 2.7, 1.45]} />
            <meshPhysicalMaterial
              color="#bae6fd"
              transparent
              opacity={0.65}
              roughness={0.1}
              metalness={0.1}
              transmission={0.35}
            />
          </mesh>
          <mesh position={[0, 1.55, 0]} rotation={[0.4, 0.4, 0]}>
            <octahedronGeometry args={[0.4, 0]} />
            <meshStandardMaterial color="#7dd3fc" roughness={0.2} />
          </mesh>
        </group>
      )}

      {/* 7. STATUS TERBAKAR */}
      {isBurning && (
        <group position={[0, 1.4, 0]}>
          <mesh position={[0.42, 0.3, 0.2]} rotation={[0.2, 0.5, 0]}>
            <boxGeometry args={[0.3, 0.3, 0.3]} />
            <meshStandardMaterial color="#ef4444" emissive="#f97316" emissiveIntensity={0.9} />
          </mesh>
          <mesh position={[-0.42, 0.55, -0.2]} rotation={[0.5, 0.2, 0]}>
            <boxGeometry args={[0.25, 0.25, 0.25]} />
            <meshStandardMaterial color="#f97316" emissive="#eab308" emissiveIntensity={0.9} />
          </mesh>
        </group>
      )}

      {/* 8. PAPAN NAMA, HP BAR & EMOJI SPRITE (Selalu terlihat jelas di atas kepala pemain) */}
      {nameplateTex && !isEnemyHiddenNear && (
        <sprite position={[0, 3.65, 0]} scale={[4.4, 1.45, 1]} renderOrder={100}>
          <spriteMaterial map={nameplateTex} transparent depthTest={false} depthWrite={false} />
        </sprite>
      )}
    </group>
  );
};
