import React from 'react';
import { HeartCrack, Sparkles, Eye, BookOpen } from 'lucide-react';

interface DefeatedModalProps {
  isOpen: boolean;
  onOpenPotion: () => void;
  onSpectate: () => void;
}

export const DefeatedModal: React.FC<DefeatedModalProps> = ({
  isOpen,
  onOpenPotion,
  onSpectate,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm select-none animate-in fade-in duration-200">
      <div className="bg-gradient-to-b from-slate-900 to-slate-950 border-4 border-rose-500 rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl flex flex-col items-center text-center max-h-[92vh] overflow-y-auto">
        <div className="w-16 h-16 rounded-full bg-rose-500/20 border-2 border-rose-500 flex items-center justify-center mb-3 shrink-0">
          <HeartCrack className="w-8 h-8 text-rose-500 animate-pulse" />
        </div>

        <span className="inline-flex items-center gap-1.5 bg-indigo-950 text-sky-300 border border-sky-700/70 text-[11px] font-extrabold px-3 py-0.5 rounded-lg mb-2">
          <BookOpen className="w-3.5 h-3.5 text-amber-300" />
          <span>PILIHAN SETELAH KALAH</span>
        </span>

        <h3 className="text-2xl font-black text-white">Nyawa Kamu Habis!</h3>
        <p className="text-xs sm:text-sm text-slate-300 mt-1.5 leading-relaxed">
          Kamu bebas memilih: mau <strong className="text-amber-300">langsung mencari tambahan nyawa</strong> lewat kuis IPA Gaya &amp; Usaha untuk main lagi, atau <strong className="text-sky-300">menonton teman-temanmu</strong> bertarung dulu!
        </p>

        <div className="w-full mt-5 space-y-3">
          <button
            onClick={onOpenPotion}
            className="w-full py-3.5 px-4 bg-gradient-to-r from-rose-500 via-orange-500 to-amber-500 hover:from-rose-600 hover:to-amber-600 text-white font-black text-base rounded-2xl shadow-lg active:scale-95 transition-transform flex flex-col items-center justify-center cursor-pointer border-b-4 border-rose-800"
          >
            <span className="flex items-center gap-2">
              <Sparkles className="w-5 h-5" />
              <span>Cari Tambahan Nyawa (+1)</span>
            </span>
            <span className="text-[11px] font-bold text-amber-100 mt-0.5">
              Jawab 1 soal IPA Bab Gaya &amp; Usaha untuk langsung hidup lagi!
            </span>
          </button>

          <button
            onClick={onSpectate}
            className="w-full py-3 px-4 bg-slate-800 hover:bg-slate-700 text-sky-200 font-extrabold text-sm rounded-2xl border-2 border-sky-500/40 transition-colors flex flex-col items-center justify-center cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-sky-400" />
              <span>Menonton Pertandingan Dulu</span>
            </span>
            <span className="text-[11px] font-semibold text-slate-400 mt-0.5">
              Pindah kamera antar pemain &amp; bisa cari nyawa kapan saja
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
