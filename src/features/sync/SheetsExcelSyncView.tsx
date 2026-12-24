import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Plus,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { type Attendee, type AttendeeInput, type CollegeEvent } from '../../types/event';
import { exportAttendeesToExcel } from '../../services/excelService';
import {
  createAttendanceSpreadsheet,
  extractSpreadsheetId,
  getSpreadsheetMetadata,
  importAttendeesFromGoogleSheet,
  syncFullRosterToSheet,
} from '../../services/sheetsService';
import { isSafeExternalUrl } from '../../utils/security';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { GoogleSignInButton } from '../../components/auth/GoogleSignInButton';

interface SheetsExcelSyncViewProps {
  event: CollegeEvent;
  attendees: Attendee[];
  accessToken: string | null;
  autoSyncSheets: boolean;
  isLocalMode?: boolean;
  onOpenCloudSetup?: () => void;
  onToggleAutoSync: (enabled: boolean) => void;
  onReconnectGoogle: () => Promise<void>;
  onSaveSheetLink: (sheetId: string, sheetUrl: string) => Promise<void>;
  onBulkImport: (inputs: AttendeeInput[]) => Promise<{ imported: number; skippedDuplicates: number }>;
}

export function SheetsExcelSyncView({
  event,
  attendees,
  accessToken,
  autoSyncSheets,
  isLocalMode = false,
  onOpenCloudSetup,
  onToggleAutoSync,
  onReconnectGoogle,
  onSaveSheetLink,
  onBulkImport,
}: SheetsExcelSyncViewProps) {
  const [sheetInput, setSheetInput] = useState(event.sheetUrl || event.sheetId || '');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmSyncOpen, setConfirmSyncOpen] = useState(false);

  const handleCreateNewSheet = async () => {
    if (!accessToken) {
      setNotice({
        type: 'err',
        text: 'Please connect Google Sheets first using the Sign in with Google button.',
      });
      return;
    }

    setBusyAction('creating');
    setNotice(null);
    try {
      const meta = await createAttendanceSpreadsheet(accessToken, event, attendees);
      await onSaveSheetLink(meta.spreadsheetId, meta.spreadsheetUrl);
      setSheetInput(meta.spreadsheetUrl);
      setNotice({
        type: 'ok',
        text: `Created "${meta.title}" with ${attendees.length} attendees synced.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to create Google Spreadsheet.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleLinkExistingSheet = async (e: FormEvent) => {
    e.preventDefault();
    const extracted = extractSpreadsheetId(sheetInput);
    if (!extracted) {
      setNotice({ type: 'err', text: 'Paste a valid Google Sheets URL or Spreadsheet ID.' });
      return;
    }

    setBusyAction('linking');
    setNotice(null);
    try {
      if (accessToken) {
        const meta = await getSpreadsheetMetadata(accessToken, extracted);
        await onSaveSheetLink(meta.spreadsheetId, meta.spreadsheetUrl);
        setSheetInput(meta.spreadsheetUrl);
        setNotice({
          type: 'ok',
          text: `Connected to "${meta.title}" (${meta.sheetTitles.join(', ')}).`,
        });
      } else {
        const fallbackUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(extracted)}/edit`;
        await onSaveSheetLink(extracted, fallbackUrl);
        setSheetInput(fallbackUrl);
        setNotice({
          type: 'ok',
          text: 'Saved Google Sheet link. Connect Google Sheets below to sync or import rows.',
        });
      }
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to access that Google Sheet.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmedFullSync = async () => {
    if (!accessToken || !event.sheetId) return;
    setBusyAction('syncing');
    setNotice(null);
    try {
      const res = await syncFullRosterToSheet(accessToken, event.sheetId, attendees);
      setConfirmSyncOpen(false);
      setNotice({
        type: 'ok',
        text: `Synced ${res.rowCount} attendee rows to tab "${res.sheetTitle}".`,
      });
    } catch (err) {
      setConfirmSyncOpen(false);
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to sync roster to Google Sheets.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportFromSheet = async () => {
    if (!accessToken || !event.sheetId) {
      setNotice({
        type: 'err',
        text: 'Connect Google Sheets and link a spreadsheet first.',
      });
      return;
    }

    setBusyAction('importing');
    setNotice(null);
    try {
      const res = await importAttendeesFromGoogleSheet(accessToken, event.sheetId);
      if (res.attendees.length === 0) {
        setNotice({
          type: 'err',
          text: `No attendee rows found in "${res.sheetTitle}". Make sure row 1 has headers like Full Name, Roll Number, Email.`,
        });
        return;
      }
      const imported = await onBulkImport(res.attendees);
      setNotice({
        type: 'ok',
        text: `Imported ${imported.imported} attendees from "${res.sheetTitle}"${
          imported.skippedDuplicates > 0 ? ` (${imported.skippedDuplicates} duplicates skipped)` : ''
        }.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to import from Google Sheet.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const checkedInCount = attendees.filter((a) => a.status === 'checked_in').length;
  const safeSheetUrl = isSafeExternalUrl(event.sheetUrl) ? event.sheetUrl : '';
  const safeFormUrl = isSafeExternalUrl(event.googleFormUrl) ? event.googleFormUrl : '';

  return (
    <div className="space-y-6">
      {notice && (
        <div
          className={`text-xs rounded-xl px-4 py-3 border ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900">
                Google Sheets & Form Response Sync
              </h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                Store every verified QR check-in into a Google Sheet automatically, or import registrations from your Google Form response spreadsheet.
              </p>
            </div>

            {isLocalMode ? (
              <button
                type="button"
                onClick={onOpenCloudSetup}
                className="px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Cloud Sync Guide
              </button>
            ) : accessToken ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="w-4 h-4" />
                Google Sheets Connected
              </span>
            ) : (
              <GoogleSignInButton
                onClick={() => void onReconnectGoogle()}
                label="Connect Google Sheets"
              />
            )}
          </div>

          {isLocalMode ? (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 text-xs text-amber-900 leading-relaxed">
              Running in <span className="font-semibold">Local Device Mode</span> — Excel (.xlsx) and CSV downloads work right now without setup. To enable live Google Sheets sync and Google Sign-In on Vercel, click{' '}
              <button
                type="button"
                onClick={onOpenCloudSetup}
                className="underline font-medium cursor-pointer"
              >
                Cloud Sync Guide
              </button>{' '}
              and add your Firebase environment variables in Vercel.
            </div>
          ) : !accessToken ? (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs text-slate-600 leading-relaxed">
              Your Google Sheets access token is kept strictly in memory for security. Click{' '}
              <span className="font-medium text-slate-900">Connect Google Sheets</span> above to authorize spreadsheet creation, live check-in appending, and Google Form sheet imports for this session.
            </div>
          ) : null}

          <div className="pt-2 border-t border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-800">
                  Option 1: Create a dedicated attendance Google Sheet
                </p>
                <p className="text-xs text-slate-500">
                  Creates a spreadsheet with Attendance Roster and Gate Scan Log tabs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCreateNewSheet()}
                disabled={!accessToken || busyAction !== null}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                {busyAction === 'creating' ? 'Creating Sheet...' : 'Create New Google Sheet'}
              </button>
            </div>

            <form onSubmit={handleLinkExistingSheet} className="space-y-2 pt-2 border-t border-slate-200">
              <label
                htmlFor="sheet-url-input"
                className="block text-xs font-semibold text-slate-800"
              >
                Option 2: Link an existing Google Sheet (or Google Form Response Sheet)
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  id="sheet-url-input"
                  type="text"
                  value={sheetInput}
                  onChange={(e) => setSheetInput(e.target.value)}
                  placeholder="Paste https://docs.google.com/spreadsheets/d/... URL or Sheet ID"
                  className="flex-1 min-w-[220px] px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="submit"
                  disabled={busyAction !== null || !sheetInput.trim()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  {busyAction === 'linking' ? 'Linking...' : 'Link Sheet'}
                </button>
              </div>
            </form>
          </div>

          {event.sheetId && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900">Linked Spreadsheet</p>
                  <p className="text-xs font-mono text-slate-500 truncate">{event.sheetId}</p>
                </div>
                {safeSheetUrl && (
                  <a
                    href={safeSheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    Open Google Sheet
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              <label className="flex items-center justify-between gap-4 pt-2 border-t border-slate-200 cursor-pointer">
                <div>
                  <span className="text-xs font-medium text-slate-900 block">
                    Auto-append gate QR check-ins to Google Sheet
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Every verified scan immediately logs a new row with full student details and timestamp.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={autoSyncSheets}
                  onChange={(e) => onToggleAutoSync(e.target.checked)}
                  className="w-4 h-4 accent-blue-700 cursor-pointer"
                />
              </label>

              <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setConfirmSyncOpen(true)}
                  disabled={!accessToken || busyAction !== null || attendees.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {busyAction === 'syncing' ? 'Syncing...' : 'Sync Full Roster to Sheet'}
                </button>

                <button
                  type="button"
                  onClick={() => void handleImportFromSheet()}
                  disabled={!accessToken || busyAction !== null}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {busyAction === 'importing'
                    ? 'Importing...'
                    : 'Import Registrations from Sheet'}
                </button>
              </div>
            </div>
          )}

          {safeFormUrl && (
            <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-xs">
              <span className="text-slate-600">Linked Registration Google Form</span>
              <a
                href={safeFormUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
              >
                Open Google Form
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">Excel & CSV Downloads</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Download formatted Microsoft Excel workbooks with student details, check-in timestamps, gate names, and department turnout summaries.
            </p>
          </div>

          <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 text-xs">
            <div className="p-3.5 flex items-center justify-between">
              <span className="text-slate-600">Registered Attendees</span>
              <span className="font-mono font-semibold tabular-nums text-slate-900">
                {attendees.length}
              </span>
            </div>
            <div className="p-3.5 flex items-center justify-between">
              <span className="text-slate-600">Verified Check-Ins</span>
              <span className="font-mono font-semibold tabular-nums text-emerald-700">
                {checkedInCount}
              </span>
            </div>
            <div className="p-3.5 flex items-center justify-between">
              <span className="text-slate-600">Pending Arrival</span>
              <span className="font-mono font-semibold tabular-nums text-slate-900">
                {attendees.length - checkedInCount}
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => exportAttendeesToExcel(event, attendees, 'all')}
              disabled={attendees.length === 0}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Download Full Attendance Excel (.xlsx)
            </button>

            <button
              type="button"
              onClick={() => exportAttendeesToExcel(event, attendees, 'checked_in')}
              disabled={checkedInCount === 0}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              Download Checked-In Only (.xlsx)
            </button>

            <button
              type="button"
              onClick={() => exportAttendeesToExcel(event, attendees, 'csv')}
              disabled={attendees.length === 0}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              Download Raw CSV (.csv)
            </button>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={confirmSyncOpen}
        title="Overwrite Google Sheet Roster?"
        description="Confirm that you want to update the Attendance Roster tab in your connected Google Spreadsheet with the latest attendance records."
        details={[
          `Spreadsheet ID: ${event.sheetId}`,
          `Rows to write: ${attendees.length} attendee record(s) plus header row`,
          `Includes Pass Code, Name, Roll No, Email, Phone, Dept, Year, Status, Gate, and Timestamp`,
        ]}
        confirmLabel="Sync to Google Sheet"
        variant="primary"
        busy={busyAction === 'syncing'}
        onConfirm={() => void handleConfirmedFullSync()}
        onCancel={() => setConfirmSyncOpen(false)}
      />
    </div>
  );
}
