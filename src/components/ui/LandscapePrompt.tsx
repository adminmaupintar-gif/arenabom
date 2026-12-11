import React, { useState, useEffect } from 'react';
import { Smartphone, X } from 'lucide-react';

export const LandscapePrompt: React.FC = () => {
  const [isPortrait, setIsPortrait] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const checkOrientation = () => {
      if (typeof window !== 'undefined') {
        const isMobile = window.innerWidth < 800 || 'ontouchstart' in window;
        const portrait = window.innerHeight > window.innerWidth;
        setIsPortrait(isMobile && portrait);
      }
    };

    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    window.addEventListener('orientationchange', checkOrientation);
    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
    };
  }, []);

  if (!isPortrait || dismissed) return null;

  return (
    <div className="fixed top-2 left-1/2 -translate-x-1/2 z-50 bg-amber-500 text-slate-950 px-4 py-2 rounded-2xl shadow-xl flex items-center gap-2.5 max-w-[92vw] border-2 border-amber-300 animate-bounce text-xs font-bold select-none">
      <Smartphone className="w-5 h-5 shrink-0 rotate-90" />
      <span>Putar layar ke Landscape (miring) untuk kontrol lebih nyaman!</span>
      <button
        onClick={() => setDismissed(true)}
        className="p-1 hover:bg-amber-600 rounded-full transition-colors shrink-0 ml-1"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
