import React, { useState, useEffect } from 'react';
import {
  Heart,
  Trophy,
  Users,
  Wifi,
  Sparkles,
  RefreshCw,
  Volume2,
  VolumeX,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Smile,
  Copy,
  Check,
  LogOut,
  Trees,
  Eye,
} from 'lucide-react';
import { PlayerNetState, WeaponType } from '../../shared/types.ts';
import { WEAPONS } from '../../shared/weapons.ts';
import { VirtualJoystick } from './VirtualJoystick.tsx';
import { Minimap } from './Minimap.tsx';
import { FullscreenButton } from './FullscreenButton.tsx';
import { soundManager } from '../../services/audio.ts';
import { loadLocalSettings, saveLocalSettings } from '../../services/device.ts';
import { NetworkStatus } from '../../services/network.ts';
import { copyTextSafe } from '../../utils/clipboard.ts';

interface ArenaHUDProps {
  localPlayer?: PlayerNetState;
  players: PlayerNetState[];
  roomCode: string;
  isOfflineMode?: boolean;
  ping: number;
  isWeakConnection: boolean;
  networkStatus: NetworkStatus;
  isSpectating: boolean;
  spectatePlayer?: PlayerNetState;
  onPrevSpectate: () => void;
  onNextSpectate: () => void;
  onMove: (x: number, z: number) => void;
  onAim: (angle: number) => void;
  onAttack: () => void;
  onAttackHoldStart?: () => void;
  onAttackHoldEnd?: () => void;
  onOpenPotion: () => void;
  onOpenWeaponSwap: () => void;
  onSendEmoji: (emoji: string) => void;
  onExitToHome: () => void;
  attackCooldownRatio: number;
}

const EMOJI_LIST = ['😄', '👍', '😮', '🔥', '🛡️', '💔'];

export const ArenaHUD: React.FC<ArenaHUDProps> = ({
  localPlayer,
  players,
  roomCode,
  isOfflineMode = false,
  ping,
  isWeakConnection,
  networkStatus,
  isSpectating,
  spectatePlayer,
  onPrevSpectate,
  onNextSpectate,
  onMove,
  onAim,
  onAttack,
  onAttackHoldStart,
  onAttackHoldEnd,
  onOpenPotion,
  onOpenWeaponSwap,
  onSendEmoji,
  onExitToHome,
  attackCooldownRatio,
}) => {
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [settings, setSettings] = useState(loadLocalSettings());
  const [isCompactScreen, setIsCompactScreen] = useState(
    () => typeof window !== 'undefined' && (window.innerWidth < 640 || window.innerHeight < 460)
  );

  useEffect(() => {
    const onResize = () => {
      setIsCompactScreen(window.innerWidth < 640 || window.innerHeight < 460);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // State Twin-Stick Tombol SERANG (Tap = lempar cepat, Geser = bidik 360° sambil jalan!)
  const attackStickRef = React.useRef<HTMLButtonElement>(null);
  const attackPointerIdRef = React.useRef<number | null>(null);
  const attackDragActiveRef = React.useRef(false);
  const [attackDragOffset, setAttackDragOffset] = useState({ x: 0, y: 0 });
  const [isAimDragging, setIsAimDragging] = useState(false);

  useEffect(() => {
    const keys: Record<string, boolean> = {};

    const handleKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      keys[k] = true;
      if (e.code === 'Space' || k === 'j') {
        e.preventDefault();
        if (!e.repeat) {
          onAttackHoldStart?.();
          onAttack();
        }
      }
      updateKeyboardMove();
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      keys[k] = false;
      if (e.code === 'Space' || k === 'j') {
        onAttackHoldEnd?.();
      }
      updateKeyboardMove();
    };

    const handleWindowBlur = () => {
      Object.keys(keys).forEach((k) => {
        keys[k] = false;
      });
      onMove(0, 0);
      onAttackHoldEnd?.();
    };

    const updateKeyboardMove = () => {
      let x = 0;
      let z = 0;
      if (keys['w'] || keys['arrowup']) z -= 1;
      if (keys['s'] || keys['arrowdown']) z += 1;
      if (keys['a'] || keys['arrowleft']) x -= 1;
      if (keys['d'] || keys['arrowright']) x += 1;

      const mag = Math.hypot(x, z);
      if (mag > 0) {
        onMove(x / mag, z / mag);
      } else {
        onMove(0, 0);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [onMove, onAttack, onAttackHoldStart, onAttackHoldEnd]);

  const toggleSound = () => {
    const nextSound = !settings.soundEnabled;
    const updated = { ...settings, soundEnabled: nextSound };
    setSettings(updated);
    saveLocalSettings(updated);
    soundManager.updateSettings(nextSound, updated.musicEnabled, updated.soundVolume, updated.musicVolume);
  };

  const handleCopyRoomCode = async () => {
    if (!roomCode || roomCode === 'PUBLIK') return;
    const ok = await copyTextSafe(roomCode);
    if (ok) {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    }
  };

  const weapon = localPlayer ? WEAPONS[localPlayer.selectedWeapon as WeaponType] || WEAPONS.bom : WEAPONS.bom;
  const isAttackReady = attackCooldownRatio <= 0;
  const hpPercent = localPlayer ? Math.max(0, Math.min(100, (localPlayer.hp / localPlayer.maxHp) * 100)) : 100;

  const sortedClassroomPlayers = React.useMemo(() => {
    return [...players].sort((a, b) => b.kills - a.kills || b.hp - a.hp);
  }, [players]);

  const topPlayers = sortedClassroomPlayers.slice(0, 7);
  const myRank = localPlayer
    ? sortedClassroomPlayers.findIndex((p) => p.id === localPlayer.id) + 1
    : 1;
  const isPublicRoom =
    !roomCode || roomCode === 'PUBLIK' || roomCode === 'OFFLINE' || roomCode.startsWith('PUB_');
  const isPrivateRoom = Boolean(roomCode && !isPublicRoom);
  const humanCount = players.filter((p) => !p.isBot).length;

  return (
    <div className="absolute inset-0 pointer-events-none z-20 flex flex-col justify-between pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] sm:p-4 select-none overflow-hidden">
      {/* 1. BARIS ATAS: STATUS PEMAIN, KODE ROOM + FULLSCREEN, & MINIMAP */}
      <div className="flex items-start justify-between w-full gap-2">
        {/* Pojok Kiri Atas: Nyawa, Bar HP, Nama */}
        <div className="pointer-events-auto flex flex-col gap-2">
          <div className="flex items-center gap-2.5 bg-slate-950/85 p-2.5 md:p-3 rounded-2xl border-2 border-white/20 shadow-xl">
            <div className="flex flex-col">
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-sm md:text-base text-white truncate max-w-[115px] md:max-w-[160px]">
                  {localPlayer?.name || 'Jagoan'}
                </span>
                <span className="text-sm" title={weapon.nama}>
                  {weapon.ikon}
                </span>
              </div>

              <div className="flex items-center gap-1.5 my-1">
                {[0, 1].map((idx) => {
                  const hasLife = (localPlayer?.lives ?? 2) > idx;
                  return (
                    <Heart
                      key={idx}
                      className={`w-5 h-5 transition-transform ${
                        hasLife
                          ? 'text-rose-500 fill-rose-500 scale-105 drop-shadow-[0_0_6px_rgba(244,63,94,0.7)]'
                          : 'text-slate-600 fill-slate-800 opacity-60'
                      }`}
                    />
                  );
                })}
                <span className="text-xs font-bold text-amber-400 ml-1">
                  {localPlayer?.lives ?? 2}/2 Nyawa
                </span>
              </div>

              <div className="w-32 md:w-44 h-3 bg-slate-800 rounded-full overflow-hidden border border-slate-700 relative">
                <div
                  className={`h-full transition-all duration-200 ${
                    hpPercent > 50
                      ? 'bg-gradient-to-r from-emerald-500 to-green-400'
                      : hpPercent > 25
                      ? 'bg-gradient-to-r from-amber-500 to-yellow-400'
                      : 'bg-gradient-to-r from-rose-600 to-red-500'
                  }`}
                  style={{ width: `${hpPercent}%` }}
                />
                <span className="absolute inset-0 flex items-center justify-center text-[9px] font-black text-white drop-shadow">
                  {localPlayer?.hp ?? 100} / 100 HP
                </span>
              </div>
            </div>
          </div>

          {/* Indikator Kebal 2 Detik Setelah Gerak */}
          {localPlayer?.isShielded && !isSpectating && (
            <div className="inline-flex items-center gap-1.5 bg-sky-950/90 border-2 border-sky-400 text-sky-200 px-3 py-1.5 rounded-xl text-xs font-extrabold shadow-lg">
              <span>🛡️</span>
              <span>
                {localPlayer.shieldActivated
                  ? `Kebal ${Math.max(0.1, localPlayer.shieldTimer).toFixed(1)}d`
                  : 'Kebal 2d (mulai saat gerak)'}
              </span>
            </div>
          )}

          {/* Indikator Efek Status (Lumpur Hisap / Terbakar / Beku) */}
          {localPlayer && localPlayer.statusEffect !== 'none' && !isSpectating && (
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold shadow-lg border-2 ${
                localPlayer.statusEffect === 'frozen'
                  ? 'bg-cyan-950/90 border-cyan-400 text-cyan-200'
                  : localPlayer.statusEffect === 'burning'
                  ? 'bg-orange-950/90 border-orange-400 text-orange-200'
                  : 'bg-amber-950/90 border-amber-600 text-amber-200'
              }`}
            >
              <span>
                {localPlayer.statusEffect === 'frozen'
                  ? '❄️ Membeku!'
                  : localPlayer.statusEffect === 'burning'
                  ? '🔥 Terbakar (hingga 20 HP)'
                  : '🫧 Terkena Lumpur Hisap!'}
              </span>
            </div>
          )}

          {/* Indikator Stealth Bersembunyi di Rumput */}
          {localPlayer?.isHiddenInGrass && !isSpectating && (
            <div className="inline-flex items-center gap-1.5 bg-emerald-900/90 border-2 border-emerald-400 text-emerald-200 px-3 py-1.5 rounded-xl text-xs font-extrabold shadow-lg animate-pulse">
              <Trees className="w-4 h-4 text-emerald-300" />
              <span>Bersembunyi di Rumput!</span>
            </div>
          )}

          {/* Banner Koneksi Reconnecting (Pemain tetap bebas jalan!) */}
          {networkStatus === 'reconnecting' && (
            <div className="inline-flex items-center gap-1.5 bg-amber-950/90 border-2 border-amber-400 text-amber-200 px-3 py-1.5 rounded-xl text-[11px] font-extrabold shadow-lg">
              <span>📡 Menyambungkan ulang — kamu tetap bebas berjalan!</span>
            </div>
          )}
        </div>

        {/* Tengah Atas: Kode Room Badge + Tombol Layar Penuh + Tombol Keluar */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5">
          <div className="flex items-center gap-1.5 bg-slate-950/90 px-3 py-2 rounded-xl border border-white/20 shadow-lg min-h-[40px]">
            {isPrivateRoom ? (
              <>
                <span className="text-[11px] font-bold text-amber-300 hidden sm:inline">KODE:</span>
                <span className="font-mono font-black text-xs sm:text-sm tracking-widest text-white">
                  {roomCode}
                </span>
                <button
                  onClick={handleCopyRoomCode}
                  className="p-1 bg-slate-800 hover:bg-slate-700 rounded-lg text-amber-300 cursor-pointer"
                  title="Salin Kode Room"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </>
            ) : isOfflineMode ? (
              <span className="text-xs font-extrabold text-amber-300">🤖 LATIHAN OFFLINE</span>
            ) : (
              <span className="text-xs font-extrabold text-sky-300">
                🌍 {roomCode && roomCode.startsWith('PUB_') ? `PUBLIK (${roomCode})` : 'ARENA PUBLIK'}
              </span>
            )}
            <button
              onClick={onExitToHome}
              className="ml-1 p-1.5 bg-slate-800 hover:bg-rose-600/80 rounded-lg text-slate-300 hover:text-white transition-colors cursor-pointer"
              title="Kembali ke Dashboard"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>

          <FullscreenButton variant="dark" compact />
        </div>

        {/* Pojok Kanan Atas: Ping, Player Count, Sound, & Minimap */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="flex items-center gap-1.5">
            <div
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-black border ${
                isWeakConnection
                  ? 'bg-rose-950/85 border-rose-500 text-rose-300 animate-pulse'
                  : ping < 100
                  ? 'bg-slate-950/85 border-emerald-500/60 text-emerald-400'
                  : 'bg-slate-950/85 border-amber-500/60 text-amber-300'
              }`}
            >
              <Wifi className="w-3.5 h-3.5" />
              <span>{ping}ms</span>
              {isWeakConnection && <span className="text-[10px] ml-0.5">Lemah</span>}
            </div>

            <div className="flex items-center gap-1 bg-slate-950/85 px-2.5 py-1.5 rounded-xl text-xs font-bold text-slate-200 border border-white/20">
              <Users className="w-3.5 h-3.5 text-sky-400" />
              <span>{players.length}</span>
            </div>

            <button
              onClick={toggleSound}
              className="p-2 bg-slate-950/85 border border-white/20 rounded-xl text-slate-300 hover:text-white transition-colors cursor-pointer"
              aria-label="Suara"
            >
              {settings.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
          </div>

          <Minimap
            players={players}
            localPlayerId={localPlayer?.id || ''}
            size={isCompactScreen ? 86 : 118}
            isSpectating={isSpectating}
          />

          <button
            onClick={() => setShowLeaderboard(!showLeaderboard)}
            className="flex items-center gap-1.5 text-[11px] font-black text-amber-300 bg-slate-950/90 px-2.5 py-1.5 rounded-xl border border-amber-400/50 cursor-pointer shadow-lg hover:bg-slate-900 transition-colors"
            title="Buka Klasemen Kelas"
          >
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
            <span>#{myRank > 0 ? myRank : 1} / {players.length}</span>
            {showLeaderboard ? <ChevronUp className="w-3 h-3 text-amber-300" /> : <ChevronDown className="w-3 h-3 text-amber-300" />}
          </button>

          {showLeaderboard && (
            <div className="w-56 bg-slate-950/95 border-2 border-amber-400/60 p-2.5 rounded-2xl shadow-2xl flex flex-col gap-1.5 text-xs animate-in fade-in slide-in-from-top duration-200">
              <div className="flex justify-between items-center border-b border-slate-800 pb-1">
                <span className="font-black text-amber-400 text-[11px] tracking-wide">
                  🏆 KLASEMEN KELAS
                </span>
                <span className="text-[10px] text-slate-400 font-bold">
                  {humanCount} Asli{players.length > humanCount ? ` • ${players.length - humanCount} Bot` : ''}
                </span>
              </div>
              <div className="flex flex-col gap-1 max-h-48 overflow-y-auto pr-1">
                {topPlayers.map((p, idx) => {
                  const isMe = p.id === localPlayer?.id;
                  const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}.`;
                  return (
                    <div
                      key={p.id}
                      className={`flex justify-between items-center px-2 py-1 rounded-lg text-[11px] ${
                        isMe
                          ? 'bg-amber-500/25 border border-amber-400/60 font-black text-amber-200 shadow-sm'
                          : 'text-slate-200 hover:bg-white/5'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 truncate max-w-[130px]">
                        <span className="w-4 text-center">{medal}</span>
                        <span className="truncate">{p.name}</span>
                        {isMe && <span className="text-[9px] text-amber-400 font-black">(Kamu)</span>}
                      </div>
                      <span className="font-mono font-bold text-amber-300 shrink-0">
                        {p.kills} ⚔️
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 2. AREA TENGAH: EMOJI QUICK WHEEL */}
      {showEmojiPicker && !isSpectating && (
        <div className="pointer-events-auto self-center bg-slate-950/90 p-2 rounded-2xl border-2 border-amber-400 shadow-2xl flex gap-2">
          {EMOJI_LIST.map((emoji) => (
            <button
              key={emoji}
              onClick={() => {
                onSendEmoji(emoji);
                setShowEmojiPicker(false);
              }}
              className="text-2xl p-2 hover:bg-slate-800 rounded-xl transition-transform active:scale-125 cursor-pointer"
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {/* 3. BARIS BAWAH: MODE MENONTON (JIKA MATI) ATAU JOYSTICK & SERANG */}
      {isSpectating ? (
        <div className="pointer-events-auto w-full flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-950/90 border-2 border-sky-400/70 rounded-2xl p-3 sm:px-5 shadow-2xl mb-1">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-sky-500/20 border border-sky-400/50">
              <Eye className="w-5 h-5 text-sky-400" />
            </div>
            <div>
              <span className="text-[11px] font-extrabold text-sky-300 uppercase tracking-wider block">
                Mode Menonton Arena
              </span>
              <span className="text-sm font-black text-white">
                {spectatePlayer ? `Menonton: ${spectatePlayer.name}` : 'Menyaksikan Pertandingan'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              onClick={onPrevSpectate}
              className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl border border-slate-700 inline-flex items-center gap-1 cursor-pointer active:scale-95"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Sebelumnya</span>
            </button>

            <button
              onClick={onNextSpectate}
              className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl border border-slate-700 inline-flex items-center gap-1 cursor-pointer active:scale-95"
            >
              <span>Berikutnya</span>
              <ChevronRight className="w-4 h-4" />
            </button>

            <button
              onClick={onOpenPotion}
              className="px-4 py-2.5 bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-600 hover:to-amber-600 text-white font-black text-xs sm:text-sm rounded-xl shadow-lg border-2 border-white/30 active:scale-95 transition-transform inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>Cari Tambahan Nyawa (Kuis IPA)</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-end justify-between w-full pointer-events-none pb-1">
          <div className="pointer-events-auto">
            <VirtualJoystick onMove={onMove} size={isCompactScreen ? 96 : 115} />
          </div>

          <div className="pointer-events-auto flex flex-col items-end gap-2.5">
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                className="p-2.5 bg-slate-900/90 hover:bg-slate-800 text-amber-300 rounded-2xl border-2 border-amber-400/60 shadow-lg active:scale-95 transition-transform flex items-center justify-center cursor-pointer"
                title="Ekspresi Emoji"
              >
                <Smile className="w-5 h-5" />
              </button>

              <button
                onClick={onOpenPotion}
                className="px-3.5 py-2 bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-600 hover:to-amber-600 text-white font-extrabold text-xs rounded-2xl shadow-lg border-2 border-white/30 active:scale-95 transition-transform flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Isi Potion</span>
              </button>

              <button
                onClick={onOpenWeaponSwap}
                className="px-3 py-2 bg-slate-900/90 hover:bg-slate-800 text-sky-300 font-extrabold text-xs rounded-2xl border-2 border-sky-400/60 shadow-lg active:scale-95 transition-transform flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Ganti Senjata</span>
              </button>
            </div>

            <div className="relative flex flex-col items-end gap-1.5">
              <div className="relative">
                <button
                  ref={attackStickRef}
                  disabled={(localPlayer?.lives ?? 0) <= 0 || localPlayer?.statusEffect === 'frozen'}
                  onPointerDown={(e) => {
                    if ((localPlayer?.lives ?? 0) <= 0 || localPlayer?.statusEffect === 'frozen') return;
                    e.stopPropagation();
                    attackPointerIdRef.current = e.pointerId;
                    attackDragActiveRef.current = false;
                    setIsAimDragging(false);
                    setAttackDragOffset({ x: 0, y: 0 });
                    e.currentTarget.focus?.();
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // Abaikan bila pointer capture tidak didukung browser
                    }
                  }}
                  onPointerMove={(e) => {
                    if (attackPointerIdRef.current !== e.pointerId || !attackStickRef.current) return;
                    e.stopPropagation();
                    const rect = attackStickRef.current.getBoundingClientRect();
                    const cx = rect.left + rect.width / 2;
                    const cy = rect.top + rect.height / 2;
                    const dx = e.clientX - cx;
                    const dy = e.clientY - cy;
                    const dist = Math.hypot(dx, dy);

                    if (dist > 10) {
                      attackDragActiveRef.current = true;
                      setIsAimDragging(true);
                      const maxR = 32;
                      const clamped = Math.min(dist, maxR);
                      const angle = Math.atan2(dx, dy);
                      setAttackDragOffset({
                        x: (dx / dist) * clamped,
                        y: (dy / dist) * clamped,
                      });
                      onAim(angle);
                    }
                  }}
                  onPointerUp={(e) => {
                    if (attackPointerIdRef.current !== e.pointerId) return;
                    e.stopPropagation();
                    attackPointerIdRef.current = null;
                    setIsAimDragging(false);
                    setAttackDragOffset({ x: 0, y: 0 });
                    if (isAttackReady && (localPlayer?.lives ?? 0) > 0 && localPlayer?.statusEffect !== 'frozen') {
                      onAttack();
                    }
                    attackDragActiveRef.current = false;
                  }}
                  onPointerCancel={(e) => {
                    if (attackPointerIdRef.current !== e.pointerId) return;
                    attackPointerIdRef.current = null;
                    attackDragActiveRef.current = false;
                    setIsAimDragging(false);
                    setAttackDragOffset({ x: 0, y: 0 });
                  }}
                  className={`w-20 h-20 md:w-24 md:h-24 rounded-full border-4 flex flex-col items-center justify-center shadow-2xl transition-transform touch-none select-none cursor-pointer relative ${
                    isAttackReady && (localPlayer?.lives ?? 0) > 0 && localPlayer?.statusEffect !== 'frozen'
                      ? 'bg-gradient-to-tr from-orange-500 to-amber-400 border-white text-white hover:brightness-110 shadow-orange-500/40'
                      : 'bg-slate-800 border-slate-600 text-slate-400 cursor-not-allowed opacity-75'
                  } ${isAimDragging ? 'ring-4 ring-yellow-300/80 scale-105' : 'active:scale-90'}`}
                  title="Ketuk untuk lempar cepat, atau geser untuk membidik sambil berlari!"
                >
                  <div
                    className="flex flex-col items-center justify-center pointer-events-none transition-transform duration-75"
                    style={{
                      transform: `translate(${attackDragOffset.x}px, ${attackDragOffset.y}px)`,
                    }}
                  >
                    <span className="text-2xl md:text-3xl">{weapon.ikon}</span>
                    <span className="text-[11px] md:text-xs font-black tracking-wider uppercase mt-0.5">
                      {isAimDragging ? 'BIDIK' : 'SERANG'}
                    </span>
                  </div>
                </button>

                {!isAttackReady && (
                  <div className="absolute inset-0 rounded-full border-4 border-slate-900 bg-slate-950/60 pointer-events-none flex items-center justify-center text-xs font-mono font-black text-amber-400">
                    <span>{Math.ceil(attackCooldownRatio * weapon.cooldown * 10) / 10}s</span>
                  </div>
                )}
              </div>
              <span className="hidden sm:inline-block text-[10px] font-bold text-white/85 bg-slate-950/75 px-2 py-0.5 rounded-lg border border-white/15">
                WASD Gerak • Klik/Spasi/Geser = Bidik &amp; Serang
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
