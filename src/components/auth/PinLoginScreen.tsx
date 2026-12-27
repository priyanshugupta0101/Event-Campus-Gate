import { useCallback, useEffect, useState } from 'react';
import { Delete, KeyRound } from 'lucide-react';
import type { EventSettings } from '../../types/esummit';
import { playErrorTone, playKeyTap, playSoftPress } from '../../utils/sound';
import { BrandMark } from '../common/BrandMark';

export type LoginRoleTab = 'member' | 'super_admin';

interface PinLoginScreenProps {
  settings: EventSettings;
  isCloudMode?: boolean;
  onSubmitPin: (role: LoginRoleTab, pin: string) => Promise<string | null>;
}

export function PinLoginScreen({ settings, onSubmitPin }: PinLoginScreenProps) {
  const [role, setRole] = useState<LoginRoleTab>('member');
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shakeTick, setShakeTick] = useState(0);

  const attemptLogin = useCallback(
    async (candidate: string) => {
      if (candidate.length !== 4 || submitting) return;
      setSubmitting(true);
      setError(null);
      try {
        const errMessage = await onSubmitPin(role, candidate);
        if (errMessage) {
          setError(errMessage);
          setPin('');
          setShakeTick((t) => t + 1);
          playErrorTone();
        }
      } catch {
        setError('Unable to verify PIN. Try again.');
        setPin('');
        setShakeTick((t) => t + 1);
        playErrorTone();
      } finally {
        setSubmitting(false);
      }
    },
    [onSubmitPin, role, submitting]
  );

  const pressDigit = useCallback(
    (digit: string) => {
      if (submitting || pin.length >= 4) return;
      playKeyTap();
      const next = pin + digit;
      setError(null);
      setPin(next);
      if (next.length === 4) {
        void attemptLogin(next);
      }
    },
    [attemptLogin, pin, submitting]
  );

  const pressBackspace = useCallback(() => {
    if (submitting) return;
    playSoftPress();
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  }, [submitting]);

  const pressClear = useCallback(() => {
    if (submitting) return;
    playSoftPress();
    setError(null);
    setPin('');
  }, [submitting]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        pressDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        pressBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        pressClear();
      } else if (e.key === 'Enter' && pin.length === 4) {
        e.preventDefault();
        void attemptLogin(pin);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [attemptLogin, pin, pressBackspace, pressClear, pressDigit]);

  const switchRole = (nextRole: LoginRoleTab) => {
    playSoftPress();
    setRole(nextRole);
    setPin('');
    setError(null);
  };

  const keypadDigits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div className="min-h-screen bg-transparent flex flex-col">
      <header className="h-14 px-6 border-b border-[#D8CEBB] bg-[#FAF6EF]/90 backdrop-blur-md flex items-center">
        <BrandMark settings={settings} size="header" />
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[380px] paper-card rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-zinc-200 bg-[#FAF6EF] flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#2E4A3F] text-[#FAF6EF] flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-bold tracking-tight text-zinc-900 leading-tight">
                Desk Sign In
              </h1>
              <p className="text-xs text-zinc-500 leading-tight mt-0.5">
                {role === 'super_admin'
                  ? 'Enter CTO / DTO 4-digit PIN'
                  : 'Enter team member 4-digit PIN'}
              </p>
            </div>
          </div>

          <div className="p-6 space-y-5 bg-[#FAF6EF]">
            <div
              className="grid grid-cols-2 gap-1 p-1 bg-[#ECE5D8] border border-[#D8CEBB] rounded-lg"
              role="tablist"
              aria-label="Select login panel"
            >
              <button
                type="button"
                role="tab"
                aria-selected={role === 'member'}
                onClick={() => switchRole('member')}
                className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  role === 'member'
                    ? 'bg-[#FAF6EF] text-[#2E4A3F] font-semibold shadow-xs border border-[#D8CEBB]/70'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                Team Member
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={role === 'super_admin'}
                onClick={() => switchRole('super_admin')}
                className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  role === 'super_admin'
                    ? 'bg-[#FAF6EF] text-[#2E4A3F] font-semibold shadow-xs border border-[#D8CEBB]/70'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                Super Admin
              </button>
            </div>

            <div className="space-y-2.5">
              <div
                key={shakeTick}
                className={`grid grid-cols-4 gap-2.5 ${shakeTick > 0 && error ? 'animate-soft-shake' : ''}`}
                aria-label="4-digit PIN entry"
              >
                {[0, 1, 2, 3].map((slot) => {
                  const filled = slot < pin.length;
                  const active = slot === pin.length && !submitting;
                  return (
                    <div
                      key={slot}
                      className={`h-14 rounded-lg border flex items-center justify-center font-mono text-2xl font-semibold transition-colors ${
                        error
                          ? 'border-red-300 bg-red-50 text-red-700'
                          : active
                            ? 'border-[#2E4A3F] bg-[#FCF9F4] text-zinc-900 shadow-[0_0_0_3px_rgba(46,74,63,0.14)]'
                            : filled
                              ? 'border-[#2E4A3F]/60 bg-[#FCF9F4] text-[#2E4A3F]'
                              : 'border-[#D8CEBB] bg-[#F3EEE4]/65 text-zinc-300'
                      }`}
                    >
                      {filled ? '•' : ''}
                    </div>
                  );
                })}
              </div>

              <div className="min-h-[18px] text-center">
                {submitting ? (
                  <p className="text-xs text-[#2E4A3F] font-medium">Checking PIN...</p>
                ) : error ? (
                  <p className="text-xs font-medium text-red-700" role="alert">
                    {error}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {keypadDigits.map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => pressDigit(digit)}
                  disabled={submitting}
                  className="tactile-key h-12 rounded-lg text-base font-semibold font-mono tabular-nums text-zinc-900 cursor-pointer disabled:opacity-50"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                onClick={pressClear}
                disabled={submitting || pin.length === 0}
                className="tactile-key h-12 rounded-lg text-xs font-medium text-zinc-600 cursor-pointer disabled:opacity-40"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => pressDigit('0')}
                disabled={submitting}
                className="tactile-key h-12 rounded-lg text-base font-semibold font-mono tabular-nums text-zinc-900 cursor-pointer disabled:opacity-50"
              >
                0
              </button>
              <button
                type="button"
                onClick={pressBackspace}
                disabled={submitting || pin.length === 0}
                aria-label="Delete last digit"
                className="tactile-key h-12 rounded-lg flex items-center justify-center text-zinc-700 cursor-pointer disabled:opacity-40"
              >
                <Delete className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
