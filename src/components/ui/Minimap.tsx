import React from 'react';
import { PlayerNetState } from '../../shared/types.ts';
import { ARENA_SIZE, ARENA_OBSTACLES, GRASS_PATCHES, GAME_CONSTANTS, WINDING_ROADS } from '../../shared/arena.ts';

interface MinimapProps {
  players: PlayerNetState[];
  localPlayerId: string;
  size?: number;
}

export const Minimap: React.FC<MinimapProps> = ({
  players,
  localPlayerId,
  size = 118,
}) => {
  const halfArena = ARENA_SIZE / 2;

  const toMinimap = (val: number) => {
    return ((val + halfArena) / ARENA_SIZE) * size;
  };

  const toSizePx = (worldLen: number) => {
    return Math.max(2, (worldLen / ARENA_SIZE) * size);
  };

  const localPlayer = players.find((p) => p.id === localPlayerId);

  return (
    <div
      className="relative rounded-2xl bg-slate-950/92 border-2 border-white/30 shadow-lg overflow-hidden select-none pointer-events-none"
      style={{ width: size, height: size }}
    >
      {/* Lintasan Jalan Berkelok & Tebing Ngarai */}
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
              fill={obs.type === 'cliff' ? 'rgba(148,163,184,0.45)' : 'rgba(100,116,139,0.55)'}
              stroke="rgba(255,255,255,0.16)"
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
              stroke={road.id.includes('bobolan') ? 'rgba(56,189,248,0.45)' : 'rgba(251,191,36,0.42)'}
              strokeWidth={3.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })}
      </svg>

      {/* Penanda Zona Rumput Bersembunyi */}
      {GRASS_PATCHES.map((patch) => {
        const px = toMinimap(patch.x);
        const py = toMinimap(patch.z);
        const rPx = Math.max(4, (patch.radius / ARENA_SIZE) * size * 2);
        return (
          <div
            key={patch.id}
            className="absolute rounded-full bg-emerald-500/45 -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${px}px`, top: `${py}px`, width: `${rPx}px`, height: `${rPx}px` }}
          />
        );
      })}

      {/* Titik Pemain */}
      {players.map((p) => {
        if (p.isDead) return null;
        const isLocal = p.id === localPlayerId;
        if (!isLocal && p.isHiddenInGrass && localPlayer) {
          const dist = Math.hypot(p.x - localPlayer.x, p.z - localPlayer.z);
          if (dist > GAME_CONSTANTS.GRASS_PROXIMITY_DETECT) return null;
        }

        const x = toMinimap(p.x);
        const y = toMinimap(p.z);

        return (
          <div
            key={p.id}
            className={`absolute rounded-full -translate-x-1/2 -translate-y-1/2 transition-transform duration-100 ${
              isLocal
                ? 'w-3 h-3 bg-amber-400 border-2 border-white z-10 shadow-[0_0_6px_#facc15]'
                : 'w-2 h-2 bg-rose-500 border border-white/80'
            }`}
            style={{ left: `${x}px`, top: `${y}px` }}
          />
        );
      })}

      <span className="absolute top-0.5 left-1/2 -translate-x-1/2 text-[9px] font-black text-white/60">
        U
      </span>
    </div>
  );
};
