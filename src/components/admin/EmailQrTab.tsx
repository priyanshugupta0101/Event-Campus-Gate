import { useEffect, useState } from 'react';
import { CheckCircle2, Download, Mail, RefreshCw, Send, Unlink } from 'lucide-react';
import type { EmailStatus, EventSettings, Registration } from '../../types/esummit';
import {
  sendStampPassViaGmail,
  WorkspaceAuthError,
} from '../../services/googleWorkspaceService';
import { renderQrStampDataUrl } from '../../utils/qrStamp';
import { exportMailMergeCsv } from '../../utils/sheetParser';
import { GoogleConnectButton } from '../common/GoogleConnectButton';
import { ConfirmActionModal } from './ConfirmActionModal';

interface EmailQrTabProps {
  settings: EventSettings;
  registrations: Registration[];
  googleEmail: string | null;
  googleToken: string | null;
  isConnectingGoogle: boolean;
  onConnectGoogle: () => Promise<void>;
  onDisconnectGoogle: () => Promise<void>;
  onAuthExpired: () => void;
  onSaveSettings: (next: EventSettings) => Promise<void>;
  onUpdateEmailStatus: (id: string, status: EmailStatus) => Promise<void>;
}

export function EmailQrTab({
  settings,
  registrations,
  googleEmail,
  googleToken,
  isConnectingGoogle,
  onConnectGoogle,
  onDisconnectGoogle,
  onAuthExpired,
  onSaveSettings,
  onUpdateEmailStatus,
}: EmailQrTabProps) {
  const [subject, setSubject] = useState(settings.emailSubject);
  const [message, setMessage] = useState(settings.emailMessage);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pendingConfirm, setPendingConfirm] = useState<Registration[] | null>(null);
  const [sending, setSending] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [summary, setSummary] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState('');
  const [previewQrUrl, setPreviewQrUrl] = useState('');

  const isConnected = Boolean(googleToken && googleEmail);
  const isPersonalGmail = Boolean(
    googleEmail && googleEmail.trim().toLowerCase().endsWith('@gmail.com')
  );
  const withEmail = registrations.filter((r) => Boolean(r.email && r.email.includes('@')));
  const pendingWithEmail = withEmail.filter((r) => r.emailStatus !== 'sent');

  const previewRecipient =
    withEmail.find((r) => r.id === previewId) || withEmail[0] || null;

  useEffect(() => {
    if (!previewRecipient) {
      setPreviewQrUrl('');
      return;
    }
    let active = true;
    void renderQrStampDataUrl({ registration: previewRecipient, settings })
      .then((url) => {
        if (active) setPreviewQrUrl(url);
      })
      .catch(() => {
        if (active) setPreviewQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [previewRecipient, settings]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectPending = () => setSelectedIds(new Set(pendingWithEmail.map((r) => r.id)));
  const selectAll = () => setSelectedIds(new Set(withEmail.map((r) => r.id)));
  const clearSelection = () => setSelectedIds(new Set());

  const handleSaveTemplate = async () => {
    setErrorMsg(null);
    await onSaveSettings({ ...settings, emailSubject: subject, emailMessage: message });
    setSummary('Template saved.');
  };

  const executeSendViaGmail = async (targets: Registration[]) => {
    if (!googleToken || !googleEmail) {
      setErrorMsg('Connect your email account first.');
      return;
    }

    setPendingConfirm(null);
    setSending(true);
    setErrorMsg(null);
    setSummary(null);

    let sentCount = 0;
    let failedCount = 0;

    try {
      await onSaveSettings({ ...settings, emailSubject: subject, emailMessage: message });

      for (let i = 0; i < targets.length; i += 1) {
        const reg = targets[i];
        setProgressText(`Sending ${i + 1} of ${targets.length} to ${reg.email}...`);
        try {
          const qrDataUrl = await renderQrStampDataUrl({ registration: reg, settings });
          await sendStampPassViaGmail({
            accessToken: googleToken,
            fromEmail: googleEmail,
            eventName: settings.eventName,
            recipient: reg,
            subjectTemplate: subject,
            messageTemplate: message,
            qrDataUrl,
          });
          await onUpdateEmailStatus(reg.id, 'sent');
          sentCount += 1;
        } catch (err) {
          if (err instanceof WorkspaceAuthError) {
            onAuthExpired();
            setErrorMsg(err.message);
            break;
          }
          await onUpdateEmailStatus(reg.id, 'failed');
          failedCount += 1;
        }
      }

      if (sentCount > 0 || failedCount > 0) {
        setSummary(
          `Sent ${sentCount} email${sentCount === 1 ? '' : 's'} from ${googleEmail}${
            failedCount > 0 ? ` · ${failedCount} failed` : ''
          }.`
        );
      }
      setSelectedIds(new Set());
    } finally {
      setSending(false);
      setProgressText('');
    }
  };

  const selectedTargets = withEmail.filter((r) => selectedIds.has(r.id));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900">Email QR Passes</h1>
          <p className="text-xs text-zinc-500 mt-0.5">
            Each attendee receives their own unique QR code and registration details.
          </p>
        </div>
        <button
          type="button"
          disabled={withEmail.length === 0}
          onClick={() => exportMailMergeCsv(withEmail, settings.eventName)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-md hover:bg-zinc-50 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV
        </button>
      </div>

      <section className="bg-white border border-zinc-200 rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {isConnected ? (
            <>
              <div className="flex items-center gap-2.5 text-sm text-zinc-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  Sending from <strong className="font-semibold">{googleEmail}</strong>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isConnectingGoogle}
                  onClick={() => void onConnectGoogle()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-800 bg-zinc-100 border border-zinc-300 rounded-md hover:bg-zinc-200 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {isConnectingGoogle ? 'Opening...' : 'Switch Account'}
                </button>
                <button
                  type="button"
                  onClick={() => void onDisconnectGoogle()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-md hover:bg-zinc-50 cursor-pointer"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  Disconnect
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-zinc-900">Connect sender email</p>
                <p className="text-xs text-zinc-500">
                  Sign in with your college Google account or personal Gmail.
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
        {isConnected && isPersonalGmail && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3.5 py-2">
            Connected to a personal Gmail account. Click <strong>Switch Account</strong> to choose an official college email ID if needed.
          </p>
        )}
      </section>

      <section className="bg-white border border-zinc-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-900">Message Template</h2>
          <span className="text-xs text-zinc-500 font-mono">
            {'{name}'} · {'{passId}'} · {'{passType}'} · {'{purpose}'} · {'{eventName}'}
          </span>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1" htmlFor="email-subject">
              Subject
            </label>
            <input
              id="email-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-zinc-900"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1" htmlFor="email-body">
              Message
            </label>
            <textarea
              id="email-body"
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-zinc-900 resize-y"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => void handleSaveTemplate()}
            className="px-3.5 py-2 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-md hover:bg-zinc-50 cursor-pointer"
          >
            Save Template
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!isConnected || sending || pendingWithEmail.length === 0}
              onClick={() => setPendingConfirm(pendingWithEmail)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-zinc-900 bg-zinc-100 border border-zinc-300 rounded-md hover:bg-zinc-200 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              Send to All Pending ({pendingWithEmail.length})
            </button>
            <button
              type="button"
              disabled={!isConnected || sending || selectedTargets.length === 0}
              onClick={() => setPendingConfirm(selectedTargets)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Mail className="w-3.5 h-3.5" />
              Send Selected ({selectedTargets.length})
            </button>
          </div>
        </div>

        {progressText && <p className="text-xs text-zinc-700 font-medium">{progressText}</p>}
        {summary && <p className="text-xs text-emerald-700 font-medium">{summary}</p>}
        {errorMsg && <p className="text-xs text-red-700 font-medium">{errorMsg}</p>}
      </section>

      {previewRecipient && (
        <section className="bg-white border border-zinc-200 rounded-lg p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-zinc-900">Recipient Email Preview</h2>
            <select
              aria-label="Preview email for attendee"
              value={previewRecipient.id}
              onChange={(e) => setPreviewId(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-zinc-300 rounded-md text-zinc-800 max-w-[260px]"
            >
              {withEmail.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} · {r.passId}
                </option>
              ))}
            </select>
          </div>

          <div className="max-w-lg border border-zinc-200 rounded-lg p-5 bg-zinc-50/40 space-y-4">
            <div className="text-xs text-zinc-500 space-y-1 border-b border-zinc-200 pb-3">
              <p>
                To: <span className="text-zinc-900 font-medium">{previewRecipient.email}</span>
              </p>
              <p>
                Subject:{' '}
                <span className="text-zinc-900 font-semibold">
                  {subject
                    .replace(/\{name\}/g, previewRecipient.name)
                    .replace(/\{passId\}/g, previewRecipient.passId)
                    .replace(/\{passType\}/g, previewRecipient.passType || 'Standard')
                    .replace(/\{purpose\}/g, previewRecipient.purpose || 'Event Entry')
                    .replace(/\{eventName\}/g, settings.eventName)
                    .replace(/\{organization\}/g, previewRecipient.organization || '')}
                </span>
              </p>
            </div>

            <div className="bg-white border border-zinc-200 rounded-md p-5 space-y-4">
              <h3 className="text-base font-bold text-zinc-900">
                {settings.eventName} — QR Pass
              </h3>
              <p className="text-xs text-zinc-700 whitespace-pre-line leading-relaxed">
                {message
                  .replace(/\{name\}/g, previewRecipient.name)
                  .replace(/\{passId\}/g, previewRecipient.passId)
                  .replace(/\{passType\}/g, previewRecipient.passType || 'Standard')
                  .replace(/\{purpose\}/g, previewRecipient.purpose || 'Event Entry')
                  .replace(/\{eventName\}/g, settings.eventName)
                  .replace(/\{organization\}/g, previewRecipient.organization || '')}
              </p>
              <div className="flex justify-center py-3 bg-white border border-zinc-200 rounded-md">
                {previewQrUrl ? (
                  <img
                    src={previewQrUrl}
                    alt={`QR code for ${previewRecipient.name}`}
                    referrerPolicy="no-referrer"
                    className="w-44 h-auto"
                  />
                ) : (
                  <div className="py-10 text-xs text-zinc-400">Generating QR code...</div>
                )}
              </div>
              <div className="divide-y divide-zinc-100 text-xs">
                <div className="py-1.5 flex justify-between">
                  <span className="text-zinc-500">Pass ID</span>
                  <span className="font-mono font-semibold text-zinc-900">{previewRecipient.passId}</span>
                </div>
                <div className="py-1.5 flex justify-between">
                  <span className="text-zinc-500">Name</span>
                  <span className="font-semibold text-zinc-900">{previewRecipient.name}</span>
                </div>
                <div className="py-1.5 flex justify-between">
                  <span className="text-zinc-500">Pass Type</span>
                  <span className="text-zinc-900">{previewRecipient.passType || 'Standard'}</span>
                </div>
                <div className="py-1.5 flex justify-between">
                  <span className="text-zinc-500">Purpose</span>
                  <span className="text-zinc-900">{previewRecipient.purpose || 'Event Entry'}</span>
                </div>
                {previewRecipient.phone && (
                  <div className="py-1.5 flex justify-between">
                    <span className="text-zinc-500">Phone</span>
                    <span className="font-mono text-zinc-900">{previewRecipient.phone}</span>
                  </div>
                )}
              </div>
              <p className="text-[11px] text-zinc-500">
                Attachment: <span className="font-mono">{previewRecipient.passId}-qr.png</span>
              </p>
            </div>
          </div>
        </section>
      )}

      <section className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-semibold text-zinc-900">Recipients ({withEmail.length})</p>
          <div className="flex items-center gap-3 text-xs">
            <button type="button" onClick={selectPending} className="text-zinc-800 font-medium hover:underline cursor-pointer">
              Select Pending
            </button>
            <button type="button" onClick={selectAll} className="text-zinc-600 hover:underline cursor-pointer">
              Select All
            </button>
            {selectedIds.size > 0 && (
              <button type="button" onClick={clearSelection} className="text-zinc-500 hover:underline cursor-pointer">
                Clear
              </button>
            )}
          </div>
        </div>

        {withEmail.length === 0 ? (
          <p className="p-8 text-center text-xs text-zinc-500">
            No attendees have an email address yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-600 font-medium">
                  <th className="py-2.5 px-4 w-10">Pick</th>
                  <th className="py-2.5 px-4">Name</th>
                  <th className="py-2.5 px-4">Email</th>
                  <th className="py-2.5 px-4">Pass ID</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {withEmail.map((reg) => (
                  <tr key={reg.id} className="hover:bg-zinc-50/80">
                    <td className="py-2.5 px-4">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(reg.id)}
                        onChange={() => toggleSelect(reg.id)}
                        aria-label={`Select ${reg.name}`}
                        className="accent-zinc-900 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-4 font-medium text-zinc-900">{reg.name}</td>
                    <td className="py-2.5 px-4 text-zinc-700">{reg.email}</td>
                    <td className="py-2.5 px-4 font-mono text-zinc-700">{reg.passId}</td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`font-medium ${
                          reg.emailStatus === 'sent'
                            ? 'text-emerald-700'
                            : reg.emailStatus === 'failed'
                              ? 'text-red-700'
                              : 'text-zinc-500'
                        }`}
                      >
                        {reg.emailStatus === 'sent'
                          ? 'Sent'
                          : reg.emailStatus === 'failed'
                            ? 'Failed'
                            : 'Pending'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={!isConnected || sending}
                        onClick={() => setPendingConfirm([reg])}
                        className="text-zinc-900 hover:underline font-medium cursor-pointer disabled:opacity-40"
                      >
                        Send Now
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {pendingConfirm && (
        <ConfirmActionModal
          title="Send QR passes?"
          description={`Send ${pendingConfirm.length} individual email${
            pendingConfirm.length === 1 ? '' : 's'
          } (each with their own QR code) from ${googleEmail}?`}
          confirmLabel={`Send ${pendingConfirm.length} Email${pendingConfirm.length === 1 ? '' : 's'}`}
          onConfirm={() => void executeSendViaGmail(pendingConfirm)}
          onCancel={() => setPendingConfirm(null)}
        />
      )}
    </div>
  );
}
