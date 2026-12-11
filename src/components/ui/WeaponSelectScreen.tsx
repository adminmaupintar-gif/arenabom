import React, { useState } from 'react';
import { ArrowLeft, Play } from 'lucide-react';
import { WEAPON_LIST, WEAPONS } from '../../shared/weapons.ts';
import { WeaponConfig, WeaponType } from '../../shared/types.ts';
import { WeaponPreviewCanvas } from '../3d/WeaponPreviewCanvas.tsx';
import { soundManager } from '../../services/audio.ts';
import { FullscreenButton } from './FullscreenButton.tsx';

interface WeaponSelectScreenProps {
  initialWeapon?: WeaponType;
  onBack: () => void;
  onSelect: (weaponType: WeaponType) => void;
}

export const WeaponSelectScreen: React.FC<WeaponSelectScreenProps> = ({
  initialWeapon,
  onBack,
  onSelect,
}) => {
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponConfig>(
    () => (initialWeapon && WEAPONS[initialWeapon]) || WEAPONS.bom
  );

  const handlePick = (w: WeaponConfig) => {
    setSelectedWeapon(w);
    soundManager.playThrow();
  };

  const handleStartGame = () => {
    soundManager.playCorrectFanfare();
    onSelect(selectedWeapon.id);
  };

  return (
    <div className="w-full h-full flex flex-col bg-slate-950 text-white select-none overflow-hidden">
      {/* Header Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2 p-3 sm:p-4 border-b border-slate-800 bg-slate-900/90 backdrop-blur-md shrink-0">
        <button
          onClick={onBack}
          className="min-h-[40px] flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl font-bold text-xs sm:text-sm transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Ganti Karakter</span>
        </button>

        <div className="text-center hidden sm:block">
          <h2 className="text-lg md:text-xl font-black text-amber-400">PILIH SENJATA AWAL</h2>
          <p className="text-xs text-slate-400">Pilih 1 senjata gratis. Bisa diganti di arena lewat kuis IPA!</p>
        </div>

        <div className="flex items-center gap-2">
          <FullscreenButton variant="dark" compact />
          <button
            onClick={handleStartGame}
            className="min-h-[40px] flex items-center gap-2 px-4 sm:px-5 py-2 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white rounded-xl font-black text-xs sm:text-base shadow-lg shadow-orange-500/20 active:scale-95 transition-transform cursor-pointer"
          >
            <span>MASUK ARENA</span>
            <Play className="w-4 h-4 fill-white" />
          </button>
        </div>
      </header>

      {/* Konten Utama */}
      <div className="flex-1 min-h-0 flex flex-col sm:flex-row p-3 md:p-5 gap-3 sm:gap-4 overflow-hidden">
        {/* Kolom Kiri: Kartu Detail Senjata Terpilih dengan 3D Preview */}
        <div className="w-full sm:w-5/12 h-44 sm:h-full bg-slate-900 border-2 border-slate-700 rounded-3xl p-3 sm:p-5 flex flex-col justify-between relative overflow-hidden shrink-0">
          <div className="z-10 flex items-center justify-between pointer-events-none">
            <div className="flex items-center gap-2">
              <span className="text-2xl sm:text-3xl">{selectedWeapon.ikon}</span>
              <div>
                <h3 className="text-lg sm:text-2xl font-black text-white">{selectedWeapon.nama}</h3>
                <span className="text-[11px] sm:text-xs font-bold text-amber-400">Senjata Terpilih</span>
              </div>
            </div>
            <div className="text-right">
              <span className="text-[11px] sm:text-xs text-slate-400">Cooldown</span>
              <p className="text-sm sm:text-base font-black text-sky-400 font-mono">{selectedWeapon.cooldown}s</p>
            </div>
          </div>

          {/* 3D Preview Canvas */}
          <div className="w-full h-full absolute inset-0 z-0">
            <WeaponPreviewCanvas weaponType={selectedWeapon.id} />
          </div>

          {/* Kotak Info Statistik & Deskripsi */}
          <div className="z-10 bg-slate-950/85 backdrop-blur-md p-2.5 sm:p-4 rounded-2xl border border-slate-800 space-y-1.5 sm:space-y-2 mt-auto">
            <p className="text-[11px] sm:text-sm font-semibold text-slate-200 line-clamp-2 sm:line-clamp-none">{selectedWeapon.deskripsi}</p>
            <div className="hidden sm:grid grid-cols-2 gap-2 text-xs pt-2 border-t border-slate-800">
              <div className="bg-emerald-950/50 border border-emerald-800/60 p-2 rounded-xl">
                <span className="font-bold text-emerald-400 block mb-0.5">Kelebihan:</span>
                <span className="text-emerald-200">{selectedWeapon.kelebihan}</span>
              </div>
              <div className="bg-red-950/50 border border-red-800/60 p-2 rounded-xl">
                <span className="font-bold text-red-400 block mb-0.5">Kekurangan:</span>
                <span className="text-red-200">{selectedWeapon.kekurangan}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Kolom Kanan: Pilihan Kartu Semua Senjata */}
        <div className="w-full sm:w-7/12 flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] overflow-y-auto pr-0.5">
          {WEAPON_LIST.map((w) => {
            const isSelected = w.id === selectedWeapon.id;

            return (
              <button
                key={w.id}
                onClick={() => handlePick(w)}
                className={`p-4 rounded-2xl border-2 flex flex-col text-left transition-all cursor-pointer relative ${
                  isSelected
                    ? 'bg-slate-800 border-amber-400 shadow-lg shadow-amber-400/15 scale-[1.01]'
                    : 'bg-slate-900/70 border-slate-800 hover:bg-slate-900 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between w-full mb-2">
                  <div className="flex items-center gap-2.5">
                    <span className="text-3xl">{w.ikon}</span>
                    <div>
                      <h4 className="font-extrabold text-base text-white">{w.nama}</h4>
                      <span className="text-xs text-slate-400">Damage: {w.damage}</span>
                    </div>
                  </div>
                  {isSelected && (
                    <span className="bg-amber-400 text-slate-950 font-black text-[10px] px-2 py-0.5 rounded-lg">
                      DIPILIH
                    </span>
                  )}
                </div>

                <p className="text-xs text-slate-300 font-medium line-clamp-2 mt-1 mb-2">
                  {w.deskripsi}
                </p>

                <div className="mt-auto flex items-center justify-between text-[11px] font-bold text-slate-400 pt-2 border-t border-slate-800/60 w-full">
                  <span>Kecepatan: {w.kecepatan}</span>
                  <span>Jeda: {w.cooldown}s</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
