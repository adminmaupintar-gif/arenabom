import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { ArenaCanvas } from '../3d/ArenaCanvas.tsx';
import { ArenaHUD } from './ArenaHUD.tsx';
import { PotionModal } from './PotionModal.tsx';
import { WeaponSwapModal } from './WeaponSwapModal.tsx';
import { DefeatedModal } from './DefeatedModal.tsx';
import { LandscapePrompt } from './LandscapePrompt.tsx';
import { FullscreenButton } from './FullscreenButton.tsx';
import { networkManager, ExplosionEffectEvent, NetworkStatus } from '../../services/network.ts';
import { soundManager } from '../../services/audio.ts';
import { DEVICE_ID } from '../../services/device.ts';
import {
  PlayerNetState,
  ProjectileNetState,
  FirePuddleNetState,
  WeaponType,
  RoomMode,
} from '../../shared/types.ts';
import { WEAPONS } from '../../shared/weapons.ts';

interface ArenaScreenProps {
  nickname: string;
  characterId: string;
  colorVariant: number;
  selectedWeapon: WeaponType;
  roomMode: RoomMode;
  roomId?: string;
  roomCode?: string;
  onExitToHome: () => void;
}

const TIPS = [
  '💡 Tips: Batu Pantul dapat memantul hingga 3 kali di dinding tebing untuk mengejutkan lawan di tikungan!',
  '💡 Tips: Gunakan jalur bobolan tengah & semak rumput tinggi untuk bersembunyi dan memotong jalur lawan!',
  '💡 Tips: Kristal Es membekukan lawan selama 2.5 detik, gunakan kesempatan ini!',
  '💡 Tips: Bila nyawa habis, kamu bisa menonton dulu atau jawab 1 soal IPA Gaya & Usaha untuk hidup lagi!',
  '💡 Tips: Jawab 3 soal IPA Gaya & Usaha untuk membuka senjata baru di menu Ganti Senjata!',
  '💡 Tips: Setelah muncul kembali di arena, kamu kebal selama 3 detik!',
];

export const ArenaScreen: React.FC<ArenaScreenProps> = ({
  nickname,
  characterId,
  colorVariant,
  selectedWeapon,
  roomMode,
  roomId,
  roomCode,
  onExitToHome,
}) => {
  const [connecting, setConnecting] = useState(true);
  const [connectError, setConnectError] = useState('');
  const [retryToken, setRetryToken] = useState(0);
  const [tipIndex] = useState(() => Math.floor(Math.random() * TIPS.length));

  // Game state
  const [players, setPlayers] = useState<PlayerNetState[]>([]);
  const [projectiles, setProjectiles] = useState<ProjectileNetState[]>([]);
  const [firePuddles, setFirePuddles] = useState<FirePuddleNetState[]>([]);
  const [explosions, setExplosions] = useState<ExplosionEffectEvent[]>([]);
  const [activeRoomCode, setActiveRoomCode] = useState(roomCode || 'PUBLIK');
  const [ping, setPing] = useState(22);
  const [isWeak, setIsWeak] = useState(false);
  const [netStatus, setNetStatus] = useState<NetworkStatus>('connecting');
  const [localPlayerId, setLocalPlayerId] = useState('');

  // Modals & Spectator Mode
  const [showPotionModal, setShowPotionModal] = useState(false);
  const [showSwapModal, setShowSwapModal] = useState(false);
  const [showDefeatedModal, setShowDefeatedModal] = useState(false);
  const [hasChosenSpectate, setHasChosenSpectate] = useState(false);
  const [spectateIndex, setSpectateIndex] = useState(0);

  const showPotionRef = useRef(false);
  showPotionRef.current = showPotionModal;
  const hasChosenSpectateRef = useRef(false);
  hasChosenSpectateRef.current = hasChosenSpectate;

  // Movement & Aiming inputs
  const currentMove = useRef({ x: 0, z: 0 });
  const currentAimAngle = useRef(0);
  const lastAttackTime = useRef(0);
  const [attackCooldownRatio, setAttackCooldownRatio] = useState(0);

  useEffect(() => {
    let mounted = true;
    setConnecting(true);
    setConnectError('');
    setHasChosenSpectate(false);
    soundManager.startBGM();

    const unsubStatus = networkManager.subscribeStatus((s) => {
      if (mounted) setNetStatus(s);
    });

    networkManager
      .joinArena({
        deviceId: DEVICE_ID,
        name: nickname,
        characterId,
        colorVariant,
        selectedWeapon,
        roomId: roomMode === 'public' ? undefined : roomId,
      })
      .then((success) => {
        if (!mounted) return;
        setConnecting(false);
        if (success) {
          setLocalPlayerId(networkManager.getLocalPlayerId());
          setActiveRoomCode(networkManager.getRoomCode() || roomCode || 'PUBLIK');
        } else {
          setConnectError(
            networkManager.lastError || 'Gagal masuk ke ruang arena. Pastikan kode room masih aktif!'
          );
        }
      });

    const unsubState = networkManager.subscribeState(() => {
      if (!mounted) return;
      setPlayers(Array.from(networkManager.players.values()));
      setProjectiles(Array.from(networkManager.projectiles.values()));
      setFirePuddles(Array.from(networkManager.firePuddles.values()));
      setExplosions([...networkManager.explosions]);
      setActiveRoomCode(networkManager.getRoomCode() || roomCode || 'PUBLIK');
      setPing(networkManager.getPing());
      setIsWeak(networkManager.getIsWeakConnection());

      const local = networkManager.getLocalPlayer();
      if (local) {
        if (local.lives > 0) {
          if (hasChosenSpectateRef.current) setHasChosenSpectate(false);
          setShowDefeatedModal(false);
        } else if (!showPotionRef.current && !hasChosenSpectateRef.current) {
          setShowDefeatedModal(true);
        }
      }
    });

    networkManager.setOnLivesDepleted(() => {
      if (!showPotionRef.current && !hasChosenSpectateRef.current) {
        setShowDefeatedModal(true);
      }
    });

    return () => {
      mounted = false;
      unsubStatus();
      unsubState();
      networkManager.leave();
    };
  }, [nickname, characterId, colorVariant, selectedWeapon, roomMode, roomId, roomCode, retryToken]);

  useEffect(() => {
    const interval = setInterval(() => {
      networkManager.sendInput(
        currentMove.current.x,
        currentMove.current.z,
        currentAimAngle.current,
        false
      );

      const local = networkManager.getLocalPlayer();
      const currentWep = local ? WEAPONS[local.selectedWeapon as WeaponType] || WEAPONS.bom : WEAPONS.bom;
      const elapsed = (Date.now() - lastAttackTime.current) / 1000;
      const remaining = currentWep.cooldown - elapsed;
      if (remaining > 0) {
        setAttackCooldownRatio(remaining / currentWep.cooldown);
      } else {
        setAttackCooldownRatio(0);
      }
    }, 45);

    return () => clearInterval(interval);
  }, []);

  const handleJoystickMove = useCallback((x: number, z: number) => {
    currentMove.current = { x, z };
    if (Math.hypot(x, z) > 0.1) {
      currentAimAngle.current = Math.atan2(x, z);
    }
  }, []);

  const handlePointerAim = useCallback((angle: number) => {
    currentAimAngle.current = angle;
  }, []);

  const handleAttack = useCallback(() => {
    const local = networkManager.getLocalPlayer();
    if (!local || local.isDead || local.lives <= 0 || local.statusEffect === 'frozen') return;

    const currentWep = WEAPONS[local.selectedWeapon as WeaponType] || WEAPONS.bom;
    const now = Date.now();
    if (now - lastAttackTime.current >= currentWep.cooldown * 1000) {
      lastAttackTime.current = now;
      networkManager.sendInput(
        currentMove.current.x,
        currentMove.current.z,
        currentAimAngle.current,
        true
      );
    }
  }, []);

  const handleSendEmoji = useCallback((emoji: string) => {
    networkManager.sendEmoji(emoji);
  }, []);

  const localPlayer = players.find((p) => p.id === localPlayerId);
  const isSpectating = Boolean(localPlayer && localPlayer.lives <= 0);

  const spectatablePlayers = useMemo(() => {
    const active = players.filter((p) => p.id !== localPlayerId && !p.isDead);
    return active.length > 0 ? active : players.filter((p) => p.id !== localPlayerId);
  }, [players, localPlayerId]);

  const spectatePlayer =
    isSpectating && spectatablePlayers.length > 0
      ? spectatablePlayers[spectateIndex % spectatablePlayers.length]
      : undefined;

  const handlePrevSpectate = useCallback(() => {
    if (spectatablePlayers.length === 0) return;
    setSpectateIndex((i) => (i - 1 + spectatablePlayers.length) % spectatablePlayers.length);
  }, [spectatablePlayers.length]);

  const handleNextSpectate = useCallback(() => {
    if (spectatablePlayers.length === 0) return;
    setSpectateIndex((i) => (i + 1) % spectatablePlayers.length);
  }, [spectatablePlayers.length]);

  if (connecting) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-950 text-white p-6 select-none text-center relative">
        <div className="absolute top-4 right-4">
          <FullscreenButton variant="dark" compact />
        </div>
        <div className="w-20 h-20 rounded-3xl bg-amber-500/20 border-2 border-amber-400 flex items-center justify-center animate-spin duration-1000 mb-4">
          <span className="text-4xl">⚔️</span>
        </div>
        <h2 className="text-2xl font-black text-amber-400">
          {roomCode ? `MEMASUKI ROOM ${roomCode}...` : 'MEMASUKI ARENA 3D...'}
        </h2>
        <p className="text-sm text-slate-300 mt-1">
          Menyiapkan arena jalan berkelok HD dan menyambungkan ke server...
        </p>

        <div className="mt-8 p-4 bg-slate-900 border border-slate-800 rounded-2xl max-w-md">
          <p className="text-xs text-amber-300 font-semibold">{TIPS[tipIndex]}</p>
        </div>
      </div>
    );
  }

  if (connectError) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-950 text-white p-6 select-none text-center relative">
        <div className="absolute top-4 right-4">
          <FullscreenButton variant="dark" compact />
        </div>
        <div className="bg-slate-900 border-4 border-rose-500 rounded-3xl p-6 max-w-md w-full space-y-4 shadow-2xl">
          <h2 className="text-2xl font-black text-rose-400">Gagal Terhubung ke Room</h2>
          <p className="text-sm text-slate-300">{connectError}</p>
          <div className="flex gap-3 pt-2">
            <button
              onClick={onExitToHome}
              className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl text-sm cursor-pointer"
            >
              Kembali ke Dashboard
            </button>
            <button
              onClick={() => setRetryToken((t) => t + 1)}
              className="flex-1 py-3 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-sm cursor-pointer"
            >
              Coba Lagi
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full relative overflow-hidden bg-slate-950 select-none">
      <LandscapePrompt />

      <ArenaCanvas
        players={players}
        projectiles={projectiles}
        firePuddles={firePuddles}
        explosions={explosions}
        localPlayerId={localPlayerId}
        spectateTargetId={isSpectating ? spectatePlayer?.id : undefined}
        onPointerAim={handlePointerAim}
      />

      <ArenaHUD
        localPlayer={localPlayer}
        players={players}
        roomCode={activeRoomCode}
        ping={ping}
        isWeakConnection={isWeak}
        networkStatus={netStatus}
        isSpectating={isSpectating}
        spectatePlayer={spectatePlayer}
        onPrevSpectate={handlePrevSpectate}
        onNextSpectate={handleNextSpectate}
        onMove={handleJoystickMove}
        onAttack={handleAttack}
        onOpenPotion={() => setShowPotionModal(true)}
        onOpenWeaponSwap={() => setShowSwapModal(true)}
        onSendEmoji={handleSendEmoji}
        onExitToHome={onExitToHome}
        attackCooldownRatio={attackCooldownRatio}
      />

      {/* Floating Damage & Status Numbers */}
      <div className="absolute inset-0 pointer-events-none z-30">
        {networkManager.floatingDamages.map((dmg) => (
          <div
            key={dmg.id}
            className="absolute font-black text-lg md:text-xl text-rose-400 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] animate-bounce"
            style={{
              left: '50%',
              top: '44%',
              transform: `translate(-50%, -50%)`,
            }}
          >
            -{dmg.damage}
          </div>
        ))}
      </div>

      <PotionModal
        isOpen={showPotionModal}
        onClose={() => {
          setShowPotionModal(false);
          if ((localPlayer?.lives ?? 0) <= 0) {
            setHasChosenSpectate(true);
            setShowDefeatedModal(false);
          } else {
            setShowDefeatedModal(false);
          }
        }}
        currentLives={localPlayer?.lives ?? 2}
        onLivesUpdated={(newLives) => {
          if (newLives > 0) {
            setHasChosenSpectate(false);
            setShowDefeatedModal(false);
          }
        }}
      />

      <WeaponSwapModal
        isOpen={showSwapModal}
        onClose={() => setShowSwapModal(false)}
        currentWeapon={(localPlayer?.selectedWeapon as WeaponType) || 'bom'}
        onWeaponChanged={(newWeapon) => {
          if (localPlayer) {
            localPlayer.selectedWeapon = newWeapon;
          }
        }}
      />

      <DefeatedModal
        isOpen={showDefeatedModal && !showPotionModal}
        onOpenPotion={() => {
          setShowDefeatedModal(false);
          setShowPotionModal(true);
        }}
        onSpectate={() => {
          setHasChosenSpectate(true);
          setShowDefeatedModal(false);
        }}
      />
    </div>
  );
};
