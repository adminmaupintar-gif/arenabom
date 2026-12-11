import React, { useState } from 'react';
import {
  Volume2,
  VolumeX,
  Music,
  Shield,
  Sparkles,
  Globe,
  Crown,
  KeyRound,
  Copy,
  Check,
  Loader2,
  ArrowRight,
  Users,
  BookOpen,
  Trophy,
  LogIn,
  LogOut,
  RefreshCw,
  X,
  Cloud,
  Link2,
} from 'lucide-react';
import { sanitizeNickname } from '../../utils/filter.ts';
import { copyTextSafe } from '../../utils/clipboard.ts';
import { soundManager } from '../../services/audio.ts';
import { loadLocalSettings, saveLocalSettings } from '../../services/device.ts';
import { networkManager } from '../../services/network.ts';
import { RoomMode } from '../../shared/types.ts';
import { WEAPONS } from '../../shared/weapons.ts';
import { useFirebase } from '../../contexts/FirebaseContext.tsx';
import { FullscreenButton } from './FullscreenButton.tsx';

export interface HomeStartPayload {
  nickname: string;
  mode: RoomMode;
  roomId?: string;
  roomCode?: string;
}

interface HomeScreenProps {
  onStart: (payload: HomeStartPayload) => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({ onStart }) => {
  const {
    authReady,
    user,
    profile,
    leaderboard,
    loadingAuth,
    loadingLeaderboard,
    authError,
    signInWithGoogle,
    signOutUser,
    refreshLeaderboard,
  } = useFirebase();

  const [nickname, setNickname] = useState('Budi Pintar');
  const [hasEditedNickname, setHasEditedNickname] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [activeTab, setActiveTab] = useState<RoomMode>('public');
  const [errorMsg, setErrorMsg] = useState('');
  const [settings, setSettings] = useState(loadLocalSettings());

  React.useEffect(() => {
    if (profile?.nickname && !hasEditedNickname) {
      setNickname(profile.nickname);
    }
  }, [profile?.nickname, hasEditedNickname]);

  // State untuk Host (Buat Kode Unik)
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [createdRoom, setCreatedRoom] = useState<{
    roomCode: string;
    roomId: string;
    isLocalMode?: boolean;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // State untuk Join (Gabung dengan Kode Unik)
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [checkingCode, setCheckingCode] = useState(false);
  const [verifiedRoom, setVerifiedRoom] = useState<{
    roomCode: string;
    roomId: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    isLocalMode?: boolean;
  } | null>(null);

  // Deteksi otomatis link undangan ?room=KODE dari URL di semua browser/HP
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      const roomParam = params.get('room');
      if (roomParam) {
        const cleanedCode = roomParam.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
        if (cleanedCode.length >= 4) {
          setActiveTab('join');
          setJoinCodeInput(cleanedCode);
          setCheckingCode(true);
          networkManager.lookupRoomByCode(cleanedCode).then((res) => {
            setCheckingCode(false);
            if (res.exists && res.roomId && res.roomCode) {
              setVerifiedRoom({
                roomCode: res.roomCode,
                roomId: res.roomId,
                hostName: res.hostName || 'Host',
                playerCount: res.playerCount ?? 1,
                maxPlayers: res.maxPlayers ?? 20,
                isLocalMode: res.isLocalMode,
              });
            }
          });
        }
      }
    } catch {
      // Abaikan jika URLSearchParams gagal
    }
  }, []);

  const validateNickname = (): string | null => {
    const cleaned = sanitizeNickname(nickname);
    if (!cleaned) {
      setErrorMsg('Tulis nama panggilanmu dulu ya!');
      return null;
    }
    return cleaned;
  };

  const handleStartPublic = () => {
    const cleaned = validateNickname();
    if (!cleaned) return;
    soundManager.playCorrectFanfare();
    onStart({ nickname: cleaned, mode: 'public' });
  };

  const handleCreateRoomCode = async () => {
    const cleaned = validateNickname();
    if (!cleaned) return;
    setErrorMsg('');
    setCreatingRoom(true);
    const res = await networkManager.createPrivateRoom(cleaned);
    setCreatingRoom(false);

    if (!res.ok || !res.roomCode || !res.roomId) {
      setErrorMsg(res.error || 'Gagal membuat kode room.');
      return;
    }

    soundManager.playCorrectFanfare();
    setCreatedRoom({
      roomCode: res.roomCode,
      roomId: res.roomId,
      isLocalMode: res.isLocalMode,
    });
  };

  const handleCopyCode = async () => {
    if (!createdRoom?.roomCode) return;
    const ok = await copyTextSafe(createdRoom.roomCode);
    if (ok) {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!createdRoom?.roomCode || typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.set('room', createdRoom.roomCode);
    const ok = await copyTextSafe(url.toString());
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    }
  };

  const handleEnterAsHost = async () => {
    const cleaned = validateNickname();
    if (!cleaned) return;

    if (createdRoom) {
      soundManager.playCorrectFanfare();
      onStart({
        nickname: cleaned,
        mode: 'host',
        roomId: createdRoom.roomId,
        roomCode: createdRoom.roomCode,
      });
      return;
    }

    setCreatingRoom(true);
    const res = await networkManager.createPrivateRoom(cleaned);
    setCreatingRoom(false);
    if (!res.ok || !res.roomCode || !res.roomId) {
      setErrorMsg(res.error || 'Gagal membuat room.');
      return;
    }
    soundManager.playCorrectFanfare();
    onStart({
      nickname: cleaned,
      mode: 'host',
      roomId: res.roomId,
      roomCode: res.roomCode,
    });
  };

  const handleLookupAndVerifyCode = async () => {
    const cleaned = validateNickname();
    if (!cleaned) return;

    const code = joinCodeInput.trim().toUpperCase();
    if (code.length < 4) {
      setErrorMsg('Masukkan 6 karakter kode room dari temanmu!');
      return;
    }

    setErrorMsg('');
    setCheckingCode(true);
    const res = await networkManager.lookupRoomByCode(code);
    setCheckingCode(false);

    if (!res.exists || !res.roomId || !res.roomCode) {
      setVerifiedRoom(null);
      setErrorMsg(res.error || 'Kode room tidak ditemukan.');
      return;
    }

    soundManager.playCorrectFanfare();
    setVerifiedRoom({
      roomCode: res.roomCode,
      roomId: res.roomId,
      hostName: res.hostName || 'Host',
      playerCount: res.playerCount ?? 0,
      maxPlayers: res.maxPlayers ?? 20,
      isLocalMode: res.isLocalMode,
    });
  };

  const handleConfirmJoinByCode = () => {
    const cleaned = validateNickname();
    if (!cleaned || !verifiedRoom) return;
    soundManager.playCorrectFanfare();
    onStart({
      nickname: cleaned,
      mode: 'join',
      roomId: verifiedRoom.roomId,
      roomCode: verifiedRoom.roomCode,
    });
  };

  const toggleSound = () => {
    const newSound = !settings.soundEnabled;
    const updated = { ...settings, soundEnabled: newSound };
    setSettings(updated);
    saveLocalSettings(updated);
    soundManager.updateSettings(newSound, updated.musicEnabled, updated.soundVolume, updated.musicVolume);
  };

  const toggleMusic = () => {
    const newMusic = !settings.musicEnabled;
    const updated = { ...settings, musicEnabled: newMusic };
    setSettings(updated);
    saveLocalSettings(updated);
    soundManager.updateSettings(updated.soundEnabled, newMusic, updated.soundVolume, updated.musicVolume);
  };

  const setQuality = (q: 'low' | 'medium' | 'high') => {
    const updated = { ...settings, graphicsQuality: q };
    setSettings(updated);
    saveLocalSettings(updated);
  };

  return (
    <div className="w-full h-full bg-gradient-to-b from-sky-500 via-sky-300 to-emerald-400 relative overflow-y-auto overflow-x-hidden select-none">
      <div className="min-h-full w-full flex flex-col items-center justify-between p-3 sm:p-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {/* Baris Atas: Badge Ramah Anak + Menu Layar Penuh + Kontrol Audio */}
        <div className="w-full flex flex-wrap justify-between items-center gap-2 max-w-4xl shrink-0">
          <div className="flex items-center gap-2 bg-white/90 px-3 py-2 rounded-xl border border-white/80 shadow-sm text-xs font-extrabold text-slate-800">
            <Shield className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Ramah Anak & Tanpa Iklan</span>
          </div>

        <div className="flex flex-wrap items-center gap-2">
          {authReady && (
            user ? (
              <div className="flex items-center gap-1.5 bg-white/95 px-2.5 py-1.5 rounded-xl border border-white shadow-sm">
                <Cloud className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="text-[11px] font-extrabold text-slate-800 max-w-[110px] truncate">
                  {profile?.nickname || user.displayName || 'Akun Google'}
                </span>
                <button
                  onClick={() => {
                    setShowLeaderboard(true);
                    void refreshLeaderboard();
                  }}
                  className="px-2 py-1 bg-amber-400 hover:bg-amber-500 text-amber-950 rounded-lg text-[11px] font-black flex items-center gap-1 cursor-pointer transition-colors"
                  title="Papan Skor Global"
                >
                  <Trophy className="w-3 h-3" />
                  <span>Peringkat</span>
                </button>
                <button
                  onClick={() => void signOutUser()}
                  className="p-1.5 bg-slate-100 hover:bg-rose-100 text-slate-600 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                  title="Keluar Akun Google"
                  aria-label="Keluar Akun Google"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => void signInWithGoogle()}
                disabled={loadingAuth}
                className="flex items-center gap-1.5 bg-white/95 hover:bg-white px-3 py-2 rounded-xl border border-white shadow-sm text-xs font-extrabold text-slate-800 cursor-pointer active:scale-95 transition-transform disabled:opacity-60"
                title="Masuk Google untuk simpan progres & ikut papan skor global"
              >
                {loadingAuth ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-600" />
                ) : (
                  <LogIn className="w-3.5 h-3.5 text-sky-600" />
                )}
                <span>Masuk Google</span>
              </button>
            )
          )}

          <FullscreenButton variant="light" />

          <div className="flex items-center gap-1.5 bg-white/90 p-1 rounded-xl border border-white/80 shadow-sm">
            <button
              onClick={toggleSound}
              className={`p-2 rounded-lg transition-transform active:scale-90 cursor-pointer ${
                settings.soundEnabled ? 'bg-sky-500 text-white' : 'bg-slate-200 text-slate-500'
              }`}
              title="Suara Efek"
              aria-label="Suara Efek"
            >
              {settings.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              onClick={toggleMusic}
              className={`p-2 rounded-lg transition-transform active:scale-90 cursor-pointer ${
                settings.musicEnabled ? 'bg-indigo-500 text-white' : 'bg-slate-200 text-slate-500'
              }`}
              title="Musik Latar"
              aria-label="Musik Latar"
            >
              <Music className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Konten Utama Dashboard Tengah */}
      <div className="flex flex-col items-center text-center my-auto max-w-xl w-full py-2">
        {/* Logo MauPintar & Judul */}
        <div className="relative mb-2 flex flex-col items-center">
          <img
            src="/assets/aistudio/logo_maupintar_282e2273.png"
            alt="Logo MauPintar"
            className="w-18 h-18 sm:w-22 sm:h-22 object-contain drop-shadow-lg"
            referrerPolicy="no-referrer"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = '/logo_maupintar_282e2273.png';
            }}
          />
          <div className="flex flex-wrap items-center justify-center gap-1.5 mt-1">
            <span className="inline-flex items-center gap-1 bg-amber-400 text-amber-950 font-black text-[11px] px-2.5 py-0.5 rounded-lg shadow-sm">
              <Sparkles className="w-3.5 h-3.5" />
              <span>PETUALANGAN 3D HD</span>
            </span>
            <span className="inline-flex items-center gap-1 bg-indigo-900/90 text-sky-200 font-extrabold text-[11px] px-2.5 py-0.5 rounded-lg shadow-sm border border-sky-400/40">
              <BookOpen className="w-3.5 h-3.5 text-amber-300" />
              <span>KUIS IPA: GAYA & USAHA</span>
            </span>
          </div>
        </div>

        <h1 className="text-2xl sm:text-3xl md:text-4xl font-black tracking-tight text-white drop-shadow-[0_3px_4px_rgba(15,23,42,0.45)]">
          ARENA LEMPAR SENJATA 3D
        </h1>
        <p className="text-slate-900 font-bold text-xs sm:text-sm mt-1 max-w-md">
          Jelajahi jalan berkelok, bersembunyi di rumput tinggi, dan taklukkan kuis IPA Bab Gaya & Usaha!
        </p>

        {/* Kartu Dashboard Utama */}
        <div className="w-full mt-3.5 bg-white/95 p-4 sm:p-5 rounded-3xl shadow-2xl border-4 border-white">
          {/* Input Nama Panggilan */}
          <div className="text-left">
            <label className="block text-slate-700 font-extrabold text-xs sm:text-sm mb-1">
              Nama Panggilanmu di Arena:
            </label>
            <input
              type="text"
              maxLength={12}
              value={nickname}
              onChange={(e) => {
                setNickname(e.target.value);
                setHasEditedNickname(true);
                setErrorMsg('');
              }}
              placeholder="Ketik nama (maks 12 huruf)..."
              className="w-full px-4 py-2.5 text-base sm:text-lg font-bold text-slate-800 bg-sky-50 border-2 border-sky-300 rounded-2xl focus:outline-none focus:border-sky-500 focus:bg-white transition-colors"
            />
          </div>

          {/* Ringkasan Progres Cloud jika sudah login Google */}
          {user && profile && (
            <div className="mt-3 bg-emerald-50 border border-emerald-200 rounded-2xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-emerald-950">
              <div className="flex items-center gap-2">
                <Cloud className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Simpan Cloud Aktif:</span>
              </div>
              <div className="flex items-center gap-3">
                <span>⚔️ {profile.kills} Kill</span>
                <span>🧠 {profile.correctAnswersCount} IPA Benar</span>
                <span>🎮 {profile.matchesPlayed} Main</span>
              </div>
            </div>
          )}

          {authError && (
            <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5 text-[11px] font-bold mt-2 text-left">
              {authError}
            </p>
          )}

          {/* 3 Tab Mode Bermain */}
          <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1.5 rounded-2xl mt-3.5">
            <button
              onClick={() => {
                setActiveTab('public');
                setErrorMsg('');
              }}
              className={`py-2 px-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'public'
                  ? 'bg-sky-500 text-white shadow'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span>Arena Publik</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('host');
                setErrorMsg('');
              }}
              className={`py-2 px-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'host'
                  ? 'bg-amber-500 text-white shadow'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Crown className="w-3.5 h-3.5 shrink-0" />
              <span>Buat Room</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('join');
                setErrorMsg('');
              }}
              className={`py-2 px-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'join'
                  ? 'bg-emerald-500 text-white shadow'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              <span>Gabung Kode</span>
            </button>
          </div>

          {errorMsg && (
            <p className="text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 text-xs font-bold mt-3 text-left">
              {errorMsg}
            </p>
          )}

          {/* Konten Tab: ARENA PUBLIK */}
          {activeTab === 'public' && (
            <div className="mt-3.5 space-y-3 text-left">
              <div className="bg-sky-50 border border-sky-200 rounded-2xl p-3 text-xs text-slate-700 font-semibold">
                Langsung masuk ke arena jalan berkelok terbuka dan beradu strategi bersama pemain lain & bot pintar!
              </div>
              <button
                onClick={handleStartPublic}
                className="w-full py-3.5 px-6 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500 hover:from-amber-600 hover:to-orange-600 text-white font-black text-lg rounded-2xl shadow-lg shadow-orange-500/30 active:scale-95 transition-transform flex items-center justify-center gap-2 border-b-4 border-orange-700 cursor-pointer"
              >
                <span>⚔️ MAIN DI ARENA PUBLIK</span>
              </button>
            </div>
          )}

          {/* Konten Tab: BUAT ROOM (HOST) */}
          {activeTab === 'host' && (
            <div className="mt-3.5 space-y-3 text-left">
              {!createdRoom ? (
                <>
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-xs text-amber-950 font-medium">
                    Buat ruangan privat sebagai <strong>Host</strong>! Kamu akan mendapat kode unik 6 huruf untuk dibagikan ke teman-temanmu.
                  </div>
                  <button
                    onClick={handleCreateRoomCode}
                    disabled={creatingRoom}
                    className="w-full py-3.5 px-5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-black text-base rounded-2xl shadow-lg active:scale-95 transition-transform flex items-center justify-center gap-2 border-b-4 border-orange-700 cursor-pointer disabled:opacity-60"
                  >
                    {creatingRoom ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        <span>Membuat Kode Room...</span>
                      </>
                    ) : (
                      <>
                        <Crown className="w-5 h-5" />
                        <span>🔑 BUAT KODE ROOM UNIK</span>
                      </>
                    )}
                  </button>
                </>
              ) : (
                <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-amber-900">
                      KODE ROOM KAMU SIAP!
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={handleCopyCode}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-amber-300 rounded-lg text-xs font-bold text-amber-800 hover:bg-amber-100 cursor-pointer"
                      >
                        {copiedCode ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="text-emerald-700">Tersalin!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Salin Kode</span>
                          </>
                        )}
                      </button>
                      <button
                        onClick={handleCopyInviteLink}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-sky-300 rounded-lg text-xs font-bold text-sky-800 hover:bg-sky-50 cursor-pointer"
                      >
                        {copiedLink ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="text-emerald-700">Link Tersalin!</span>
                          </>
                        ) : (
                          <>
                            <Link2 className="w-3.5 h-3.5" />
                            <span>Salin Link</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="bg-white border-2 border-dashed border-amber-400 rounded-xl py-2.5 text-center">
                    <span className="font-mono text-2xl sm:text-3xl font-black tracking-[0.25em] text-slate-900">
                      {createdRoom.roomCode}
                    </span>
                  </div>

                  {createdRoom.isLocalMode ? (
                    <p className="text-[11px] text-amber-900 bg-amber-100/80 border border-amber-300/80 rounded-xl px-2.5 py-1.5 font-semibold text-left">
                      Mode Arena Mandiri aktif: kamu langsung bertanding bersama 1 bot di map tebing! (Untuk mabar lintas HP jarak jauh, hubungkan server Node di <code className="font-mono">VITE_SERVER_URL</code>.)
                    </p>
                  ) : (
                    <p className="text-[11px] text-amber-900 font-semibold text-center">
                      Bagikan kode atau link ini! Room privat berisi maksimal 20 pemain yang bergabung + 1 bot.
                    </p>
                  )}

                  <button
                    onClick={handleEnterAsHost}
                    className="w-full py-3.5 px-5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white font-black text-base rounded-2xl shadow-lg active:scale-95 transition-transform flex items-center justify-center gap-2 border-b-4 border-teal-700 cursor-pointer"
                  >
                    <span>Masuk Room Sebagai Host</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Konten Tab: GABUNG DENGAN KODE UNIK */}
          {activeTab === 'join' && (
            <div className="mt-3.5 space-y-3 text-left">
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={6}
                  value={joinCodeInput}
                  onChange={(e) => {
                    setJoinCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                    setVerifiedRoom(null);
                    setErrorMsg('');
                  }}
                  placeholder="CONTOH: K7M9PX"
                  className="flex-1 min-w-0 px-3.5 py-2.5 font-mono text-base sm:text-lg font-black tracking-[0.2em] uppercase text-slate-800 bg-emerald-50 border-2 border-emerald-300 rounded-2xl focus:outline-none focus:border-emerald-500 focus:bg-white"
                />
                <button
                  onClick={handleLookupAndVerifyCode}
                  disabled={checkingCode}
                  className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white font-extrabold text-sm rounded-2xl shadow active:scale-95 transition-transform cursor-pointer disabled:opacity-60 flex items-center gap-1.5 shrink-0"
                >
                  {checkingCode ? <Loader2 className="w-4 h-4 animate-spin" /> : <span>Cek Kode</span>}
                </button>
              </div>

              {verifiedRoom ? (
                <div className="bg-emerald-50 border-2 border-emerald-300 rounded-2xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-bold text-emerald-950">
                    <span>Room Ditemukan! Host: <strong>{verifiedRoom.hostName}</strong></span>
                    <span className="inline-flex items-center gap-1 bg-white px-2 py-0.5 rounded-lg border border-emerald-200">
                      <Users className="w-3.5 h-3.5 text-emerald-600" />
                      {verifiedRoom.playerCount}/{verifiedRoom.maxPlayers}
                    </span>
                  </div>
                  <button
                    onClick={handleConfirmJoinByCode}
                    className="w-full py-3 px-5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white font-black text-base rounded-2xl shadow-lg active:scale-95 transition-transform flex items-center justify-center gap-2 border-b-4 border-teal-700 cursor-pointer"
                  >
                    <span>Gabung ke Room {verifiedRoom.roomCode}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <p className="text-xs text-slate-500 font-semibold">
                  Ketik 6 huruf/angka kode unik dari Host lalu tekan Cek Kode.
                </p>
              )}
            </div>
          )}

          {/* Opsi Kualitas Grafis */}
          <div className="mt-4 pt-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600 font-bold">
            <span>Kualitas Grafik 3D:</span>
            <div className="flex gap-1 bg-slate-100 p-1 rounded-xl">
              {(['low', 'medium', 'high'] as const).map((q) => (
                <button
                  key={q}
                  onClick={() => setQuality(q)}
                  className={`px-2.5 py-1 rounded-lg capitalize transition-colors cursor-pointer ${
                    settings.graphicsQuality === q
                      ? 'bg-sky-500 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {q === 'low' ? 'Rendah' : q === 'medium' ? 'Sedang' : 'Tinggi'}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Footer Privasi */}
      <footer className="text-center text-xs text-slate-900/85 font-bold mt-2 shrink-0">
        🔒 Main langsung sebagai tamu, atau masuk Google untuk simpan progres &amp; Papan Skor Global!
      </footer>
      </div>

      {/* Modal Papan Skor Global Firestore */}
      {showLeaderboard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="bg-white border-4 border-amber-400 rounded-3xl max-w-md w-full p-5 shadow-2xl relative flex flex-col max-h-[85vh]">
            <button
              onClick={() => setShowLeaderboard(false)}
              className="absolute top-3.5 right-3.5 p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-full cursor-pointer"
              aria-label="Tutup Papan Skor"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 mb-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-400 flex items-center justify-center text-amber-950 shadow">
                <Trophy className="w-5 h-5" />
              </div>
              <div className="text-left">
                <h3 className="text-lg font-black text-slate-900">Papan Skor Global</h3>
                <p className="text-[11px] font-bold text-slate-500">Top Jagoan Arena &amp; Kuis IPA</p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {loadingLeaderboard ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs font-bold text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
                  <span>Memuat peringkat dari cloud...</span>
                </div>
              ) : leaderboard.length === 0 ? (
                <div className="py-8 text-center text-xs font-bold text-slate-500">
                  Belum ada catatan skor. Ayo bertanding untuk jadi nomor 1!
                </div>
              ) : (
                leaderboard.map((row, idx) => {
                  const isMe = user?.uid === row.uid;
                  const wep = WEAPONS[row.selectedWeapon] || WEAPONS.bom;
                  return (
                    <div
                      key={row.uid}
                      className={`flex items-center justify-between px-3 py-2.5 rounded-2xl border-2 ${
                        isMe
                          ? 'bg-amber-50 border-amber-400'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-xl flex items-center justify-center font-black text-xs shrink-0 ${
                            idx === 0
                              ? 'bg-amber-400 text-amber-950'
                              : idx === 1
                              ? 'bg-slate-300 text-slate-800'
                              : idx === 2
                              ? 'bg-orange-300 text-orange-950'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span className="text-lg shrink-0">{wep.ikon}</span>
                        <div className="text-left min-w-0">
                          <div className="text-xs font-black text-slate-900 truncate">
                            {row.nickname} {isMe && <span className="text-amber-600">(Kamu)</span>}
                          </div>
                          <div className="text-[10px] font-bold text-slate-500">
                            Kuis IPA Benar: {row.correctAnswersCount}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-sm font-black text-slate-900">{row.kills}</span>
                        <span className="block text-[10px] font-bold text-slate-500">Kill</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="mt-3 pt-3 border-t border-slate-200 flex justify-end">
              <button
                onClick={() => void refreshLeaderboard()}
                disabled={loadingLeaderboard}
                className="px-4 py-2 bg-sky-500 hover:bg-sky-600 text-white font-extrabold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingLeaderboard ? 'animate-spin' : ''}`} />
                <span>Perbarui Skor</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
