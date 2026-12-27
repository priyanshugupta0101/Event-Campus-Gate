import { useEffect, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  Briefcase,
  Compass,
  Globe,
  Handshake,
  Layers,
  Lightbulb,
  Mic,
  Network,
  Presentation,
  Rocket,
  Target,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';

interface InteractiveCanvasBgProps {
  eventName?: string;
}

interface Ripple {
  id: number;
  x: number;
  y: number;
}

const TEXTURE_URL = '/assets/aistudio/bg-texture.jpg.jpg';
const LOGO_URL = '/assets/aistudio/esummit-logo.jpeg.jpeg';

const SUMMIT_ELEMENTS = [
  { Icon: Lightbulb, top: '9%', left: '6%', size: 38, rotate: -10 },
  { Icon: Target, top: '7%', left: '28%', size: 34, rotate: 0 },
  { Icon: Presentation, top: '8%', left: '62%', size: 38, rotate: -5 },
  { Icon: TrendingUp, top: '12%', left: '86%', size: 42, rotate: 6 },
  { Icon: Users, top: '26%', left: '16%', size: 36, rotate: 4 },
  { Icon: Compass, top: '29%', left: '92%', size: 38, rotate: -8 },
  { Icon: Rocket, top: '43%', left: '4%', size: 40, rotate: 12 },
  { Icon: Handshake, top: '48%', left: '78%', size: 40, rotate: -4 },
  { Icon: Briefcase, top: '61%', left: '92%', size: 36, rotate: -6 },
  { Icon: Mic, top: '68%', left: '7%', size: 38, rotate: -6 },
  { Icon: Globe, top: '66%', left: '24%', size: 34, rotate: 5 },
  { Icon: BarChart3, top: '77%', left: '86%', size: 42, rotate: 5 },
  { Icon: Trophy, top: '82%', left: '52%', size: 36, rotate: -3 },
  { Icon: Award, top: '88%', left: '16%', size: 38, rotate: -7 },
  { Icon: Layers, top: '89%', left: '36%', size: 34, rotate: 6 },
  { Icon: Network, top: '87%', left: '72%', size: 38, rotate: 8 },
];

export function InteractiveCanvasBg({ eventName = 'E-Summit 2027' }: InteractiveCanvasBgProps) {
  const baseLayerRef = useRef<HTMLDivElement | null>(null);
  const watermarkRef = useRef<HTMLDivElement | null>(null);
  const emblemsRef = useRef<HTMLDivElement | null>(null);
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
      state.x += dx * 0.12;
      state.y += dy * 0.12;

      if (baseLayerRef.current) {
        baseLayerRef.current.style.transform = `translate3d(${(-state.x * 12).toFixed(1)}px, ${(-state.y * 12).toFixed(1)}px, 0)`;
      }
      if (watermarkRef.current) {
        watermarkRef.current.style.transform = `translate3d(${(-state.x * 18).toFixed(1)}px, ${(-state.y * 18).toFixed(1)}px, 0)`;
      }
      if (emblemsRef.current) {
        emblemsRef.current.style.transform = `translate3d(${(-state.x * 24).toFixed(1)}px, ${(-state.y * 24).toFixed(1)}px, 0)`;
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
      setRipples((prev) => [...prev.slice(-2), { id, x: e.clientX, y: e.clientY }]);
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
      <div
        ref={baseLayerRef}
        className="absolute -inset-8 will-change-transform"
        style={{
          backgroundImage: `url("${TEXTURE_URL}")`,
          backgroundRepeat: 'repeat',
          backgroundSize: '360px auto',
          opacity: 0.34,
          mixBlendMode: 'multiply',
        }}
      />

      <div ref={emblemsRef} className="absolute -inset-6 will-change-transform">
        {SUMMIT_ELEMENTS.map(({ Icon, top, left, size, rotate }, idx) => (
          <div
            key={idx}
            className="absolute"
            style={{
              top,
              left,
              transform: `rotate(${rotate}deg)`,
              color: 'rgba(46, 74, 63, 0.21)',
            }}
          >
            <Icon style={{ width: size, height: size }} strokeWidth={1.35} />
          </div>
        ))}
      </div>

      <div
        ref={watermarkRef}
        className="absolute -inset-8 flex items-center justify-center will-change-transform px-6"
      >
        <img
          src={LOGO_URL}
          alt={eventName}
          referrerPolicy="no-referrer"
          className="w-[min(80vw,860px)] h-auto object-contain"
          style={{
            mixBlendMode: 'multiply',
            opacity: 0.145,
          }}
        />
      </div>

      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(242,237,227,0.04) 0%, rgba(232,224,209,0.3) 100%)',
        }}
      />

      {ripples.map((r) => (
        <span
          key={r.id}
          className="absolute rounded-full border border-[#2E4A3F]/28 animate-ecg-ripple"
          style={{
            left: r.x,
            top: r.y,
            width: 16,
            height: 16,
          }}
        />
      ))}
    </div>
  );
}
