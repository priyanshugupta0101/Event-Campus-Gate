import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import jsQR from 'jsqr';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  ImageUp,
  Keyboard,
  ShieldAlert,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  type Attendee,
  type CollegeEvent,
  type ScanLog,
  type VerificationOutcome,
} from '../types/event';
import { playErrorTone, playSuccessChime, playWarningBeep } from '../lib/sound';

interface GateScannerViewProps {
  event: CollegeEvent;
  attendees: Attendee[];
  scanLogs: ScanLog[];
  activeGate: string;
  lastOutcome: VerificationOutcome | null;
  onChangeGate: (gate: string) => void;
  onVerifyCode: (rawCode: string) => Promise<VerificationOutcome>;
  onSeedSampleRoster: () => Promise<void>;
  hasSheetConnected: boolean;
  autoSyncSheets: boolean;
}

export function GateScannerView({
  event,
  attendees,
  scanLogs,
  activeGate,
  lastOutcome,
  onChangeGate,
  onVerifyCode,
  onSeedSampleRoster,
  hasSheetConnected,
  autoSyncSheets,
}: GateScannerViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScannedRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const processingRef = useRef(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [manualInput, setManualInput] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [seeding, setSeeding] = useState(false);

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

  const triggerVerify = useCallback(
    async (rawCode: string) => {
      const trimmed = rawCode.trim();
      if (!trimmed || processingRef.current) return;

      processingRef.current = true;
      setIsVerifying(true);
      try {
        const outcome = await onVerifyCode(trimmed);
        if (soundEnabled) {
          if (outcome.result === 'checked_in') playSuccessChime();
          else if (outcome.result === 'already_checked_in') playWarningBeep();
          else playErrorTone();
        }
      } finally {
        processingRef.current = false;
        setIsVerifying(false);
      }
    },
    [onVerifyCode, soundEnabled]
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
            lastScannedRef.current.code === qr.data && now - lastScannedRef.current.at < 3000;
          if (!sameAsLast && !processingRef.current) {
            lastScannedRef.current = { code: qr.data, at: now };
            void triggerVerify(qr.data);
          }
        }
      }
    }
    rafRef.current = requestAnimationFrame(scanFrame);
  }, [triggerVerify]);

  const startCamera = useCallback(
    async (deviceId?: string) => {
      stopCamera();
      setCameraError(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          'Camera access is unavailable in this browser. Use the USB scanner / manual input or upload a QR image.'
        );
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
        const videoInputs = allDevices.filter((d) => d.kind === 'videoinput');
        setDevices(videoInputs);
        if (!deviceId && videoInputs.length > 0) {
          const activeTrack = stream.getVideoTracks()[0];
          const settings = activeTrack?.getSettings();
          if (settings?.deviceId) setSelectedDeviceId(settings.deviceId);
        }

        setCameraActive(true);
        rafRef.current = requestAnimationFrame(scanFrame);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to access camera. Check browser permissions or use QR image / manual check-in.';
        setCameraError(msg);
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

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    const val = manualInput.trim();
    setManualInput('');
    await triggerVerify(val);
  };

  const handleQrImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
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
          void triggerVerify(decoded.data);
        } else {
          setCameraError('Could not detect a valid QR code in the uploaded image.');
        }
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSeedClick = async () => {
    setSeeding(true);
    try {
      await onSeedSampleRoster();
    } finally {
      setSeeding(false);
    }
  };

  const totalRegistered = attendees.length;
  const totalCheckedIn = attendees.filter((a) => a.status === 'checked_in').length;
  const pendingCount = totalRegistered - totalCheckedIn;
  const attendanceRate =
    totalRegistered > 0 ? Math.round((totalCheckedIn / totalRegistered) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Top 4-column KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Registered Attendees</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {totalRegistered}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Checked In</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
            {totalCheckedIn}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Awaiting Arrival</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {pendingCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Turnout Rate</p>
          <p className="mt-1 text-2xl font-bold text-blue-700 tabular-nums">
            {attendanceRate}%
          </p>
        </div>
      </div>

      {totalRegistered === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-900">
              No registered attendees in this event yet
            </h2>
            <p className="text-xs text-slate-600">
              Import your Excel/Google Sheet roster from the Attendee Roster tab, or load a sample college roster of 8 students to test QR check-in right away.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSeedClick}
            disabled={seeding}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {seeding ? 'Loading Roster...' : 'Load Sample College Roster'}
          </button>
        </div>
      )}

      {/* Main 2-Column Gate Scanner + Verification Result */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Live QR Scanner & Input */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Gate QR Scanner</h2>
              <p className="text-xs text-slate-500">
                {event.venue} · {hasSheetConnected && autoSyncSheets ? 'Auto-syncing to Google Sheet' : 'Real-time database check-in'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Select active check-in gate"
                value={activeGate}
                onChange={(e) => onChangeGate(e.target.value)}
                className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {event.gates.map((gate) => (
                  <option key={gate} value={gate}>
                    {gate}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setSoundEnabled((s) => !s)}
                title={soundEnabled ? 'Mute scanner beeps' : 'Enable scanner beeps'}
                aria-label={soundEnabled ? 'Mute scanner beeps' : 'Enable scanner beeps'}
                className="p-2 text-slate-600 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Camera Viewport */}
          <div className="relative aspect-video w-full bg-slate-950 rounded-lg overflow-hidden border border-slate-200 flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
            />
            <canvas ref={canvasRef} className="hidden" />

            {cameraActive ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-52 h-52 border-2 border-blue-400/90 rounded-xl shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]" />
                <span className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-slate-900/85 text-white text-xs font-medium px-3 py-1 rounded-md">
                  Align student QR pass inside frame
                </span>
              </div>
            ) : (
              <div className="text-center p-6 space-y-3 max-w-sm">
                <div className="mx-auto w-11 h-11 rounded-lg bg-slate-800 text-slate-200 flex items-center justify-center">
                  <Camera className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-medium text-white">Camera scanner is idle</p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Start your webcam or phone camera to scan QR passes continuously, or upload a QR image below.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void startCamera(selectedDeviceId || undefined)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-600 transition-colors cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  Start Camera Scanner
                </button>
              </div>
            )}
          </div>

          {/* Camera Controls & QR Image Upload */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {cameraActive ? (
                <button
                  type="button"
                  onClick={stopCamera}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <CameraOff className="w-3.5 h-3.5" />
                  Stop Camera
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void startCamera(selectedDeviceId || undefined)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Start Camera
                </button>
              )}

              {devices.length > 1 && (
                <select
                  aria-label="Select camera device"
                  value={selectedDeviceId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedDeviceId(nextId);
                    if (cameraActive) void startCamera(nextId);
                  }}
                  className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-700 max-w-[200px] truncate"
                >
                  {devices.map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Camera ${i + 1}`}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer">
              <ImageUp className="w-3.5 h-3.5" />
              <span>Scan QR Image</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleQrImageUpload}
                className="sr-only"
              />
            </label>
          </div>

          {cameraError && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5 text-xs text-amber-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{cameraError}</span>
            </div>
          )}

          {/* USB Barcode Gun / Manual Pass Code Lookup */}
          <form onSubmit={handleManualSubmit} className="pt-3 border-t border-slate-200 space-y-2">
            <label
              htmlFor="manual-qr-input"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-700"
            >
              <Keyboard className="w-3.5 h-3.5 text-slate-500" />
              <span>USB QR Scanner or Manual Pass ID / Roll Number</span>
            </label>
            <div className="flex gap-2">
              <input
                id="manual-qr-input"
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="Scan or enter pass code (e.g. CG-22CS101-A8K2) or roll no..."
                className="flex-1 px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
              />
              <button
                type="submit"
                disabled={isVerifying || !manualInput.trim()}
                className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {isVerifying ? 'Checking...' : 'Verify & Check In'}
              </button>
            </div>
          </form>
        </section>

        {/* Right: Verification Outcome Card */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Verification Result</h2>

          {!lastOutcome ? (
            <div className="py-10 px-4 text-center border border-dashed border-slate-200 rounded-lg space-y-2">
              <p className="text-sm font-medium text-slate-700">Ready at {activeGate}</p>
              <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                Scan an attendee QR code or enter a roll number on the left to verify registration and record check-in.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Explicit Semantic Outcome Banner (Icon + Label + Color) */}
              <div
                className={`rounded-lg border p-4 flex items-start gap-3 ${
                  lastOutcome.result === 'checked_in'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : lastOutcome.result === 'already_checked_in'
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                {lastOutcome.result === 'checked_in' ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                ) : lastOutcome.result === 'already_checked_in' ? (
                  <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                )}
                <div className="space-y-0.5 min-w-0">
                  <p className="text-sm font-bold">
                    {lastOutcome.result === 'checked_in'
                      ? 'Verified & Checked In'
                      : lastOutcome.result === 'already_checked_in'
                        ? 'Already Checked In'
                        : 'Unrecognized QR Pass'}
                  </p>
                  <p className="text-xs leading-relaxed opacity-90">{lastOutcome.message}</p>
                </div>
              </div>

              {lastOutcome.attendee ? (
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 text-sm">
                  <div className="p-3.5 bg-slate-50/70">
                    <p className="text-base font-bold text-slate-900">
                      {lastOutcome.attendee.fullName}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {lastOutcome.attendee.rollNumber} · {lastOutcome.attendee.department} ·{' '}
                      {lastOutcome.attendee.year}
                    </p>
                  </div>

                  <div className="p-3.5 grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-slate-500 block">Pass Code</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {lastOutcome.attendee.passCode}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Category</span>
                      <span className="font-medium text-slate-900">
                        {lastOutcome.attendee.ticketType}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Email</span>
                      <span className="text-slate-800 break-all">
                        {lastOutcome.attendee.email || 'Not provided'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Phone</span>
                      <span className="font-mono text-slate-800">
                        {lastOutcome.attendee.phone || 'Not provided'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Gate</span>
                      <span className="text-slate-800">
                        {lastOutcome.attendee.checkedInGate || lastOutcome.gateName}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Check-In Time</span>
                      <span className="font-mono tabular-nums text-slate-800">
                        {lastOutcome.attendee.checkedInAt
                          ? new Date(lastOutcome.attendee.checkedInAt).toLocaleTimeString()
                          : new Date(lastOutcome.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                  </div>

                  {lastOutcome.result === 'checked_in' && (
                    <div className="px-3.5 py-2.5 bg-slate-50 text-xs flex items-center justify-between">
                      <span className="text-slate-600">Spreadsheet Sync</span>
                      {lastOutcome.sheetSynced ? (
                        <span className="font-medium text-emerald-700">
                          Appended to Google Sheet
                        </span>
                      ) : lastOutcome.sheetError ? (
                        <span className="font-medium text-amber-700">
                          {lastOutcome.sheetError}
                        </span>
                      ) : (
                        <span className="text-slate-500">
                          Saved in database (ready for Excel/Sheets export)
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="border border-slate-200 rounded-lg p-3.5 text-xs text-slate-600 space-y-1">
                  <p>
                    Scanned value:{' '}
                    <span className="font-mono font-medium text-slate-900">
                      {lastOutcome.passCode}
                    </span>
                  </p>
                  <p>
                    Gate: {lastOutcome.gateName} ·{' '}
                    <span className="font-mono tabular-nums">
                      {new Date(lastOutcome.timestamp).toLocaleTimeString()}
                    </span>
                  </p>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Recent Gate Activity Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Recent Gate Scan Log</h3>
          <span className="text-xs text-slate-500 tabular-nums">
            Showing latest {scanLogs.length} scans
          </span>
        </div>

        {scanLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No scans recorded yet for this event.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-medium">
                  <th className="py-2.5 px-4">Time</th>
                  <th className="py-2.5 px-4">Attendee</th>
                  <th className="py-2.5 px-4">Roll No</th>
                  <th className="py-2.5 px-4">Pass Code</th>
                  <th className="py-2.5 px-4">Gate</th>
                  <th className="py-2.5 px-4">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {scanLogs.slice(0, 15).map((log) => {
                  const ts =
                    log.scannedAt &&
                    typeof log.scannedAt === 'object' &&
                    'toDate' in log.scannedAt &&
                    typeof (log.scannedAt as { toDate: () => Date }).toDate === 'function'
                      ? (log.scannedAt as { toDate: () => Date }).toDate().toLocaleTimeString()
                      : 'Just now';

                  return (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {ts}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        {log.attendeeName}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700">
                        {log.rollNumber || '—'}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-700">{log.passCode}</td>
                      <td className="py-2.5 px-4 text-slate-600">{log.gateName}</td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {log.result === 'checked_in' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Checked In
                          </span>
                        ) : log.result === 'already_checked_in' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                            <AlertCircle className="w-3.5 h-3.5" />
                            Duplicate Scan
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-medium text-red-700">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            Invalid Pass
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
