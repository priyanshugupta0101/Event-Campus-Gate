import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { playSoftPress } from '../../utils/sound';

export interface SubtleSelectOption {
  value: string;
  label: string;
}

interface SubtleSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SubtleSelectOption[];
  ariaLabel?: string;
  className?: string;
}

export function SubtleSelect({
  value,
  onChange,
  options,
  ariaLabel,
  className = '',
}: SubtleSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const selected = options.find((opt) => opt.value === value) || options[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => {
          playSoftPress();
          setOpen((prev) => !prev);
        }}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-zinc-800 bg-[#FAF6EF] border border-zinc-300 rounded-md hover:border-zinc-400 hover:bg-[#FCF9F4] cursor-pointer shadow-[0_1px_0_rgba(255,252,245,0.85)_inset,0_1px_2px_rgba(40,36,30,0.05)]"
      >
        <span className="truncate">{selected?.label}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-zinc-500 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 mt-1.5 z-40 py-1 bg-[#FAF6EF] border border-zinc-300 rounded-md shadow-[0_10px_28px_-10px_rgba(40,36,30,0.18)] max-h-56 overflow-y-auto"
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <li key={opt.value} role="option" aria-selected={isSelected}>
                <button
                  type="button"
                  onClick={() => {
                    playSoftPress();
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[#ECE5D8] text-zinc-900 font-semibold'
                      : 'text-zinc-700 hover:bg-[#F3EEE4] hover:text-zinc-900'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-[#2E4A3F] shrink-0" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
