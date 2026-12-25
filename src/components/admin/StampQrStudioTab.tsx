import { useEffect, useState } from 'react';
import { Download, Printer, RotateCcw, Save } from 'lucide-react';
import type { EventSettings, Registration } from '../../types/esummit';
import {
  downloadDataUrl,
  printStampGridSheet,
  renderQrStampDataUrl,
  type QrRenderVariant,
} from '../../utils/qrStamp';

interface StampQrStudioTabProps {
  settings: EventSettings;
  registrations: Registration[];
  initialSelectedId?: string;
  onSaveSettings: (next: EventSettings) => Promise<void>;
  onRegenerateQr: (reg: Registration, customQrValue?: string) => Promise<string>;
}

export function StampQrStudioTab({
  settings,
  registrations,
  initialSelectedId,
  onRegenerateQr,
}: StampQrStudioTabProps) {
  const [selectedId, setSelectedId] = useState(initialSelectedId || registrations[0]?.id || '');
  const [variant, setVariant] = useState<QrRenderVariant>('template');
  const [includeLabel, setIncludeLabel] = useState(true);
  const [qrDraft, setQrDraft] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [printing, setPrinting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialSelectedId) setSelectedId(initialSelectedId);
  }, [initialSelectedId]);

  useEffect(() => {
    if (!selectedId && registrations.length > 0) {
      setSelectedId(registrations[0].id);
    }
  }, [registrations, selectedId]);

  const realReg = registrations.find((r) => r.id === selectedId) || null;
  const activeReg: Registration = realReg || {
    id: 'preview',
    passId: 'ES-2027-0001',
    name: 'Sample Name',
    phone: '+91 98765 43210',
    email: 'attendee@college.edu',
    purpose: 'Event Entry',
    passType: 'Attendee',
    organization: 'TCET e-Summit',
    source: 'manual',
    qrPayload: 'ES-2027-0001',
    qrGeneratedAt: '',
    emailSentAt: '',
    emailStatus: 'pending',
    checkedIn: false,
    checkedInAt: '',
    checkedInByMemberId: '',
    checkedInByName: '',
    checkedInByDomain: '',
    sheetSynced: false,
    createdAt: '',
    updatedAt: '',
  };

  useEffect(() => {
    setQrDraft(activeReg.qrPayload || activeReg.passId || '');
    setStatusMsg(null);
    setErrorMsg(null);
  }, [activeReg.id, activeReg.qrPayload, activeReg.passId]);

  const effectiveQrValue = (qrDraft.trim() || activeReg.passId || '').trim();
  const isCustomOldQr =
    Boolean(realReg?.qrPayload?.trim()) &&
    realReg!.qrPayload.trim() !== realReg!.passId.trim();
  const hasUnsavedChange = Boolean(
    realReg && effectiveQrValue !== (realReg.qrPayload || realReg.passId || '').trim()
  );

  useEffect(() => {
    let active = true;
    const previewReg: Registration = {
      ...activeReg,
      qrPayload: effectiveQrValue,
    };
    void renderQrStampDataUrl({
      registration: previewReg,
      settings,
      includeLabel,
      variant,
    })
      .then((url) => {
        if (active) setPreviewUrl(url);
      })
      .catch(() => {
        if (active) setPreviewUrl('');
      });
    return () => {
      active = false;
    };
  }, [activeReg, effectiveQrValue, includeLabel, settings, variant]);

  const handleSaveQrValue = async () => {
    if (!realReg) return;
    if (!effectiveQrValue) {
      setErrorMsg('QR value cannot be empty.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await onRegenerateQr(realReg, effectiveQrValue);
      setStatusMsg(`Saved QR value for ${realReg.name}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update QR value.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetToPassId = async () => {
    if (!realReg) return;
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await onRegenerateQr(realReg, realReg.passId);
      setQrDraft(realReg.passId);
      setStatusMsg(`Reset QR to Pass ID (${realReg.passId}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not reset QR value.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadSingle = async () => {
    const previewReg: Registration = {
      ...activeReg,
      qrPayload: effectiveQrValue,
    };
    const url = await renderQrStampDataUrl({
      registration: previewReg,
      settings,
      includeLabel,
      variant,
    });
    const safeName = (activeReg.passId || 'attendee').replace(/[^a-zA-Z0-9_-]/g, '');
    downloadDataUrl(url, variant === 'template' ? `${safeName}-qr-pass.png` : `${safeName}-qr.png`);
  };

  const handlePrintGrid = async () => {
    if (registrations.length === 0) return;
    setPrinting(true);
    try {
      await printStampGridSheet({ registrations, settings, variant });
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900">QR Passes</h1>
          <p className="text-xs text-zinc-500 mt-0.5">
            Emails send the official pass template automatically with each attendee&apos;s own scannable QR code.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={registrations.length === 0 || printing}
            onClick={() => void handlePrintGrid()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-md hover:bg-zinc-50 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            {printing ? 'Preparing Sheet...' : `Print Sheet (${registrations.length})`}
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadSingle()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download PNG
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white border border-zinc-200 rounded-lg p-6 space-y-5">
          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1.5" htmlFor="qr-user-select">
              Attendee
            </label>
            <select
              id="qr-user-select"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              disabled={registrations.length === 0}
              className="w-full px-3 py-2 text-sm bg-white border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-zinc-900 disabled:bg-zinc-100"
            >
              {registrations.length === 0 ? (
                <option value="">Sample preview (import or add users first)</option>
              ) : (
                registrations.map((r) => {
                  const hasOld =
                    Boolean(r.qrPayload?.trim()) && r.qrPayload.trim() !== r.passId.trim();
                  return (
                    <option key={r.id} value={r.id}>
                      {r.name} · {r.passId}
                      {hasOld ? ' (Existing QR)' : ''}
                    </option>
                  );
                })
              )}
            </select>
          </div>

          <div className="pt-4 border-t border-zinc-200 space-y-2">
            <span className="block text-xs font-medium text-zinc-700">Format</span>
            <div className="inline-flex items-center gap-1 p-1 bg-zinc-100 rounded-md border border-zinc-200">
              <button
                type="button"
                onClick={() => setVariant('template')}
                className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap shrink-0 ${
                  variant === 'template' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600'
                }`}
              >
                Pass Template
              </button>
              <button
                type="button"
                onClick={() => setVariant('plain')}
                className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap shrink-0 ${
                  variant === 'plain' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600'
                }`}
              >
                Plain QR Only
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-zinc-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-zinc-700" htmlFor="qr-payload-input">
                QR Value
              </label>
              {realReg && (
                <span className="text-xs text-zinc-500">
                  {isCustomOldQr ? 'Existing / Old QR' : 'Pass ID'}
                </span>
              )}
            </div>
            <input
              id="qr-payload-input"
              type="text"
              value={qrDraft}
              onChange={(e) => setQrDraft(e.target.value)}
              disabled={!realReg}
              placeholder="Paste existing QR text, ID, or URL..."
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-zinc-900 disabled:bg-zinc-100 disabled:text-zinc-500"
            />
            {realReg && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={saving || !hasUnsavedChange}
                  onClick={() => void handleSaveQrValue()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 cursor-pointer disabled:opacity-40"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : 'Save QR Value'}
                </button>
                {isCustomOldQr && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleResetToPassId()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-md hover:bg-zinc-50 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset to Pass ID
                  </button>
                )}
              </div>
            )}
          </div>

          {variant === 'plain' && (
            <div className="pt-4 border-t border-zinc-200">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeLabel}
                  onChange={(e) => setIncludeLabel(e.target.checked)}
                  className="accent-zinc-900 rounded cursor-pointer"
                />
                Show attendee name &amp; Pass ID under QR
              </label>
            </div>
          )}

          {statusMsg && <p className="text-xs font-medium text-emerald-700">{statusMsg}</p>}
          {errorMsg && <p className="text-xs font-medium text-red-700">{errorMsg}</p>}
        </section>

        <section className="lg:col-span-5 bg-white border border-zinc-200 rounded-lg p-6 flex flex-col items-center space-y-4">
          <div className="w-full flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900">
              {variant === 'template' ? 'Email & Pass Preview' : 'Plain QR Preview'}
            </h2>
            <span className="text-xs text-zinc-500 font-mono">PNG</span>
          </div>

          <div
            className="qr-flip-scene w-full max-w-[290px] cursor-pointer"
            onClick={() => setVariant((v) => (v === 'template' ? 'plain' : 'template'))}
          >
            <div
              className="qr-flip-card"
              data-flipped={variant === 'plain' ? 'true' : 'false'}
            >
              <div className="qr-flip-face bg-white border border-zinc-200 rounded-md p-2 flex items-center justify-center">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt={`QR pass preview for ${activeReg.name}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-auto rounded"
                  />
                ) : (
                  <div className="py-24 text-xs text-zinc-400">Generating QR pass...</div>
                )}
              </div>
              <div className="qr-flip-face qr-flip-face-back bg-white border border-zinc-200 rounded-md p-2 flex items-center justify-center">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt={`Plain QR preview for ${activeReg.name}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-auto rounded"
                  />
                ) : (
                  <div className="py-24 text-xs text-zinc-400">Generating QR pass...</div>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
