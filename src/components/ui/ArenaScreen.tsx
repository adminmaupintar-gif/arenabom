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
import { useFirebase } from '../../contexts/FirebaseContext.tsx';
import {
  PlayerNetState,
  ProjectileNetState,
  FirePuddleNetState,
  WeaponType,
  RoomMode,
} from '../../shared/types.ts';
import { WEAPONS } from '../../shared/weapons.ts';
import { isPointInGrassPatch } from '../../shared/arena.ts';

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
  '💡 Tips: Lumpur Hisap pecah menjadi rawa di tanah yang melambatkan & menguras HP siapa pun yang menginjaknya!',
  '💡 Tips: Gunakan jalur bobolan tengah & semak rumput tinggi untuk bersembunyi dan memotong jalur lawan!',
  '💡 Tips: Bila nyawa habis, kamu bisa menonton dulu atau jawab 1 soal IPA Gaya & Usaha untuk hidup lagi!',
  '💡 Tips: Jawab 3 soal IPA Gaya & Usaha untuk membuka senjata baru di menu Ganti Senjata!',
  '💡 Tips: Setelah masuk atau hidup kembali, kamu kebal 2 detik yang baru dihitung setelah kamu mulai bergerak!',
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
  const [isOfflineMode, setIsOfflineMode] = useState(false);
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

  // Movement & Aiming inputs (independen agar bisa menyerang sambil lincah bergerak/menghindar)
  const currentMove = useRef({ x: 0, z: 0 });
  const currentAimAngle = useRef(0);
  const lastManualAimAt = useRef(0);
  const attackHeldRef = useRef(false);
  const lastAttackTime = useRef(0);
  const [attackCooldownRatio, setAttackCooldownRatio] = useState(0);

  const { user, recordProgress } = useFirebase();
  const activeWeaponRef = useRef<WeaponType>(selectedWeapon);
  const weaponDirtyRef = useRef(false);
  const lastSeenKillsRef = useRef(0);
  const matchCountedRef = useRef(false);
  const pendingDeltaRef = useRef({
    killsAdded: 0,
    correctAnswersAdded: 0,
    quizzesAdded: 0,
    matchesAdded: 0,
  });
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushCloudProgress = useCallback(() => {
    if (!user || !user.emailVerified) return;
    const d = pendingDeltaRef.current;
    if (
      !weaponDirtyRef.current &&
      d.killsAdded === 0 &&
      d.correctAnswersAdded === 0 &&
      d.quizzesAdded === 0 &&
      d.matchesAdded === 0
    ) {
      return;
    }
    weaponDirtyRef.current = false;
    const payload = { ...d };
    pendingDeltaRef.current = {
      killsAdded: 0,
      correctAnswersAdded: 0,
      quizzesAdded: 0,
      matchesAdded: 0,
    };
    void recordProgress(
      {
        nickname,
        characterId,
        colorVariant,
        selectedWeapon: activeWeaponRef.current,
      },
      payload
    );
  }, [user, recordProgress, nickname, characterId, colorVariant]);

  const scheduleCloudFlush = useCallback(() => {
    if (!user || !user.emailVerified) return;
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => {
      syncTimerRef.current = null;
      flushCloudProgress();
    }, 1800);
  }, [user, flushCloudProgress]);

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
        roomCode: roomMode === 'public' ? undefined : roomCode,
        isPrivate: roomMode !== 'public',
      })
      .then((success) => {
        if (!mounted) return;
        setConnecting(false);
        if (success) {
          setLocalPlayerId(networkManager.getLocalPlayerId());
          setActiveRoomCode(networkManager.getRoomCode() || roomCode || 'PUBLIK');
          setIsOfflineMode(networkManager.isOfflineMode());
          lastSeenKillsRef.current = 0;
          if (!matchCountedRef.current && user && user.emailVerified) {
            matchCountedRef.current = true;
            pendingDeltaRef.current.matchesAdded += 1;
            scheduleCloudFlush();
          }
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
      setIsOfflineMode(networkManager.isOfflineMode());
      setPing(networkManager.getPing());
      setIsWeak(networkManager.getIsWeakConnection());

      const local = networkManager.getLocalPlayer();
      if (local) {
        if (local.kills > lastSeenKillsRef.current) {
          const gained = local.kills - lastSeenKillsRef.current;
          lastSeenKillsRef.current = local.kills;
          pendingDeltaRef.current.killsAdded += gained;
          scheduleCloudFlush();
        }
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

    const handlePageHide = () => {
      networkManager.leave();
    };
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      mounted = false;
      window.removeEventListener('pagehide', handlePageHide);
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      flushCloudProgress();
      unsubStatus();
      unsubState();
      networkManager.leave();
    };
  }, [nickname, characterId, colorVariant, selectedWeapon, roomMode, roomId, roomCode, retryToken]);

  const handleJoystickMove = useCallback((x: number, z: number) => {
    currentMove.current = { x, z };
    // Hanya ikuti arah gerak jika tidak ada bidikan manual (mouse/stick kanan) dalam 1.4 detik terakhir
    const manualAimActive = performance.now() - lastManualAimAt.current < 1400;
    if (!manualAimActive && Math.hypot(x, z) > 0.1) {
      const fallbackAim = Math.atan2(x, z);
      currentAimAngle.current = fallbackAim;
      networkManager.updateLocalAim(fallbackAim);
    }
  }, []);

  const handleManualAim = useCallback((angle: number) => {
    if (!Number.isFinite(angle)) return;
    currentAimAngle.current = angle;
    lastManualAimAt.current = performance.now();
    networkManager.updateLocalAim(angle);
  }, []);

  const handleAttack = useCallback((): boolean => {
    const local = networkManager.getLocalPlayer();
    if (!local || local.isDead || local.lives <= 0 || local.statusEffect === 'frozen') return false;

    const currentWep = WEAPONS[local.selectedWeapon as WeaponType] || WEAPONS.bom;
    const now = Date.now();
    if (now - lastAttackTime.current >= currentWep.cooldown * 1000) {
      lastAttackTime.current = now;

      // Jika mengetuk SERANG tanpa membidik manual, kunci otomatis lawan terlihat terdekat dalam jangkauan!
      let fireAngle = currentAimAngle.current;
      const manualAimFresh = performance.now() - lastManualAimAt.current < 1400;
      if (!manualAimFresh) {
        let nearestDist = (currentWep.jarakMaksimal || 24) * 1.15;
        for (const p of networkManager.players.values()) {
          if (p.id === local.id || p.isDead || p.isShielded) continue;
          const d = Math.hypot(p.x - local.x, p.z - local.z);
          if (p.isHiddenInGrass) {
            const pPatch = isPointInGrassPatch(p.x, p.z);
            const localPatch = isPointInGrassPatch(local.x, local.z);
            // Lawan di rumput tidak bisa dikunci otomatis kecuali pemain lokal berada di semak rumput yang sama
            if (!localPatch || !pPatch || localPatch.id !== pPatch.id) {
              continue;
            }
          }
          if (d < nearestDist) {
            nearestDist = d;
            fireAngle = Math.atan2(p.x - local.x, p.z - local.z);
          }
        }
        currentAimAngle.current = fireAngle;
      }

      networkManager.sendInput(
        currentMove.current.x,
        currentMove.current.z,
        fireAngle,
        true
      );
      return true;
    }
    return false;
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      const fired = attackHeldRef.current ? handleAttack() : false;
      if (!fired) {
        networkManager.sendInput(
          currentMove.current.x,
          currentMove.current.z,
          currentAimAngle.current,
          false
        );
      }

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
  }, [handleAttack]);

  const handleAttackHoldStart = useCallback(() => {
    attackHeldRef.current = true;
    handleAttack();
  }, [handleAttack]);

  const handleAttackHoldEnd = useCallback(() => {
    attackHeldRef.current = false;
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
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              onClick={onExitToHome}
              className="flex-1 min-w-[120px] py-3 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl text-sm cursor-pointer"
            >
              Kembali
            </button>
            <button
              onClick={() => setRetryToken((t) => t + 1)}
              className="flex-1 min-w-[120px] py-3 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-sm cursor-pointer"
            >
              Coba Lagi
            </button>
            {roomMode === 'public' && (
              <button
                onClick={() => {
                  networkManager.joinOfflineBotArena({
                    deviceId: DEVICE_ID,
                    name: nickname,
                    characterId,
                    colorVariant,
                    selectedWeapon,
                    isPrivate: false,
                  });
                  setConnectError('');
                  setLocalPlayerId(networkManager.getLocalPlayerId());
                  setActiveRoomCode(networkManager.getRoomCode());
                  setIsOfflineMode(true);
                }}
                className="w-full py-2.5 bg-slate-800/90 hover:bg-slate-700 border border-slate-600 text-sky-300 font-bold rounded-xl text-xs cursor-pointer"
              >
                Main Mode Latihan Offline (vs Bot)
              </button>
            )}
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
        onPointerAim={handleManualAim}
        onCanvasAttackStart={handleAttackHoldStart}
        onCanvasAttackEnd={handleAttackHoldEnd}
      />

      <ArenaHUD
        localPlayer={localPlayer}
        players={players}
        roomCode={activeRoomCode}
        isOfflineMode={isOfflineMode}
        ping={ping}
        isWeakConnection={isWeak}
        networkStatus={netStatus}
        isSpectating={isSpectating}
        spectatePlayer={spectatePlayer}
        onPrevSpectate={handlePrevSpectate}
        onNextSpectate={handleNextSpectate}
        onMove={handleJoystickMove}
        onAim={handleManualAim}
        onAttack={handleAttack}
        onAttackHoldStart={handleAttackHoldStart}
        onAttackHoldEnd={handleAttackHoldEnd}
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
        onQuizAnswered={(correct) => {
          pendingDeltaRef.current.quizzesAdded += 1;
          if (correct) pendingDeltaRef.current.correctAnswersAdded += 1;
          scheduleCloudFlush();
        }}
      />

      <WeaponSwapModal
        isOpen={showSwapModal}
        onClose={() => setShowSwapModal(false)}
        currentWeapon={(localPlayer?.selectedWeapon as WeaponType) || 'bom'}
        onWeaponChanged={(newWeapon) => {
          activeWeaponRef.current = newWeapon;
          weaponDirtyRef.current = true;
          if (localPlayer) {
            localPlayer.selectedWeapon = newWeapon;
          }
          scheduleCloudFlush();
        }}
        onQuizAnswered={(correct) => {
          pendingDeltaRef.current.quizzesAdded += 1;
          if (correct) pendingDeltaRef.current.correctAnswersAdded += 1;
          scheduleCloudFlush();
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
