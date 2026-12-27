import { useEffect, useMemo, useState } from 'react';
import { Download, Printer, QrCode, RotateCcw, Save } from 'lucide-react';
import type { EventSettings, Registration } from '../../types/esummit';
import {
  downloadDataUrl,
  printStampGridSheet,
  renderQrStampDataUrl,
  type QrRenderVariant,
} from '../../utils/qrStamp';
import { SubtleSelect } from '../common/SubtleSelect';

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
  const [templatePreviewUrl, setTemplatePreviewUrl] = useState('');
  const [plainPreviewUrl, setPlainPreviewUrl] = useState('');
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

  // Render both faces so the flip card transitions cleanly between template and plain QR
  useEffect(() => {
    let active = true;
    const previewReg: Registration = {
      ...activeReg,
      qrPayload: effectiveQrValue,
    };
    void Promise.all([
      renderQrStampDataUrl({
        registration: previewReg,
        settings,
        includeLabel,
        variant: 'template',
      }),
      renderQrStampDataUrl({
        registration: previewReg,
        settings,
        includeLabel,
        variant: 'plain',
      }),
    ])
      .then(([tmplUrl, plainUrl]) => {
        if (!active) return;
        setTemplatePreviewUrl(tmplUrl);
        setPlainPreviewUrl(plainUrl);
      })
      .catch(() => {
        if (!active) return;
        setTemplatePreviewUrl('');
        setPlainPreviewUrl('');
      });
    return () => {
      active = false;
    };
  }, [activeReg, effectiveQrValue, includeLabel, settings]);

  const attendeeOptions = useMemo(() => {
    if (registrations.length === 0) {
      return [{ value: '', label: 'Sample preview (import or add users first)' }];
    }
    return registrations.map((r) => {
      const hasOld = Boolean(r.qrPayload?.trim()) && r.qrPayload.trim() !== r.passId.trim();
      return {
        value: r.id,
        label: `${r.name} · ${r.passId}${hasOld ? ' (Existing QR)' : ''}`,
      };
    });
  }, [registrations]);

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
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D8CEBB] pb-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#2E4A3F] text-[#FAF6EF] flex items-center justify-center shrink-0">
            <QrCode className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-zinc-900 leading-tight">
              QR Passes
            </h1>
            <p className="text-xs text-zinc-500 mt-0.5">
              Emails send the official pass template automatically with each attendee&apos;s own scannable QR code.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={registrations.length === 0 || printing}
            onClick={() => void handlePrintGrid()}
            className="tactile-key inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-800 rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            {printing ? 'Preparing Sheet...' : `Print Sheet (${registrations.length})`}
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadSingle()}
            className="tactile-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download PNG
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 paper-card rounded-xl overflow-hidden">
          <div className="px-6 py-3.5 border-b border-zinc-200 bg-[#FAF6EF]">
            <h2 className="text-sm font-semibold text-zinc-900">Pass Configuration</h2>
          </div>

          <div className="p-6 space-y-5">
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1.5" htmlFor="qr-user-select">
                Attendee
              </label>
              <SubtleSelect
                value={selectedId}
                onChange={setSelectedId}
                options={attendeeOptions}
                ariaLabel="Select attendee"
              />
            </div>

            <div className="pt-4 border-t border-zinc-200 space-y-2">
              <span className="block text-xs font-medium text-zinc-700">Format</span>
              <div className="inline-flex items-center gap-1 p-1 bg-[#ECE5D8] border border-[#D8CEBB] rounded-lg">
                <button
                  type="button"
                  onClick={() => setVariant('template')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 ${
                    variant === 'template'
                      ? 'bg-[#FAF6EF] text-[#2E4A3F] font-semibold shadow-xs border border-[#D8CEBB]/70'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  Pass Template
                </button>
                <button
                  type="button"
                  onClick={() => setVariant('plain')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 ${
                    variant === 'plain'
                      ? 'bg-[#FAF6EF] text-[#2E4A3F] font-semibold shadow-xs border border-[#D8CEBB]/70'
                      : 'text-zinc-600 hover:text-zinc-900'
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
                className="w-full h-10 px-3 text-sm font-mono bg-[#FCF9F4] border border-zinc-300 rounded-lg disabled:bg-[#ECE5D8]/60 disabled:text-zinc-500"
              />
              {realReg && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={saving || !hasUnsavedChange}
                    onClick={() => void handleSaveQrValue()}
                    className="tactile-forest inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-40"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Saving...' : 'Save QR Value'}
                  </button>
                  {isCustomOldQr && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleResetToPassId()}
                      className="tactile-key inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-800 rounded-lg cursor-pointer disabled:opacity-50"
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
                    className="accent-[#2E4A3F] rounded cursor-pointer"
                  />
                  Show attendee name &amp; Pass ID under QR
                </label>
              </div>
            )}

            {statusMsg && <p className="text-xs font-medium text-emerald-700">{statusMsg}</p>}
            {errorMsg && <p className="text-xs font-medium text-red-700">{errorMsg}</p>}
          </div>
        </section>

        <section className="lg:col-span-5 paper-card rounded-xl overflow-hidden flex flex-col">
          <div className="w-full px-5 py-3.5 border-b border-zinc-200 bg-[#FAF6EF] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900">
              {variant === 'template' ? 'Email & Pass Preview' : 'Plain QR Preview'}
            </h2>
            <span className="text-[11px] text-zinc-500 font-mono">Click to flip</span>
          </div>

          <div className="p-6 bg-[#1F1C18] flex flex-col items-center justify-center">
            <div
              className="qr-flip-scene w-full max-w-[290px] cursor-pointer"
              onClick={() => setVariant((v) => (v === 'template' ? 'plain' : 'template'))}
              title="Click to flip between Pass Template and Plain QR"
            >
              <div
                className="qr-flip-card"
                data-flipped={variant === 'plain' ? 'true' : 'false'}
              >
                <div className="qr-flip-face bg-[#FAF6EF] border border-[#D8CEBB] rounded-xl p-2 flex items-center justify-center shadow-lg">
                  {templatePreviewUrl ? (
                    <img
                      src={templatePreviewUrl}
                      alt={`QR pass preview for ${activeReg.name}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-auto rounded-lg"
                    />
                  ) : (
                    <div className="py-24 text-xs text-zinc-500">Generating QR pass...</div>
                  )}
                </div>
                <div className="qr-flip-face qr-flip-face-back bg-[#FAF6EF] border border-[#D8CEBB] rounded-xl p-2 flex items-center justify-center shadow-lg">
                  {plainPreviewUrl ? (
                    <img
                      src={plainPreviewUrl}
                      alt={`Plain QR preview for ${activeReg.name}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-auto rounded-lg"
                    />
                  ) : (
                    <div className="py-24 text-xs text-zinc-500">Generating QR code...</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
