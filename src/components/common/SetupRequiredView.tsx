import { AlertCircle, X } from 'lucide-react';
import {
  OPTIONAL_FIREBASE_ENV_VARS,
  REQUIRED_FIREBASE_ENV_VARS,
} from '../../config/firebase';

interface SetupRequiredViewProps {
  errorMessage: string | null;
  missingVars: string[];
  onClose?: () => void;
}

export function SetupRequiredView({ errorMessage, missingVars, onClose }: SetupRequiredViewProps) {
  const varsToDisplay =
    missingVars.length > 0 ? missingVars : [...REQUIRED_FIREBASE_ENV_VARS];

  const card = (
    <div className="max-w-2xl w-full bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">
              Enable Cloud Sync & Google Sheets on Vercel
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {errorMessage ||
                'Your app is currently running in local browser mode. To sync check-ins across multiple phones and connect Google Sheets, add your Firebase environment variables in Vercel and redeploy.'}
            </p>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup guide"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="space-y-3 pt-2 border-t border-slate-200">
        <h2 className="text-sm font-semibold text-slate-900">
          1. Add these environment variables in Vercel
        </h2>
        <p className="text-xs text-slate-600">
          Open your Vercel project → Settings → Environment Variables, add each value from your local{' '}
          <span className="font-mono text-slate-800">firebase-applet-config.json</span> (or Firebase Console → Project Settings), and redeploy:
        </p>
        <div className="bg-slate-950 text-slate-100 rounded-lg p-4 font-mono text-xs space-y-1.5 overflow-x-auto">
          {varsToDisplay.map((key) => (
            <div key={key} className="whitespace-nowrap">
              <span className="text-blue-300">{key}</span>=your-value-here
            </div>
          ))}
          {OPTIONAL_FIREBASE_ENV_VARS.map((key) => (
            <div key={key} className="whitespace-nowrap text-slate-400">
              <span>{key}</span>=optional-or-your-database-id
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-2 pt-2 border-t border-slate-200">
        <h2 className="text-sm font-semibold text-slate-900">
          2. Authorize your Vercel domain for Google Sign-In
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          In Firebase Console → Authentication → Settings → Authorized domains, add your deployed Vercel domain (for example,{' '}
          <span className="font-mono text-slate-800">your-app.vercel.app</span>) so organizer sign-in works without popup errors.
        </p>
      </div>

      {onClose && (
        <div className="flex justify-end pt-2 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Back to Local Mode
          </button>
        </div>
      )}
    </div>
  );

  if (onClose) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 overflow-y-auto"
        role="dialog"
        aria-modal="true"
      >
        {card}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="border-b border-slate-200 bg-white px-6 h-16 flex items-center">
        <span className="text-lg font-bold tracking-tight text-slate-900">CampusGate</span>
      </header>
      <main className="flex-1 flex items-center justify-center p-6">{card}</main>
    </div>
  );
}
