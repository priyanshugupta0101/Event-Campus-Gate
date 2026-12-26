import { useEffect, useState } from 'react';
import type { EventSettings } from '../../types/esummit';

const DEFAULT_LOGO_PATH = '/assets/aistudio/esummit-logo.jpeg.jpeg';

interface BrandMarkProps {
  settings: EventSettings;
  size?: 'header' | 'sidebar' | 'preview';
}

/**
 * Displays the full horizontal event logo without cropping it into a 1:1 square.
 * Automatically falls back cleanly if no custom logo is uploaded or if an image fails to load.
 */
export function BrandMark({ settings, size = 'header' }: BrandMarkProps) {
  const [customBroken, setCustomBroken] = useState(false);
  const [defaultBroken, setDefaultBroken] = useState(false);
  const [ratio, setRatio] = useState<number | null>(null);

  useEffect(() => {
    setCustomBroken(false);
    setRatio(null);
  }, [settings.logoDataUrl]);

  const customSrc = settings.logoDataUrl && !customBroken ? settings.logoDataUrl : '';
  const src = customSrc || (!defaultBroken ? DEFAULT_LOGO_PATH : '');
  const isWide = !customSrc || ratio === null || ratio >= 1.8;

  const imgHeightClass =
    size === 'preview'
      ? 'h-10 max-w-[260px]'
      : size === 'sidebar'
        ? 'h-7 max-w-full'
        : 'h-7 max-w-[200px]';

  if (src) {
    return (
      <div className="flex items-center gap-2.5 min-w-0">
        <img
          src={src}
          alt={settings.eventName}
          referrerPolicy="no-referrer"
          onLoad={(e) => {
            const el = e.currentTarget;
            if (el.naturalWidth > 0 && el.naturalHeight > 0) {
              setRatio(el.naturalWidth / el.naturalHeight);
            }
          }}
          onError={() => {
            if (customSrc) setCustomBroken(true);
            else setDefaultBroken(true);
          }}
          className={`${imgHeightClass} w-auto object-contain shrink-0 mix-blend-multiply`}
        />
        {!isWide && size !== 'preview' && (
          <span className="font-display font-bold text-sm tracking-tight text-zinc-900 whitespace-nowrap truncate">
            {settings.eventName}
          </span>
        )}
      </div>
    );
  }

  if (size === 'preview') {
    return (
      <div className="h-10 px-3 rounded bg-zinc-100 border border-zinc-200 flex items-center justify-center font-display font-bold text-zinc-600 text-xs whitespace-nowrap">
        {settings.eventName}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <div className="w-7 h-7 rounded bg-zinc-900 text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
        eS
      </div>
      <span className="font-display font-bold text-sm tracking-tight text-zinc-900 whitespace-nowrap truncate">
        {settings.eventName}
      </span>
    </div>
  );
}
