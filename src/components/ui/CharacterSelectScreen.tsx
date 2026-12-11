import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { CHARACTERS, CharacterDefinition } from '../../shared/characters.ts';
import { CharacterPreviewCanvas } from '../3d/CharacterPreviewCanvas.tsx';
import { soundManager } from '../../services/audio.ts';
import { FullscreenButton } from './FullscreenButton.tsx';

interface CharacterSelectScreenProps {
  initialCharacterId?: string;
  initialColorVariant?: number;
  onBack: () => void;
  onSelect: (characterId: string, colorVariant: number) => void;
}

export const CharacterSelectScreen: React.FC<CharacterSelectScreenProps> = ({
  initialCharacterId,
  initialColorVariant,
  onBack,
  onSelect,
}) => {
  const [selectedChar, setSelectedChar] = useState<CharacterDefinition>(
    () => CHARACTERS.find((c) => c.id === initialCharacterId) || CHARACTERS[0]
  );
  const [selectedVariant, setSelectedVariant] = useState<number>(() => {
    const char = CHARACTERS.find((c) => c.id === initialCharacterId) || CHARACTERS[0];
    const variant = initialColorVariant ?? 0;
    return variant >= 0 && variant < char.variants.length ? variant : 0;
  });

  const handlePickCharacter = (char: CharacterDefinition) => {
    setSelectedChar(char);
    setSelectedVariant(0);
    soundManager.playThrow();
  };

  const handleConfirm = () => {
    soundManager.playThrow();
    onSelect(selectedChar.id, selectedVariant);
  };

  return (
    <div className="w-full h-full flex flex-col bg-slate-900 text-white select-none overflow-hidden">
      {/* Header Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2 p-3 sm:p-4 border-b border-slate-800 bg-slate-950/80 backdrop-blur-md shrink-0">
        <button
          onClick={onBack}
          className="min-h-[40px] flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl font-bold text-xs sm:text-sm transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali</span>
        </button>

        <div className="text-center hidden sm:block">
          <h2 className="text-lg md:text-xl font-black text-amber-400">PILIH KARAKTERMU</h2>
          <p className="text-xs text-slate-400">Semua karakter punya kecepatan & nyawa yang seimbang</p>
        </div>

        <div className="flex items-center gap-2">
          <FullscreenButton variant="dark" compact />
          <button
            onClick={handleConfirm}
            className="min-h-[40px] flex items-center gap-1.5 px-3.5 sm:px-4 py-2 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white rounded-xl font-extrabold text-xs sm:text-sm shadow-md transition-transform active:scale-95 cursor-pointer"
          >
            <span>Pilih Senjata</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Konten Split: Pratinjau 3D di Kiri, Daftar Karakter di Kanan */}
      <div className="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
        {/* Kolom Kiri: Pratinjau 3D Interaktif */}
        <div className="w-full sm:w-5/12 h-44 sm:h-full bg-gradient-to-b from-slate-950 via-slate-900 to-indigo-950 relative flex flex-col items-center justify-between p-2.5 sm:p-4 border-b sm:border-b-0 sm:border-r border-slate-800 shrink-0">
          <div className="w-full text-center mt-0.5 z-10 pointer-events-none">
            <span className="text-[10px] sm:text-[11px] font-bold text-sky-400 bg-sky-950/80 px-2.5 py-0.5 rounded-lg border border-sky-800">
              {selectedChar.role}
            </span>
            <h3 className="text-lg sm:text-2xl font-black text-white mt-0.5">{selectedChar.name}</h3>
            <p className="hidden sm:block text-xs text-slate-300 max-w-xs mx-auto mt-0.5 line-clamp-2">
              {selectedChar.description}
            </p>
          </div>

          {/* 3D Canvas Showcase */}
          <div className="w-full h-full absolute inset-0">
            <CharacterPreviewCanvas
              characterId={selectedChar.id}
              colorVariant={selectedVariant}
            />
          </div>

          {/* Varian Warna Pilihan */}
          <div className="z-10 bg-slate-900/85 backdrop-blur-md p-1.5 sm:p-2 rounded-2xl border border-slate-700 flex flex-col items-center">
            <span className="text-[9px] sm:text-[10px] font-bold text-slate-400 mb-1">PILIH VARIAN WARNA:</span>
            <div className="flex gap-2">
              {selectedChar.variants.map((v) => (
                <button
                  key={v.id}
                  onClick={() => {
                    setSelectedVariant(v.id);
                    soundManager.playThrow();
                  }}
                  className={`w-7 h-7 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                    selectedVariant === v.id
                      ? 'ring-3 ring-amber-400 scale-110 shadow-lg'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: v.primary }}
                  title={v.name}
                >
                  {selectedVariant === v.id && <Check className="w-4 h-4 text-white drop-shadow" />}
                </button>
              ))}
            </div>
            <span className="text-[11px] sm:text-xs font-bold text-amber-300 mt-0.5 sm:mt-1">
              {selectedChar.variants[selectedVariant].name}
            </span>
          </div>
        </div>

        {/* Kolom Kanan: Grid 16 Karakter */}
        <div className="w-full sm:w-7/12 flex-1 min-h-0 p-3 md:p-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] overflow-y-auto">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 md:gap-3">
            {CHARACTERS.map((char) => {
              const isSelected = char.id === selectedChar.id;
              const primaryColor = char.variants[0].primary;

              return (
                <button
                  key={char.id}
                  onClick={() => handlePickCharacter(char)}
                  className={`p-3 rounded-2xl flex flex-col items-center text-center transition-all cursor-pointer border-2 relative ${
                    isSelected
                      ? 'bg-slate-800 border-amber-400 shadow-lg shadow-amber-400/15 scale-[1.02]'
                      : 'bg-slate-800/50 border-slate-700/60 hover:bg-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div
                    className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center shadow-inner mb-2 border-2 border-white/20"
                    style={{ backgroundColor: primaryColor }}
                  >
                    <span className="text-2xl">
                      {char.headShape === 'robot' ? '🤖' :
                       char.headShape === 'helmet' ? '🛡️' :
                       char.headShape === 'wizard_hat' ? '🧙‍♂️' :
                       char.headShape === 'ninja' ? '🥷' :
                       char.headShape === 'ears_cat' ? '🐱' :
                       char.headShape === 'ears_bear' ? '🐻' :
                       char.headShape === 'dino' ? '🦖' :
                       char.headShape === 'ghost' ? '👻' :
                       char.headShape === 'chef' ? '👨‍🍳' : '🧒'}
                    </span>
                  </div>

                  <span className="font-extrabold text-sm text-white truncate w-full">{char.name}</span>
                  <span className="text-[10px] font-semibold text-slate-400 mt-0.5 truncate w-full">
                    {char.role}
                  </span>

                  <div className="flex gap-1 mt-2">
                    {char.variants.map((v) => (
                      <span
                        key={v.id}
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: v.primary }}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
