import React from 'react';
import { PlayerNetState } from '../../shared/types.ts';
import {
  ARENA_SIZE,
  ARENA_OBSTACLES,
  GRASS_PATCHES,
  GAME_CONSTANTS,
  WINDING_ROADS,
  isPointInGrassPatch,
} from '../../shared/arena.ts';

interface MinimapProps {
  players: PlayerNetState[];
  localPlayerId: string;
  size?: number;
  isSpectating?: boolean;
}

export const Minimap: React.FC<MinimapProps> = ({
  players,
  localPlayerId,
  size = 118,
  isSpectating = false,
}) => {
  const halfArena = ARENA_SIZE / 2;

  const toMinimap = (val: number) => {
    return ((val + halfArena) / ARENA_SIZE) * size;
  };

  const toSizePx = (worldLen: number) => {
    return Math.max(2, (worldLen / ARENA_SIZE) * size);
  };

  const localPlayer = players.find((p) => p.id === localPlayerId);
  const localPatch = localPlayer ? isPointInGrassPatch(localPlayer.x, localPlayer.z) : null;
  const visionRadiusPx = (GAME_CONSTANTS.MINIMAP_VISION_RADIUS / ARENA_SIZE) * size;

  return (
    <div
      className="relative rounded-2xl bg-slate-950/94 border-2 border-white/30 shadow-2xl overflow-hidden select-none pointer-events-none"
      style={{ width: size, height: size }}
      title="Radar Ngarai (Ala Mobile Legends: Musuh hanya terlihat saat berada di jarak pandang)"
    >
      {/* 1. Lintasan Jalan Berkelok & Tebing Ngarai */}
      <svg className="absolute inset-0 w-full h-full" viewBox={`0 0 ${size} ${size}`}>
        {/* Rintangan Tebing & Batu */}
        {ARENA_OBSTACLES.map((obs) => {
          const w = toSizePx(obs.width);
          const h = toSizePx(obs.depth);
          const x = toMinimap(obs.x) - w / 2;
          const y = toMinimap(obs.z) - h / 2;
          return (
            <rect
              key={obs.id}
              x={x}
              y={y}
              width={w}
              height={h}
              rx={1.5}
              fill={obs.type === 'cliff' ? 'rgba(100,116,139,0.55)' : 'rgba(71,85,105,0.65)'}
              stroke="rgba(255,255,255,0.18)"
              strokeWidth={0.5}
            />
          );
        })}

        {/* Jalur Sirkuit Berkelok + Bobolan Tengah */}
        {WINDING_ROADS.map((road) => {
          const d = road.points
            .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${toMinimap(pt.x).toFixed(1)} ${toMinimap(pt.z).toFixed(1)}`)
            .join(' ');
          return (
            <path
              key={road.id}
              d={d}
              fill="none"
              stroke={road.id.includes('bobolan') ? 'rgba(56,189,248,0.5)' : 'rgba(251,191,36,0.45)'}
              strokeWidth={3.0}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })}
      </svg>

      {/* 2. Zona Rumput Bersembunyi (Semak Rumput Hijau) */}
      {GRASS_PATCHES.map((patch) => {
        const px = toMinimap(patch.x);
        const py = toMinimap(patch.z);
        const rPx = Math.max(4, (patch.radius / ARENA_SIZE) * size * 2);
        return (
          <div
            key={patch.id}
            className="absolute rounded-full bg-emerald-500/35 border border-emerald-400/40 -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${px}px`, top: `${py}px`, width: `${rPx}px`, height: `${rPx}px` }}
          />
        );
      })}

      {/* 3. Lingkaran Jarak Pandang Pemain Lokal (Fog of War Ala Mobile Legends) */}
      {localPlayer && !localPlayer.isDead && (
        <div
          className="absolute rounded-full border border-amber-400/25 bg-amber-400/5 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          style={{
            left: `${toMinimap(localPlayer.x)}px`,
            top: `${toMinimap(localPlayer.z)}px`,
            width: `${visionRadiusPx * 2}px`,
            height: `${visionRadiusPx * 2}px`,
          }}
        />
      )}

      {/* 4. Titik Pemain (Hanya Tampil Jika Terlihat Secara Riil / Tidak Sembunyi) */}
      {players.map((p) => {
        if (p.isDead) return null;
        const isLocal = p.id === localPlayerId;

        // Aturan Mobile Legends Minimap:
        // Lawan HANYA muncul di minimap jika:
        // 1. Tidak bersembunyi di rumput (kecuali pemain lokal berada di semak yang sama)
        // 2. Berada dalam jarak pandang radar hero (<= 38 meter) atau saat mode penonton
        if (!isLocal && !isSpectating && localPlayer && !localPlayer.isDead) {
          if (p.isHiddenInGrass) {
            const enemyPatch = isPointInGrassPatch(p.x, p.z);
            const sameBush = Boolean(localPatch && enemyPatch && localPatch.id === enemyPatch.id);
            if (!sameBush) return null; // 100% tidak terdeteksi di minimap saat bersembunyi di rumput!
          }

          const dist = Math.hypot(p.x - localPlayer.x, p.z - localPlayer.z);
          if (dist > GAME_CONSTANTS.MINIMAP_VISION_RADIUS) {
            return null; // Di luar jarak pandang / kabut perang (Fog of War) -> tidak ditampilkan di minimap
          }
        }

        const x = toMinimap(p.x);
        const y = toMinimap(p.z);

        if (isLocal) {
          // Ikon Pemain Lokal dengan panah arah hadap
          const angleDeg = (p.rotation * 180) / Math.PI;
          return (
            <div
              key={p.id}
              className="absolute -translate-x-1/2 -translate-y-1/2 z-20 pointer-events-none"
              style={{ left: `${x}px`, top: `${y}px` }}
            >
              <div
                className="relative flex items-center justify-center w-3.5 h-3.5"
                style={{ transform: `rotate(${angleDeg}deg)` }}
              >
                <div className="w-3 h-3 rounded-full bg-amber-400 border-2 border-white shadow-[0_0_8px_#facc15]" />
                <div className="absolute top-[-3px] w-0 h-0 border-l-[3px] border-l-transparent border-r-[3px] border-r-transparent border-b-[5px] border-b-amber-300" />
              </div>
            </div>
          );
        }

        // Ikon Lawan yang terdeteksi dalam pandangan
        return (
          <div
            key={p.id}
            className="absolute -translate-x-1/2 -translate-y-1/2 z-10 pointer-events-none"
            style={{ left: `${x}px`, top: `${y}px` }}
          >
            <div className="w-2.5 h-2.5 rounded-full bg-rose-500 border border-white/90 shadow-[0_0_4px_#ef4444] animate-pulse" />
          </div>
        );
      })}

      {/* Kompas Utara & Label Kabut Perang MLBB */}
      <span className="absolute top-0.5 left-1/2 -translate-x-1/2 text-[9px] font-black text-white/70">
        U
      </span>
      <span className="absolute bottom-0.5 right-1 text-[7px] font-bold text-sky-300/60 uppercase tracking-tighter">
        Vision MLBB
      </span>
    </div>
  );
};
