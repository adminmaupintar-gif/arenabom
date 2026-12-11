import React, { useEffect, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';

interface FullscreenButtonProps {
  variant?: 'light' | 'dark';
  compact?: boolean;
  className?: string;
}

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  mozFullScreenElement?: Element | null;
  msFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  mozCancelFullScreen?: () => Promise<void> | void;
  msExitFullscreen?: () => Promise<void> | void;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
  mozRequestFullScreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
};

function getFullscreenElement(): Element | null {
  const doc = document as FullscreenDocument;
  return (
    doc.fullscreenElement ||
    doc.webkitFullscreenElement ||
    doc.mozFullScreenElement ||
    doc.msFullscreenElement ||
    null
  );
}

export const FullscreenButton: React.FC<FullscreenButtonProps> = ({
  variant = 'dark',
  compact = false,
  className = '',
}) => {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const syncState = () => {
      setIsFullscreen(Boolean(getFullscreenElement()));
    };

    syncState();
    document.addEventListener('fullscreenchange', syncState);
    document.addEventListener('webkitfullscreenchange', syncState);
    document.addEventListener('mozfullscreenchange', syncState);
    document.addEventListener('MSFullscreenChange', syncState);

    return () => {
      document.removeEventListener('fullscreenchange', syncState);
      document.removeEventListener('webkitfullscreenchange', syncState);
      document.removeEventListener('mozfullscreenchange', syncState);
      document.removeEventListener('MSFullscreenChange', syncState);
    };
  }, []);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const handleToggleFullscreen = async (e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
    const doc = document as FullscreenDocument;
    const rootEl = document.documentElement as FullscreenElement;

    try {
      if (!getFullscreenElement()) {
        if (rootEl.requestFullscreen) {
          await rootEl.requestFullscreen();
        } else if (rootEl.webkitRequestFullscreen) {
          await rootEl.webkitRequestFullscreen();
        } else if (rootEl.mozRequestFullScreen) {
          await rootEl.mozRequestFullScreen();
        } else if (rootEl.msRequestFullscreen) {
          await rootEl.msRequestFullscreen();
        } else {
          const isIOS =
            typeof navigator !== 'undefined' &&
            (/iPad|iPhone|iPod/i.test(navigator.userAgent) ||
              (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
          showNotice(
            isIOS
              ? 'Di iPhone/iPad Safari, ketuk ikon Bagikan lalu pilih "Tambah ke Layar Utama" untuk layar penuh!'
              : 'Perangkat atau browser ini belum mendukung mode layar penuh.'
          );
          return;
        }
        setIsFullscreen(true);
      } else {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        } else if (doc.mozCancelFullScreen) {
          await doc.mozCancelFullScreen();
        } else if (doc.msExitFullscreen) {
          await doc.msExitFullscreen();
        }
        setIsFullscreen(false);
      }
    } catch {
      showNotice('Layar penuh diblokir browser/iframe — tekan F11 atau buka di tab penuh.');
    }
  };

  const baseStyle =
    variant === 'light'
      ? isFullscreen
        ? 'bg-amber-400 text-slate-950 border-amber-500 hover:bg-amber-300 shadow-md'
        : 'bg-white/95 text-slate-900 border-white hover:bg-sky-50 shadow-md'
      : isFullscreen
      ? 'bg-amber-400 text-slate-950 border-amber-300 hover:bg-amber-300 shadow-lg'
      : 'bg-slate-900/95 text-white border-sky-400/70 hover:bg-slate-800 shadow-lg';

  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        onClick={handleToggleFullscreen}
        aria-label={isFullscreen ? 'Keluar Layar Penuh' : 'Mode Layar Penuh'}
        title={isFullscreen ? 'Keluar Layar Penuh' : 'Aktifkan Layar Penuh'}
        className={`pointer-events-auto min-h-[40px] ${
          compact ? 'px-2.5 sm:px-3 py-2' : 'px-3.5 py-2'
        } rounded-xl border-2 font-extrabold text-xs sm:text-sm inline-flex items-center gap-1.5 transition-transform active:scale-95 cursor-pointer select-none ${baseStyle} ${className}`}
      >
        {isFullscreen ? (
          <>
            <Minimize2 className="w-4 h-4 shrink-0" />
            <span>{compact ? 'Normal' : 'Keluar Fullscreen'}</span>
          </>
        ) : (
          <>
            <Maximize2 className="w-4 h-4 shrink-0" />
            <span>Layar Penuh</span>
          </>
        )}
      </button>

      {notice && (
        <div className="absolute right-0 top-full mt-2 w-60 z-50 bg-slate-950/95 border border-amber-400 text-amber-200 text-[11px] font-bold px-3 py-2 rounded-xl shadow-2xl pointer-events-none">
          {notice}
        </div>
      )}
    </div>
  );
};
