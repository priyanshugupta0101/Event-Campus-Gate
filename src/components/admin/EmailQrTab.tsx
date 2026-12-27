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
  googleError?: string | null;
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
  googleError,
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

  useEffect(() => {
    setSubject(settings.emailSubject);
    setMessage(settings.emailMessage);
  }, [settings.emailSubject, settings.emailMessage]);

  const isConnected = Boolean(googleToken && googleEmail);
  const isPersonalGmail = Boolean(
    googleEmail && googleEmail.trim().toLowerCase().endsWith('@gmail.com')
  );
  const withEmail = registrations.filter((r) => Boolean(r.email && r.email.includes('@')));
  const pendingWithEmail = withEmail.filter((r) => r.emailStatus !== 'sent');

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
          const qrDataUrl = await renderQrStampDataUrl({
            registration: reg,
            settings,
            variant: 'template',
          });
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
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D8CEBB] pb-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#2E4A3F] text-[#FAF6EF] flex items-center justify-center shrink-0">
            <Mail className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-zinc-900 leading-tight">
              Email QR Passes
            </h1>
            <p className="text-xs text-zinc-500 mt-0.5">
              Each attendee receives their own personalized QR pass card (embedded in email and attached as a PNG).
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={withEmail.length === 0}
          onClick={() => exportMailMergeCsv(withEmail, settings.eventName)}
          className="tactile-key inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-800 rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV
        </button>
      </div>

      <section className="paper-card rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {isConnected ? (
            <>
              <div className="flex items-center gap-2.5 text-sm text-zinc-900">
                <CheckCircle2 className="w-4 h-4 text-[#2E4A3F] shrink-0" />
                <span>
                  Sending from <strong className="font-semibold">{googleEmail}</strong>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isConnectingGoogle}
                  onClick={() => void onConnectGoogle()}
                  className="tactile-key inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-800 rounded-lg cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {isConnectingGoogle ? 'Opening...' : 'Switch Account'}
                </button>
                <button
                  type="button"
                  onClick={() => void onDisconnectGoogle()}
                  className="tactile-key inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-700 rounded-lg cursor-pointer"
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
        {googleError && (
          <p className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2">
            {googleError}
          </p>
        )}
        {isConnected && isPersonalGmail && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2">
            Connected to a personal Gmail account. Click <strong>Switch Account</strong> to choose an official college email ID if needed.
          </p>
        )}
      </section>

      <section className="paper-card rounded-xl overflow-hidden">
        <div className="px-6 py-3.5 border-b border-zinc-200 bg-[#FAF6EF] flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-900">Message Template</h2>
          <span className="text-xs text-zinc-500 font-mono">
            {'{name}'} · {'{passId}'} · {'{passType}'} · {'{purpose}'} · {'{eventName}'}
          </span>
        </div>

        <div className="p-6 space-y-4">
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
                className="w-full h-10 px-3 text-sm bg-[#FCF9F4] border border-zinc-300 rounded-lg"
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
                className="w-full px-3 py-2 text-sm bg-[#FCF9F4] border border-zinc-300 rounded-lg resize-y"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => void handleSaveTemplate()}
              className="tactile-key px-3.5 py-2 text-xs font-medium text-zinc-800 rounded-lg cursor-pointer"
            >
              Save Template
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!isConnected || sending || pendingWithEmail.length === 0}
                onClick={() => setPendingConfirm(pendingWithEmail)}
                className="tactile-key inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-zinc-900 rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                Send to All Pending ({pendingWithEmail.length})
              </button>
              <button
                type="button"
                disabled={!isConnected || sending || selectedTargets.length === 0}
                onClick={() => setPendingConfirm(selectedTargets)}
                className="tactile-forest inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Mail className="w-3.5 h-3.5" />
                Send Selected ({selectedTargets.length})
              </button>
            </div>
          </div>

          {progressText && <p className="text-xs text-zinc-700 font-medium">{progressText}</p>}
          {summary && <p className="text-xs text-emerald-700 font-medium">{summary}</p>}
          {errorMsg && <p className="text-xs text-red-700 font-medium">{errorMsg}</p>}
        </div>
      </section>

      <section className="paper-card rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-200 bg-[#FAF6EF] flex flex-wrap items-center justify-between gap-3">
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
                <tr className="bg-[#F3EEE4] border-b border-zinc-200 text-zinc-600 font-medium">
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
                  <tr key={reg.id} className="hover:bg-[#F3EEE4]/65">
                    <td className="py-2.5 px-4">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(reg.id)}
                        onChange={() => toggleSelect(reg.id)}
                        aria-label={`Select ${reg.name}`}
                        className="accent-[#2E4A3F] cursor-pointer"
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
          } (each with their personalized QR pass card) from ${googleEmail}?`}
          confirmLabel={`Send ${pendingConfirm.length} Email${pendingConfirm.length === 1 ? '' : 's'}`}
          onConfirm={() => void executeSendViaGmail(pendingConfirm)}
          onCancel={() => setPendingConfirm(null)}
        />
      )}
    </div>
  );
}
