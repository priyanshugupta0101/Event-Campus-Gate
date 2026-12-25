import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import jsQR from 'jsqr';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  ImageUp,
  LogOut,
  ShieldAlert,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  CheckInRecord,
  EventSettings,
  Registration,
  ScanPopupOutcome,
  TeamMember,
} from '../../types/esummit';
import { playErrorTone, playSuccessChime, playWarningBeep } from '../../utils/sound';

interface TeamMemberPanelProps {
  member: TeamMember;
  settings: EventSettings;
  registrations: Registration[];
  checkIns: CheckInRecord[];
  onScanQr: (rawQr: string) => Promise<ScanPopupOutcome>;
  onSignOut: () => void;
}

export function TeamMemberPanel({
  member,
  settings,
  registrations,
  checkIns,
  onScanQr,
  onSignOut,
}: TeamMemberPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScannedRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const processingRef = useRef(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [manualInput, setManualInput] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const [popup, setPopup] = useState<ScanPopupOutcome | null>(null);
  const [logScope, setLogScope] = useState<'mine' | 'all'>('mine');

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const handleScanValue = useCallback(
    async (raw: string) => {
      const trimmed = raw.trim();
      if (!trimmed || processingRef.current) return;
      processingRef.current = true;
      setIsScanning(true);
      setCameraError(null);
      try {
        const outcome = await onScanQr(trimmed);
        setPopup(outcome);
        if (soundEnabled) {
          if (outcome.status === 'checked_in' || outcome.status === 'new_from_qr') {
            playSuccessChime();
          } else if (outcome.status === 'already_checked_in') {
            playWarningBeep();
          } else {
            playErrorTone();
          }
        }
      } catch (err) {
        setCameraError(err instanceof Error ? err.message : 'Check-in failed. Try again.');
        if (soundEnabled) playErrorTone();
      } finally {
        processingRef.current = false;
        setIsScanning(false);
      }
    },
    [onScanQr, soundEnabled]
  );

  const scanFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const qr = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'dontInvert',
        });
        if (qr?.data) {
          const now = Date.now();
          const sameAsLast =
            lastScannedRef.current.code === qr.data && now - lastScannedRef.current.at < 3500;
          if (!sameAsLast && !processingRef.current) {
            lastScannedRef.current = { code: qr.data, at: now };
            void handleScanValue(qr.data);
          }
        }
      }
    }
    rafRef.current = requestAnimationFrame(scanFrame);
  }, [handleScanValue]);

  const startCamera = useCallback(
    async (deviceId?: string) => {
      stopCamera();
      setCameraError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera unavailable on this device.');
        return;
      }
      try {
        const constraints: MediaStreamConstraints = {
          video: deviceId
            ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
            : { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        };
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const allDevices = await navigator.mediaDevices.enumerateDevices();
        const inputs = allDevices.filter((d) => d.kind === 'videoinput');
        setDevices(inputs);
        if (!deviceId && inputs.length > 0) {
          const activeTrack = stream.getVideoTracks()[0];
          const devId = activeTrack?.getSettings()?.deviceId;
          if (devId) setSelectedDeviceId(devId);
        }
        setCameraActive(true);
        rafRef.current = requestAnimationFrame(scanFrame);
      } catch (err) {
        setCameraError(
          err instanceof Error ? err.message : 'Camera permission denied.'
        );
        stopCamera();
      }
    },
    [scanFrame, stopCamera]
  );

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    if (!popup) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setPopup(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [popup]);

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    const val = manualInput.trim();
    setManualInput('');
    await handleScanValue(val);
  };

  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (decoded?.data) {
          void handleScanValue(decoded.data);
        } else {
          setCameraError('No QR code found in image.');
        }
      };
      if (typeof reader.result === 'string') img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const totalRegistered = registrations.length;
  const totalCheckedIn = registrations.filter((r) => r.checkedIn).length;
  const remaining = Math.max(0, totalRegistered - totalCheckedIn);
  const myCheckIns = registrations.filter(
    (r) => r.checkedIn && r.checkedInByMemberId === member.id
  ).length;

  const visibleLogs =
    logScope === 'mine' ? checkIns.filter((c) => c.memberId === member.id) : checkIns;

  return (
    <div className="min-h-screen bg-transparent flex flex-col">
      <header className="h-14 px-4 sm:px-6 bg-white border-b border-zinc-200 flex items-center justify-between gap-8">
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
          <span className="font-display font-bold text-sm text-zinc-900 whitespace-nowrap truncate">
            {settings.eventName}
          </span>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <span className="hidden sm:inline text-xs text-zinc-500 whitespace-nowrap">
            <strong className="font-medium text-zinc-900">{member.name}</strong>
            <span className="mx-1.5 text-zinc-300">·</span>
            {member.domain}
          </span>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onSignOut();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-md hover:bg-zinc-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </header>

      <main className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6 flex-1">
        {/* TOP: Focused QR Scanner */}
        <section className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-200 flex items-center justify-between gap-4">
            <h1 className="text-sm font-semibold text-zinc-900">QR Scanner</h1>
            <div className="flex items-center gap-2">
              {devices.length > 1 && (
                <select
                  aria-label="Select camera"
                  value={selectedDeviceId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedDeviceId(id);
                    if (cameraActive) void startCamera(id);
                  }}
                  className="px-2.5 py-1.5 text-xs bg-white border border-zinc-300 rounded-md text-zinc-700 max-w-[160px] truncate"
                >
                  {devices.map((d, idx) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Camera ${idx + 1}`}
                    </option>
                  ))}
                </select>
              )}
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-md hover:bg-zinc-50 cursor-pointer whitespace-nowrap shrink-0">
                <ImageUp className="w-3.5 h-3.5" />
                Upload QR
                <input type="file" accept="image/*" onChange={handleImageUpload} className="sr-only" />
              </label>
              <button
                type="button"
                onClick={() => setSoundEnabled((s) => !s)}
                aria-label={soundEnabled ? 'Mute sound' : 'Enable sound'}
                className="p-1.5 text-zinc-600 bg-white border border-zinc-300 rounded-md hover:bg-zinc-50 cursor-pointer"
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="lg:col-span-7 bg-zinc-950 relative aspect-[16/10] max-h-[340px] w-full flex items-center justify-center overflow-hidden">
              <video
                ref={videoRef}
                playsInline
                muted
                className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
              />
              <canvas ref={canvasRef} className="hidden" />

              {cameraActive ? (
                <>
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="w-44 h-44 sm:w-52 sm:h-52 border-2 border-white/90 rounded-lg shadow-[0_0_0_9999px_rgba(9,9,11,0.45)]" />
                  </div>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-zinc-900/90 border border-white/20 rounded-md hover:bg-zinc-800 cursor-pointer"
                  >
                    <CameraOff className="w-3.5 h-3.5" />
                    Stop
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => void startCamera(selectedDeviceId || undefined)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-zinc-900 bg-white rounded-md hover:bg-zinc-100 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  Start Camera
                </button>
              )}
            </div>

            <div className="lg:col-span-5 p-5 flex flex-col justify-between gap-4 border-t lg:border-t-0 lg:border-l border-zinc-200 bg-white">
              <form onSubmit={(e) => void handleManualSubmit(e)} className="space-y-3">
                <label
                  htmlFor="desk-manual-input"
                  className="block text-xs font-medium text-zinc-700"
                >
                  Scan or Enter Code
                </label>
                <input
                  id="desk-manual-input"
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder="QR value, Pass ID, email, or phone"
                 className="w-full px-3 py-2 text-sm font-mono bg-white border border-zinc-300 rounded-md hover:border-zinc-400 focus:border-[#2E4A3F] focus:bg-[#FCF9F4] focus:shadow-[0_0_0_3px_rgba(46,74,63,0.18)] focus:outline-none transition-all duration-150"
                />
                <button
                  type="submit"
                  disabled={isScanning || !manualInput.trim()}
                  className="w-full py-2.5 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 cursor-pointer disabled:opacity-40"
                >
                  {isScanning ? 'Checking...' : 'Check In'}
                </button>
              </form>

              {cameraError && (
                <div className="flex items-start gap-2 px-3 py-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{cameraError}</span>
                </div>
              )}

              <div className="pt-3 border-t border-zinc-100 flex items-center justify-between text-xs text-zinc-500">
                <span>Active Operator</span>
                <span className="font-medium text-zinc-900">{member.name}</span>
              </div>
            </div>
          </div>
        </section>

        {/* DASHBOARD: 4 Live Desk Counts */}
        <section
          aria-label="Check-in dashboard"
          className="bg-white border border-zinc-200 rounded-lg grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-zinc-200"
        >
          <div className="p-5">
            <p className="text-xs font-medium text-zinc-500">Your Check-Ins</p>
            <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-zinc-900">
              {myCheckIns}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-zinc-500">Total Checked In</p>
            <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-emerald-700">
              {totalCheckedIn}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-zinc-500">Total Registered</p>
            <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-zinc-900">
              {totalRegistered}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-zinc-500">Remaining</p>
            <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-zinc-900">
              {remaining}
            </p>
          </div>
        </section>

        {/* RECENT SCANS */}
        <section className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-zinc-200 flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-zinc-900">Recent Scans</h2>
            <div className="flex items-center gap-1 p-1 bg-zinc-100 rounded-md">
              <button
                type="button"
                onClick={() => setLogScope('mine')}
                className={`px-3 py-1 text-xs font-medium rounded cursor-pointer whitespace-nowrap shrink-0 ${
                  logScope === 'mine' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600'
                }`}
              >
                My Scans
              </button>
              <button
                type="button"
                onClick={() => setLogScope('all')}
                className={`px-3 py-1 text-xs font-medium rounded cursor-pointer whitespace-nowrap shrink-0 ${
                  logScope === 'all' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600'
                }`}
              >
                All Team
              </button>
            </div>
          </div>

          {visibleLogs.length === 0 ? (
            <p className="p-8 text-center text-xs text-zinc-500">No scans recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-600 font-medium">
                    <th className="py-2.5 px-4">Time</th>
                    <th className="py-2.5 px-4">Attendee</th>
                    <th className="py-2.5 px-4">Pass ID</th>
                    <th className="py-2.5 px-4">Pass Type</th>
                    {logScope === 'all' && <th className="py-2.5 px-4">Scanned By</th>}
                    <th className="py-2.5 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {visibleLogs.slice(0, 25).map((log) => (
                    <tr key={log.id} className="hover:bg-zinc-50/80">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-zinc-500 whitespace-nowrap">
                        {log.scannedAt ? new Date(log.scannedAt).toLocaleTimeString() : '—'}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-zinc-900">{log.attendeeName}</td>
                      <td className="py-2.5 px-4 font-mono text-zinc-700">{log.passId || '—'}</td>
                      <td className="py-2.5 px-4 text-zinc-600">{log.passType || '—'}</td>
                      {logScope === 'all' && (
                        <td className="py-2.5 px-4 text-zinc-600">{log.memberName}</td>
                      )}
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {log.status === 'checked_in' || log.status === 'new_from_qr' ? (
                          <span className="font-medium text-emerald-700">Checked In</span>
                        ) : log.status === 'already_checked_in' ? (
                          <span className="font-medium text-amber-700">Already In</span>
                        ) : (
                          <span className="font-medium text-red-700">Not Found</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {/* Instant Check-In Pop-Up */}
      {popup && (
        <div
          className="fixed inset-0 z-50 bg-zinc-950/55 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={popup.title}
        >
          <div className="bg-white border border-zinc-200 rounded-lg w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-6 pt-6 pb-4 flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                {popup.status === 'checked_in' || popup.status === 'new_from_qr' ? (
                  <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
                ) : popup.status === 'already_checked_in' ? (
                  <AlertCircle className="w-6 h-6 text-amber-700 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-6 h-6 text-red-700 shrink-0 mt-0.5" />
                )}
                <div>
                  <p
                    className={`text-xs font-semibold ${
                      popup.status === 'checked_in' || popup.status === 'new_from_qr'
                        ? 'text-emerald-700'
                        : popup.status === 'already_checked_in'
                          ? 'text-amber-700'
                          : 'text-red-700'
                    }`}
                  >
                    {popup.title}
                  </p>
                  <h2 className="text-xl font-bold text-zinc-900 mt-0.5">{popup.attendeeName}</h2>
                  <p className="text-xs text-zinc-600 mt-1">{popup.message}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPopup(null)}
                aria-label="Close popup"
                className="p-1.5 text-zinc-400 hover:text-zinc-900 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {popup.status !== 'invalid' && (
              <div className="mx-6 mb-5 border-t border-b border-zinc-200 divide-y divide-zinc-100 text-xs">
                <div className="py-2.5 flex justify-between gap-4">
                  <span className="text-zinc-500">Pass ID</span>
                  <span className="font-mono font-semibold text-zinc-900">{popup.passId}</span>
                </div>
                <div className="py-2.5 flex justify-between gap-4">
                  <span className="text-zinc-500">Pass Type</span>
                  <span className="font-medium text-zinc-900">{popup.passType || 'Standard'}</span>
                </div>
                <div className="py-2.5 flex justify-between gap-4">
                  <span className="text-zinc-500">Purpose</span>
                  <span className="text-zinc-900 text-right">{popup.purpose || '—'}</span>
                </div>
                {popup.phone && (
                  <div className="py-2.5 flex justify-between gap-4">
                    <span className="text-zinc-500">Phone</span>
                    <span className="font-mono text-zinc-900">{popup.phone}</span>
                  </div>
                )}
                {popup.email && (
                  <div className="py-2.5 flex justify-between gap-4">
                    <span className="text-zinc-500">Email</span>
                    <span className="text-zinc-900 truncate">{popup.email}</span>
                  </div>
                )}
              </div>
            )}

            <div className="px-6 py-4 bg-zinc-50 flex justify-end">
              <button
                type="button"
                onClick={() => setPopup(null)}
                className="w-full py-2.5 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 cursor-pointer"
              >
                Scan Next
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
