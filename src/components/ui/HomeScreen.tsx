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
} from 'lucide-react';
import { sanitizeNickname } from '../../utils/filter.ts';
import { soundManager } from '../../services/audio.ts';
import { loadLocalSettings, saveLocalSettings } from '../../services/device.ts';
import { networkManager } from '../../services/network.ts';
import { RoomMode } from '../../shared/types.ts';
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
  const [nickname, setNickname] = useState('Budi Pintar');
  const [activeTab, setActiveTab] = useState<RoomMode>('public');
  const [errorMsg, setErrorMsg] = useState('');
  const [settings, setSettings] = useState(loadLocalSettings());

  // State untuk Host (Buat Kode Unik)
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [createdRoom, setCreatedRoom] = useState<{ roomCode: string; roomId: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // State untuk Join (Gabung dengan Kode Unik)
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [checkingCode, setCheckingCode] = useState(false);
  const [verifiedRoom, setVerifiedRoom] = useState<{
    roomCode: string;
    roomId: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
  } | null>(null);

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
    setCreatedRoom({ roomCode: res.roomCode, roomId: res.roomId });
  };

  const handleCopyCode = async () => {
    if (!createdRoom?.roomCode) return;
    try {
      await navigator.clipboard.writeText(createdRoom.roomCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Fallback tidak memblokir pengguna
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
      maxPlayers: res.maxPlayers ?? 40,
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
    <div className="w-full h-full flex flex-col items-center justify-between p-3 sm:p-5 bg-gradient-to-b from-sky-500 via-sky-300 to-emerald-400 relative overflow-y-auto select-none">
      {/* Baris Atas: Badge Ramah Anak + Menu Layar Penuh + Kontrol Audio */}
      <div className="w-full flex flex-wrap justify-between items-center gap-2 max-w-4xl shrink-0">
        <div className="flex items-center gap-2 bg-white/90 px-3 py-2 rounded-xl border border-white/80 shadow-sm text-xs font-extrabold text-slate-800">
          <Shield className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Ramah Anak & Tanpa Iklan</span>
        </div>

        <div className="flex items-center gap-2">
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
                setErrorMsg('');
              }}
              placeholder="Ketik nama (maks 12 huruf)..."
              className="w-full px-4 py-2.5 text-base sm:text-lg font-bold text-slate-800 bg-sky-50 border-2 border-sky-300 rounded-2xl focus:outline-none focus:border-sky-500 focus:bg-white transition-colors"
            />
          </div>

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
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-amber-900">
                      KODE ROOM KAMU SIAP!
                    </span>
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
                  </div>

                  <div className="bg-white border-2 border-dashed border-amber-400 rounded-xl py-2.5 text-center">
                    <span className="font-mono text-3xl font-black tracking-[0.25em] text-slate-900">
                      {createdRoom.roomCode}
                    </span>
                  </div>

                  <p className="text-[11px] text-amber-900 font-semibold text-center">
                    Bagikan kode ini ke temanmu agar mereka bisa masuk ke arena yang sama!
                  </p>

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
        🔒 Privasi Terjaga: Tanpa akun atau data pribadi. Gunakan menu Layar Penuh untuk tampilan terbaik!
      </footer>
    </div>
  );
};
