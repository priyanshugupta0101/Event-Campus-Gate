import { useCallback, useEffect, useState } from 'react';
import { Delete } from 'lucide-react';
import type { EventSettings } from '../../types/esummit';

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
        }
      } catch {
        setError('Unable to verify PIN. Try again.');
        setPin('');
      } finally {
        setSubmitting(false);
      }
    },
    [onSubmitPin, role, submitting]
  );

  const pressDigit = useCallback(
    (digit: string) => {
      if (submitting || pin.length >= 4) return;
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
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  }, [submitting]);

  const pressClear = useCallback(() => {
    if (submitting) return;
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
    setRole(nextRole);
    setPin('');
    setError(null);
  };

  const keypadDigits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div className="min-h-screen bg-transparent flex flex-col">
      <header className="h-14 px-6 border-b border-zinc-200 bg-white flex items-center">
        <div className="flex items-center gap-2.5 min-w-0">
          {settings.logoDataUrl ? (
            <img
              src={settings.logoDataUrl}
              alt={settings.eventName}
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded object-cover border border-zinc-200 shrink-0"
            />
          ) : (
            <div className="w-7 h-7 rounded bg-zinc-900 text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
              eS
            </div>
          )}
          <span className="font-display font-bold text-sm tracking-tight text-zinc-900 whitespace-nowrap truncate">
            {settings.eventName}
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[360px] bg-white border border-zinc-200 rounded-lg p-6 space-y-6">
          <div className="space-y-1">
            <h1 className="text-lg font-bold tracking-tight text-zinc-900">
              Desk Sign In
            </h1>
            <p className="text-xs text-zinc-500">
              {role === 'super_admin'
                ? 'CTO / DTO 4-digit PIN'
                : 'Team member 4-digit PIN'}
            </p>
          </div>

          <div
            className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 rounded-md"
            role="tablist"
            aria-label="Select login panel"
          >
            <button
              type="button"
              role="tab"
              aria-selected={role === 'member'}
              onClick={() => switchRole('member')}
              className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                role === 'member'
                  ? 'bg-white text-zinc-900 shadow-xs'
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
              className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                role === 'super_admin'
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Super Admin
            </button>
          </div>

          <div className="space-y-2.5">
            <div className="grid grid-cols-4 gap-2.5" aria-label="4-digit PIN entry">
              {[0, 1, 2, 3].map((slot) => {
                const filled = slot < pin.length;
                const active = slot === pin.length && !submitting;
                return (
                  <div
                    key={slot}
                    className={`h-13 rounded-md border flex items-center justify-center font-mono text-xl font-semibold transition-colors ${
                      error
                        ? 'border-red-300 bg-red-50 text-red-700'
                        : active
                          ? 'border-zinc-900 bg-zinc-50 text-zinc-900'
                          : filled
                            ? 'border-zinc-700 bg-zinc-50 text-zinc-900'
                            : 'border-zinc-200 bg-white text-zinc-300'
                    }`}
                  >
                    {filled ? '•' : ''}
                  </div>
                );
              })}
            </div>

            <div className="min-h-[18px] text-center">
              {submitting ? (
                <p className="text-xs text-zinc-500">Checking PIN...</p>
              ) : error ? (
                <p className="text-xs font-medium text-red-700" role="alert">
                  {error}
                </p>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {keypadDigits.map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => pressDigit(digit)}
                disabled={submitting}
                className="h-11 rounded-md border border-zinc-200 bg-white hover:bg-zinc-50 active:bg-zinc-100 text-base font-semibold font-mono tabular-nums text-zinc-900 transition-colors cursor-pointer disabled:opacity-50"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              onClick={pressClear}
              disabled={submitting || pin.length === 0}
              className="h-11 rounded-md border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-xs font-medium text-zinc-600 transition-colors cursor-pointer disabled:opacity-40"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => pressDigit('0')}
              disabled={submitting}
              className="h-11 rounded-md border border-zinc-200 bg-white hover:bg-zinc-50 active:bg-zinc-100 text-base font-semibold font-mono tabular-nums text-zinc-900 transition-colors cursor-pointer disabled:opacity-50"
            >
              0
            </button>
            <button
              type="button"
              onClick={pressBackspace}
              disabled={submitting || pin.length === 0}
              aria-label="Delete last digit"
              className="h-11 rounded-md border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 flex items-center justify-center text-zinc-700 transition-colors cursor-pointer disabled:opacity-40"
            >
              <Delete className="w-4 h-4" />
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
