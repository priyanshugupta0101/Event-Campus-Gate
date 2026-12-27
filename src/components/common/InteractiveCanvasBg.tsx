import { useEffect, useRef, useState } from 'react';

interface InteractiveCanvasBgProps {
  eventName?: string;
}

interface Ripple {
  id: number;
  x: number;
  y: number;
}

export function InteractiveCanvasBg(_props: InteractiveCanvasBgProps) {
  const glowRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [ripples, setRipples] = useState<Ripple[]>([]);

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    const state = {
      x: 0,
      y: 0,
      tx: 0,
      ty: 0,
      rafId: 0,
      running: false,
    };

    const tick = () => {
      const dx = state.tx - state.x;
      const dy = state.ty - state.y;
      state.x += dx * 0.1;
      state.y += dy * 0.1;

      if (glowRef.current) {
        glowRef.current.style.transform = `translate3d(${(state.x * 24).toFixed(1)}px, ${(state.y * 18).toFixed(1)}px, 0)`;
      }
      if (gridRef.current) {
        gridRef.current.style.transform = `translate3d(${(-state.x * 8).toFixed(1)}px, ${(-state.y * 8).toFixed(1)}px, 0)`;
      }

      if (Math.abs(dx) > 0.002 || Math.abs(dy) > 0.002) {
        state.rafId = window.requestAnimationFrame(tick);
      } else {
        state.running = false;
      }
    };

    const startLoop = () => {
      if (!state.running) {
        state.running = true;
        state.rafId = window.requestAnimationFrame(tick);
      }
    };

    const handleMove = (e: PointerEvent) => {
      state.tx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      state.ty = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      startLoop();
    };

    const handleLeave = () => {
      state.tx = 0;
      state.ty = 0;
      startLoop();
    };

    const handleDown = (e: PointerEvent) => {
      const id = Date.now() + Math.random();
      setRipples((prev) => [...prev.slice(-1), { id, x: e.clientX, y: e.clientY }]);
      window.setTimeout(() => {
        setRipples((prev) => prev.filter((r) => r.id !== id));
      }, 640);
    };

    window.addEventListener('pointermove', handleMove, { passive: true });
    document.addEventListener('pointerleave', handleLeave);
    window.addEventListener('pointerdown', handleDown, { passive: true });

    return () => {
      window.cancelAnimationFrame(state.rafId);
      window.removeEventListener('pointermove', handleMove);
      document.removeEventListener('pointerleave', handleLeave);
      window.removeEventListener('pointerdown', handleDown);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden bg-[#F2EDE3]"
    >
      {/* Subtle architectural dot-grid surface matching the warm-paper cards */}
      <div
        ref={gridRef}
        className="absolute -inset-6 will-change-transform"
        style={{
          backgroundImage:
            'radial-gradient(rgba(40, 36, 30, 0.11) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
          opacity: 0.72,
        }}
      />

      {/* Soft ambient forest & warm-stone lighting so elevated paper cards pop gently */}
      <div
        ref={glowRef}
        className="absolute -inset-12 will-change-transform"
        style={{
          background:
            'radial-gradient(circle at 14% 12%, rgba(46, 74, 63, 0.085) 0%, transparent 46%), radial-gradient(circle at 86% 84%, rgba(40, 36, 30, 0.07) 0%, transparent 50%), radial-gradient(circle at 52% 48%, rgba(250, 246, 239, 0.45) 0%, transparent 62%)',
        }}
      />

      {/* Gentle edge vignette to ground the workspace */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at center, transparent 48%, rgba(216, 206, 187, 0.34) 100%)',
        }}
      />

      {/* Subtle click ripple tinted with deep forest green */}
      {ripples.map((r) => (
        <span
          key={r.id}
          className="absolute rounded-full border border-[#2E4A3F]/20 animate-ecg-ripple"
          style={{
            left: r.x,
            top: r.y,
            width: 14,
            height: 14,
          }}
        />
      ))}
    </div>
  );
}
