import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Download, ExternalLink, FilePlus2, RefreshCw, Unlink } from 'lucide-react';
import type { CheckInRecord, EventSettings, Registration, TeamMember } from '../../types/esummit';
import {
  createLiveEventSpreadsheet,
  extractSpreadsheetId,
  syncDataToGoogleSpreadsheet,
  WorkspaceAuthError,
} from '../../services/googleWorkspaceService';
import { exportFullWorkbookExcel } from '../../utils/sheetParser';
import { isSafeExternalUrl } from '../../utils/security';
import { GoogleConnectButton } from '../common/GoogleConnectButton';
import { ConfirmActionModal } from './ConfirmActionModal';

interface SheetSyncTabProps {
  settings: EventSettings;
  registrations: Registration[];
  members: TeamMember[];
  checkIns: CheckInRecord[];
  googleEmail: string | null;
  googleToken: string | null;
  isConnectingGoogle: boolean;
  googleError?: string | null;
  onConnectGoogle: () => Promise<void>;
  onDisconnectGoogle: () => Promise<void>;
  onAuthExpired: () => void;
  onSaveSettings: (next: EventSettings) => Promise<void>;
}

export function SheetSyncTab({
  settings,
  registrations,
  members,
  checkIns,
  googleEmail,
  googleToken,
  isConnectingGoogle,
  googleError,
  onConnectGoogle,
  onDisconnectGoogle,
  onAuthExpired,
  onSaveSettings,
}: SheetSyncTabProps) {
  const [sheetLink, setSheetLink] = useState(settings.sheetLink);
  const [driveLink, setDriveLink] = useState(settings.driveLink);
  const [excelFileName, setExcelFileName] = useState(settings.excelFileName);
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [confirmSyncOpen, setConfirmSyncOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setSheetLink(settings.sheetLink);
    setDriveLink(settings.driveLink);
    setExcelFileName(settings.excelFileName);
  }, [settings.sheetLink, settings.driveLink, settings.excelFileName]);

  const isConnected = Boolean(googleToken && googleEmail);
  const spreadsheetId = extractSpreadsheetId(sheetLink || settings.sheetLink);

  const handleSaveLinks = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      if (sheetLink.trim() && !isSafeExternalUrl(sheetLink)) {
        throw new Error('Sheet link must start with https://');
      }
      if (driveLink.trim() && !isSafeExternalUrl(driveLink)) {
        throw new Error('Drive link must start with https://');
      }
      await onSaveSettings({
        ...settings,
        sheetLink: sheetLink.trim(),
        driveLink: driveLink.trim(),
        excelFileName: excelFileName.trim() || 'esummit-attendance',
      });
      setStatusMsg('Links saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save links.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSheet = async () => {
    if (!googleToken) return;
    setCreating(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const created = await createLiveEventSpreadsheet({
        accessToken: googleToken,
        settings,
        registrations,
        members,
        checkIns,
      });
      setSheetLink(created.spreadsheetUrl);
      await onSaveSettings({
        ...settings,
        sheetLink: created.spreadsheetUrl,
        excelFileName: excelFileName.trim() || 'esummit-attendance',
      });
      setStatusMsg(`Created "${created.title}" with ${registrations.length} rows synced.`);
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        onAuthExpired();
      }
      setErrorMsg(err instanceof Error ? err.message : 'Could not create Google Sheet.');
    } finally {
      setCreating(false);
    }
  };

  const executeSync = async () => {
    setConfirmSyncOpen(false);
    if (!googleToken || !spreadsheetId) return;
    setSyncing(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await syncDataToGoogleSpreadsheet({
        accessToken: googleToken,
        spreadsheetId,
        registrations,
        members,
        checkIns,
      });
      setStatusMsg(`Updated "${res.title}" (${res.rowCount} registrations, team report, and logs).`);
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        onAuthExpired();
      }
      setErrorMsg(err instanceof Error ? err.message : 'Google Sheet sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900">Sheets &amp; Export</h1>
          <p className="text-xs text-zinc-500 mt-0.5">
            Download the complete workbook to your Downloads folder or sync live with Google Sheets.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportFullWorkbookExcel({ settings, registrations, members, checkIns, format: 'csv' })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-md hover:bg-zinc-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download CSV
          </button>
          <button
            type="button"
            onClick={() =>
              exportFullWorkbookExcel({ settings, registrations, members, checkIns, format: 'xlsx' })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download Excel (.xlsx)
          </button>
        </div>
      </div>

      <section className="bg-white border border-zinc-200 rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {isConnected ? (
            <>
              <div className="flex items-center gap-2.5 text-sm text-zinc-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  Connected as <strong className="font-semibold">{googleEmail}</strong>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => void handleCreateSheet()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  {creating ? 'Creating...' : 'Create Google Sheet'}
                </button>
                <button
                  type="button"
                  disabled={!spreadsheetId || syncing}
                  onClick={() => setConfirmSyncOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-900 bg-zinc-100 border border-zinc-300 rounded-md hover:bg-zinc-200 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  {syncing ? 'Syncing...' : 'Sync Now'}
                </button>
                <button
                  type="button"
                  disabled={isConnectingGoogle}
                  onClick={() => void onConnectGoogle()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-md hover:bg-zinc-50 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {isConnectingGoogle ? 'Opening...' : 'Switch Account'}
                </button>
                <button
                  type="button"
                  onClick={() => void onDisconnectGoogle()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-md hover:bg-zinc-50 cursor-pointer"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  Disconnect
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-zinc-900">
                  Connect Google Sheets &amp; Drive
                </p>
                <p className="text-xs text-zinc-500">
                  Create or update your online Google Sheet in one click.
                </p>
              </div>
              <GoogleConnectButton
                label="Connect Google"
                loading={isConnectingGoogle}
                onClick={() => void onConnectGoogle()}
              />
            </>
          )}
        </div>
        {googleError && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3.5 py-2">
            {googleError}
          </p>
        )}
      </section>

      <form onSubmit={(e) => void handleSaveLinks(e)} className="bg-white border border-zinc-200 rounded-lg p-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1" htmlFor="sheet-link-input">
              Google Sheet Link
            </label>
            <div className="flex gap-2">
              <input
                id="sheet-link-input"
                type="url"
                value={sheetLink}
                onChange={(e) => setSheetLink(e.target.value)}
                placeholder="Paste Google Sheet URL or click Create Google Sheet"
                className="flex-1 px-3 py-2 text-sm border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-zinc-900"
              />
              {isSafeExternalUrl(sheetLink) && (
                <a
                  href={sheetLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open Google Sheet"
                  className="p-2.5 border border-zinc-300 rounded-md text-zinc-600 hover:bg-zinc-50"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1" htmlFor="drive-link-input">
              Google Drive Folder Link
            </label>
            <div className="flex gap-2">
              <input
                id="drive-link-input"
                type="url"
                value={driveLink}
                onChange={(e) => setDriveLink(e.target.value)}
                placeholder="https://drive.google.com/drive/folders/..."
                className="flex-1 px-3 py-2 text-sm border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-zinc-900"
              />
              {isSafeExternalUrl(driveLink) && (
                <a
                  href={driveLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open Drive folder"
                  className="p-2.5 border border-zinc-300 rounded-md text-zinc-600 hover:bg-zinc-50"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1" htmlFor="excel-name-input">
              Excel Download Filename
            </label>
            <input
              id="excel-name-input"
              type="text"
              value={excelFileName}
              onChange={(e) => setExcelFileName(e.target.value)}
              placeholder="esummit-attendance"
              className="w-full px-3 py-2 text-sm font-mono border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-zinc-900"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Links'}
          </button>

          {statusMsg && <span className="text-xs font-medium text-emerald-700">{statusMsg}</span>}
          {errorMsg && <span className="text-xs font-medium text-red-700">{errorMsg}</span>}
        </div>
      </form>

      {confirmSyncOpen && (
        <ConfirmActionModal
          title="Update Google Sheet?"
          description={`Update Registrations (${registrations.length}), Team Report (${members.length}), and Check-In Logs (${checkIns.length}) in your linked Google Sheet?`}
          confirmLabel="Sync Now"
          onConfirm={() => void executeSync()}
          onCancel={() => setConfirmSyncOpen(false)}
        />
      )}
    </div>
  );
}
