import React, { useRef, useState, useCallback } from 'react';

interface VirtualJoystickProps {
  onMove: (x: number, z: number) => void;
  size?: number;
}

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({
  onMove,
  size = 120,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [knobPos, setKnobPos] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);
  const touchIdRef = useRef<number | null>(null);

  const radius = size / 2;
  const maxDistance = radius - 18;

  const handlePointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    setActive(true);
    touchIdRef.current = e.pointerId;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Abaikan pada browser lama yang tidak mendukung pointer capture
    }
    updateKnob(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!active || touchIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateKnob(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (touchIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    setActive(false);
    touchIdRef.current = null;
    setKnobPos({ x: 0, y: 0 });
    onMove(0, 0);
  };

  const updateKnob = useCallback((clientX: number, clientY: number) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    const dx = clientX - centerX;
    const dy = clientY - centerY;
    const dist = Math.hypot(dx, dy);

    if (dist === 0) {
      setKnobPos({ x: 0, y: 0 });
      onMove(0, 0);
      return;
    }

    const angle = Math.atan2(dy, dx);
    const clampedDist = Math.min(dist, maxDistance);
    const clampedX = Math.cos(angle) * clampedDist;
    const clampedY = Math.sin(angle) * clampedDist;

    setKnobPos({ x: clampedX, y: clampedY });

    // Emisikan vektor (X, Z di dunia 3D: dx -> X, dy -> Z)
    const normalizedDist = clampedDist / maxDistance;
    onMove(Math.cos(angle) * normalizedDist, Math.sin(angle) * normalizedDist);
  }, [maxDistance, onMove]);

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className="relative rounded-full bg-slate-900/60 backdrop-blur-md border-2 border-white/20 shadow-xl touch-none select-none flex items-center justify-center cursor-pointer"
      style={{ width: size, height: size }}
    >
      {/* Cincin Petunjuk Arah */}
      <div className="absolute inset-3 rounded-full border border-white/10 pointer-events-none" />

      {/* Knob Joystick */}
      <div
        className="w-14 h-14 rounded-full bg-gradient-to-tr from-sky-500 to-amber-400 border-2 border-white shadow-lg pointer-events-none transition-transform duration-75"
        style={{
          transform: `translate(${knobPos.x}px, ${knobPos.y}px)`,
        }}
      />
    </div>
  );
};
