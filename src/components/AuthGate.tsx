import { FileSpreadsheet, QrCode, ShieldCheck } from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';

interface AuthGateProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  errorMessage: string | null;
}

export function AuthGate({ onSignIn, isSigningIn, errorMessage }: AuthGateProps) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="border-b border-slate-200 bg-white px-6 h-16 flex items-center justify-between gap-8">
        <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          CampusGate
        </span>
        <div className="shrink-0">
          <GoogleSignInButton
            onClick={onSignIn}
            disabled={isSigningIn}
            label={isSigningIn ? 'Signing in...' : 'Sign in with Google'}
          />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-3xl w-full bg-white border border-slate-200 rounded-xl p-8 md:p-10 space-y-8">
          <div className="space-y-3 max-w-2xl">
            <p className="text-xs font-medium text-blue-700 tracking-wide">
              College Event Gate Operations
            </p>
            <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
              Verify attendee QR passes at the gate and log attendance automatically
            </h1>
            <p className="text-base text-slate-600 leading-relaxed">
              Scan registered student QR codes via camera, handheld scanner, or image upload, prevent duplicate entries, and store verified records directly in Google Sheets or Excel workbooks.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-200">
            <div className="pt-4 space-y-1.5">
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                <QrCode className="w-4 h-4 text-blue-700 shrink-0" />
                <span>Fast Gate Scanning</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Live webcam or mobile QR verification with instant duplicate-entry detection.
              </p>
            </div>

            <div className="pt-4 space-y-1.5">
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
                <span>Pass Generation</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Import student rosters and issue printable or PNG QR passes with full student details.
              </p>
            </div>

            <div className="pt-4 space-y-1.5">
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                <FileSpreadsheet className="w-4 h-4 text-blue-700 shrink-0" />
                <span>Google Sheets & Excel</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Append every check-in to a linked Google Sheet or export clean .xlsx reports.
              </p>
            </div>
          </div>

          {errorMessage && (
            <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700">
              {errorMessage}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <GoogleSignInButton
              onClick={onSignIn}
              disabled={isSigningIn}
              label={isSigningIn ? 'Signing in...' : 'Sign in with Google'}
            />
            <span className="text-xs text-slate-500">
              Sign in with your Google account to manage events and sync Google Sheets.
            </span>
          </div>
        </div>
      </main>
    </div>
  );
}
