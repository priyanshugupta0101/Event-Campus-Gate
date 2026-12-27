import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { BrandMark } from '../common/BrandMark';
import jsQR from 'jsqr';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  ImageUp,
  LogOut,
  QrCode,
  Search,
  ShieldAlert,
  SwitchCamera,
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
  const [cameraPermission, setCameraPermission] = useState<'granted' | 'prompt' | 'denied' | 'unknown'>('unknown');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [manualInput, setManualInput] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const [popup, setPopup] = useState<ScanPopupOutcome | null>(null);
  const [lastOutcome, setLastOutcome] = useState<ScanPopupOutcome | null>(null);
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
        setLastOutcome(outcome);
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
        setCameraError('Camera is unavailable on this browser. You can use Upload QR or Manual Check-In instead.');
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
        setCameraPermission('granted');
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
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraPermission('denied');
          setCameraError(
            'Camera access is blocked by your browser. Browsers cannot re-show the popup after Deny — open the site settings (lock or tune icon in the address bar), set Camera to Allow, then click Try Again.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setCameraError('No camera was found on this device. Use Upload QR or Manual Check-In instead.');
        } else if (name === 'NotReadableError' || name === 'TrackStartError') {
          setCameraError('Camera is already in use by another app or tab. Close it and click Try Again.');
        } else {
          setCameraError(
            err instanceof Error ? err.message : 'Unable to start camera. Check browser permissions and try again.'
          );
        }
        stopCamera();
      }
    },
    [scanFrame, stopCamera]
  );

  // Passively inspect permission status without triggering a prompt on page load
  useEffect(() => {
    let mounted = true;
    let statusObj: PermissionStatus | null = null;
    const checkPermission = async () => {
      try {
        if (!navigator.permissions?.query) return;
        const status = await navigator.permissions.query({ name: 'camera' as PermissionName });
        if (!mounted) return;
        statusObj = status;
        setCameraPermission(status.state);
        status.onchange = () => {
          if (!mounted) return;
          setCameraPermission(status.state);
          if (status.state === 'granted') {
            setCameraError(null);
          }
        };
      } catch {
        // Browser does not support camera permission query API
      }
    };
    void checkPermission();
    return () => {
      mounted = false;
      if (statusObj) statusObj.onchange = null;
    };
  }, []);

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

  const switchToNextCamera = () => {
    if (devices.length < 2) return;
    const currentIdx = devices.findIndex((d) => d.deviceId === selectedDeviceId);
    const nextDevice = devices[(currentIdx + 1) % devices.length];
    if (!nextDevice) return;
    setSelectedDeviceId(nextDevice.deviceId);
    if (cameraActive) void startCamera(nextDevice.deviceId);
  };

  const visibleLogs =
    logScope === 'mine' ? checkIns.filter((c) => c.memberId === member.id) : checkIns;

  return (
    <div className="min-h-screen bg-transparent flex flex-col">
      <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 bg-[#FAF6EF]/90 backdrop-blur-md border-b border-[#D8CEBB] flex items-center justify-between gap-8">
        <BrandMark settings={settings} size="header" />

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
            className="tactile-key inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </header>

      <main className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6 flex-1">
        {/* TOP: Focused QR Scanner */}
        <section className="paper-card rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-200 flex items-center justify-between gap-3 bg-[#FAF6EF]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#2E4A3F] text-[#FAF6EF] flex items-center justify-center shrink-0">
                <QrCode className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm font-semibold text-zinc-900 leading-tight truncate">
                  Gate QR Scanner
                </h1>
                <p className="text-[11px] text-zinc-500 leading-tight truncate">
                  {cameraActive ? 'Camera active · Align pass inside frame' : 'Ready to scan or search passes'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {devices.length > 1 && (
                <button
                  type="button"
                  onClick={switchToNextCamera}
                  aria-label="Switch camera"
                  title="Switch camera"
                  className="tactile-key h-9 px-3 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 cursor-pointer whitespace-nowrap"
                >
                  <SwitchCamera className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Flip</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSoundEnabled((s) => !s)}
                aria-label={soundEnabled ? 'Mute sound' : 'Enable sound'}
                title={soundEnabled ? 'Mute chime' : 'Enable chime'}
                className={`tactile-key h-9 w-9 rounded-lg flex items-center justify-center cursor-pointer ${
                  soundEnabled ? 'text-[#2E4A3F]' : 'text-zinc-400'
                }`}
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            {/* LEFT: Camera Viewfinder */}
            <div className="lg:col-span-7 flex flex-col bg-[#1F1C18]">
              <div className="relative aspect-[4/3] sm:aspect-[16/10] min-h-[260px] max-h-[380px] w-full flex items-center justify-center overflow-hidden bg-[#171512]">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                />
                <canvas ref={canvasRef} className="hidden" />

                {cameraActive ? (
                  <>
                    {/* Dimmed surrounding scrim with precision corner brackets */}
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                      <div className="relative w-48 h-48 sm:w-56 sm:h-56 shadow-[0_0_0_9999px_rgba(23,21,18,0.52)] rounded-2xl overflow-hidden">
                        {/* Corner brackets */}
                        <span className="absolute top-0 left-0 w-7 h-7 border-t-[3px] border-l-[3px] border-[#FAF6EF] rounded-tl-xl" />
                        <span className="absolute top-0 right-0 w-7 h-7 border-t-[3px] border-r-[3px] border-[#FAF6EF] rounded-tr-xl" />
                        <span className="absolute bottom-0 left-0 w-7 h-7 border-b-[3px] border-l-[3px] border-[#FAF6EF] rounded-bl-xl" />
                        <span className="absolute bottom-0 right-0 w-7 h-7 border-b-[3px] border-r-[3px] border-[#FAF6EF] rounded-br-xl" />

                        {/* Smooth scan sweep line */}
                        <div className="absolute inset-x-3 top-2 bottom-2 overflow-hidden">
                          <div className="animate-qr-scan h-full w-full flex flex-col justify-start">
                            <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-[#7DD3B0] to-transparent shadow-[0_0_12px_rgba(125,211,176,0.9)]" />
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="pointer-events-none absolute bottom-3 inset-x-0 flex justify-center">
                      <span className="px-3 py-1 rounded-md bg-[#171512]/80 text-[#FAF6EF] text-[11px] font-medium tracking-tight">
                        Hold attendee QR pass steady in the frame
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="px-6 py-8 flex flex-col items-center text-center max-w-xs space-y-4">
                    {/* Idle viewfinder graphic */}
                    <div className="relative w-24 h-24 rounded-2xl border border-[#FAF6EF]/15 bg-[#FAF6EF]/[0.04] flex items-center justify-center">
                      <span className="absolute -top-0.5 -left-0.5 w-4 h-4 border-t-2 border-l-2 border-[#7DD3B0] rounded-tl-lg" />
                      <span className="absolute -top-0.5 -right-0.5 w-4 h-4 border-t-2 border-r-2 border-[#7DD3B0] rounded-tr-lg" />
                      <span className="absolute -bottom-0.5 -left-0.5 w-4 h-4 border-b-2 border-l-2 border-[#7DD3B0] rounded-bl-lg" />
                      <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 border-b-2 border-r-2 border-[#7DD3B0] rounded-br-lg" />
                      <QrCode className="w-10 h-10 text-[#FAF6EF]/75" strokeWidth={1.5} />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-[#FAF6EF]">
                        {cameraPermission === 'denied' ? 'Camera access is blocked' : 'Camera is paused'}
                      </p>
                      <p className="text-xs text-[#C7BBA6] leading-relaxed">
                        {cameraPermission === 'denied'
                          ? 'Allow Camera in your browser site settings (lock icon in the address bar), then tap Try Again.'
                          : cameraPermission === 'granted'
                            ? 'Permission is already granted — tap Start Camera to scan passes immediately.'
                            : 'Tap Start Camera and allow camera access to scan E-Summit or Concept QR passes.'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => void startCamera(selectedDeviceId || undefined)}
                        className="tactile-forest h-11 px-5 rounded-lg inline-flex items-center gap-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <Camera className="w-4 h-4" />
                        {cameraPermission === 'denied' ? 'Try Again' : 'Start Camera'}
                      </button>
                      {cameraPermission === 'denied' && (
                        <label className="h-11 px-4 rounded-lg inline-flex items-center gap-2 text-xs font-medium text-[#FAF6EF] bg-[#332E27] border border-[#FAF6EF]/15 hover:bg-[#3F382F] cursor-pointer whitespace-nowrap">
                          <ImageUp className="w-4 h-4" />
                          Upload QR
                          <input type="file" accept="image/*" onChange={handleImageUpload} className="sr-only" />
                        </label>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Camera Action Bar */}
              <div className="px-4 py-3 bg-[#26221D] border-t border-[#FAF6EF]/10 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                  {cameraActive ? (
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="h-10 px-4 rounded-lg inline-flex items-center gap-2 text-xs font-medium text-[#FAF6EF] bg-[#3A332B] border border-[#FAF6EF]/15 hover:bg-[#494036] cursor-pointer whitespace-nowrap"
                    >
                      <CameraOff className="w-3.5 h-3.5" />
                      Stop Camera
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void startCamera(selectedDeviceId || undefined)}
                      className="h-10 px-4 rounded-lg inline-flex items-center gap-2 text-xs font-medium text-[#FAF6EF] bg-[#2E4A3F] border border-[#426658] hover:bg-[#253D34] cursor-pointer whitespace-nowrap"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      {cameraPermission === 'denied' ? 'Try Again' : 'Start Camera'}
                    </button>
                  )}

                  <label className="h-10 px-3.5 rounded-lg inline-flex items-center gap-2 text-xs font-medium text-[#EAE2D3] bg-[#332E27] border border-[#FAF6EF]/12 hover:bg-[#3F382F] cursor-pointer whitespace-nowrap">
                    <ImageUp className="w-3.5 h-3.5" />
                    Upload QR
                    <input type="file" accept="image/*" onChange={handleImageUpload} className="sr-only" />
                  </label>
                </div>

                {devices.length > 1 && (
                  <select
                    aria-label="Select camera"
                    value={selectedDeviceId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSelectedDeviceId(id);
                      if (cameraActive) void startCamera(id);
                    }}
                    className="h-10 pl-3 pr-8 text-xs font-medium rounded-lg border border-[#C7BBA6] bg-[#FAF6EF] text-zinc-900 max-w-[170px] truncate cursor-pointer"
                  >
                    {devices.map((d, idx) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label || `Camera ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {/* RIGHT: Manual Lookup & Instant Readout */}
            <div className="lg:col-span-5 p-5 sm:p-6 flex flex-col justify-between gap-5 border-t lg:border-t-0 lg:border-l border-zinc-200 bg-[#FAF6EF]">
              <form onSubmit={(e) => void handleManualSubmit(e)} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="desk-manual-input"
                    className="block text-sm font-semibold text-zinc-900"
                  >
                    Manual Check-In
                  </label>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Enter a Pass ID, QR code value, email, or phone number.
                  </p>
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="desk-manual-input"
                    type="text"
                    value={manualInput}
                    onChange={(e) => setManualInput(e.target.value)}
                    placeholder="ES-2027-0001 or email"
                    className="w-full h-11 pl-9 pr-3 text-sm font-mono bg-[#FCF9F4] border border-zinc-300 rounded-lg hover:border-zinc-400 focus:border-[#2E4A3F] focus:shadow-[0_0_0_3px_rgba(46,74,63,0.16)] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isScanning || !manualInput.trim()}
                  className="tactile-primary w-full h-11 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-40"
                >
                  {isScanning ? 'Verifying Pass...' : 'Verify & Check In'}
                </button>
              </form>

              {cameraError && (
                <div className="flex flex-col gap-2 px-3.5 py-3 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                    <span className="leading-relaxed">{cameraError}</span>
                  </div>
                  {cameraPermission === 'denied' && (
                    <div className="pl-6 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void startCamera(selectedDeviceId || undefined)}
                        className="text-xs font-semibold text-amber-900 underline underline-offset-2 hover:text-zinc-900 cursor-pointer"
                      >
                        Check permission again
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Last Scan Quick Readout */}
              {lastOutcome ? (
                <div
                  className={`rounded-lg border px-3.5 py-3 space-y-1 ${
                    lastOutcome.status === 'checked_in' || lastOutcome.status === 'new_from_qr'
                      ? 'bg-emerald-50 border-emerald-200'
                      : lastOutcome.status === 'already_checked_in'
                        ? 'bg-amber-50 border-amber-200'
                        : 'bg-red-50 border-red-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-medium">
                    <span
                      className={
                        lastOutcome.status === 'checked_in' || lastOutcome.status === 'new_from_qr'
                          ? 'text-emerald-800'
                          : lastOutcome.status === 'already_checked_in'
                            ? 'text-amber-800'
                            : 'text-red-800'
                      }
                    >
                      Last Scan · {lastOutcome.title}
                    </span>
                    <span className="font-mono text-zinc-500">
                      {lastOutcome.passId || '—'}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-zinc-900 truncate">
                    {lastOutcome.attendeeName}
                  </p>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-zinc-300 px-3.5 py-3 text-xs text-zinc-500">
                  Your most recent scan result will appear here for quick confirmation.
                </div>
              )}

              <div className="pt-3 border-t border-zinc-200 flex items-center justify-between text-xs text-zinc-500">
                <span>Operator</span>
                <span className="font-medium text-zinc-900">
                  {member.name}
                  <span className="mx-1.5 text-zinc-300">·</span>
                  {member.domain}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* DASHBOARD: 4 Live Desk Counts */}
        <section
          aria-label="Check-in dashboard"
          className="paper-card rounded-xl overflow-hidden grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-zinc-200"
        >
          <div className="p-5">
            <p className="text-xs font-medium text-zinc-500">Your Check-Ins</p>
            <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-zinc-900">
              {myCheckIns}
            </p>
          </div>
          <div className="p-5 bg-[#2E4A3F]/[0.04]">
            <p className="text-xs font-medium text-[#2E4A3F]">Total Checked In</p>
            <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-[#2E4A3F]">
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
        <section className="paper-card rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-200 bg-[#FAF6EF] flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-zinc-900">Recent Scans</h2>
            <div className="flex items-center gap-1 p-1 bg-[#ECE5D8] border border-[#D8CEBB] rounded-lg">
              <button
                type="button"
                onClick={() => setLogScope('mine')}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 ${
                  logScope === 'mine'
                    ? 'bg-[#FAF6EF] text-[#2E4A3F] font-semibold shadow-xs border border-[#D8CEBB]/70'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                My Scans
              </button>
              <button
                type="button"
                onClick={() => setLogScope('all')}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 ${
                  logScope === 'all'
                    ? 'bg-[#FAF6EF] text-[#2E4A3F] font-semibold shadow-xs border border-[#D8CEBB]/70'
                    : 'text-zinc-600 hover:text-zinc-900'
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
                  <tr className="bg-[#F3EEE4] border-b border-zinc-200 text-zinc-600 font-medium">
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
                    <tr key={log.id} className="hover:bg-[#F3EEE4]/65">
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
          <div className="bg-[#FAF6EF] border border-zinc-200 rounded-xl w-full max-w-md overflow-hidden shadow-2xl">
            <div
              className={`px-6 pt-6 pb-4 flex items-start justify-between gap-4 border-b ${
                popup.status === 'checked_in' || popup.status === 'new_from_qr'
                  ? 'bg-emerald-50 border-emerald-200'
                  : popup.status === 'already_checked_in'
                    ? 'bg-amber-50 border-amber-200'
                    : 'bg-red-50 border-red-200'
              }`}
            >
              <div className="flex items-start gap-3">
                {popup.status === 'checked_in' || popup.status === 'new_from_qr' ? (
                  <CheckCircle2 className="w-7 h-7 text-emerald-700 shrink-0 mt-0.5" />
                ) : popup.status === 'already_checked_in' ? (
                  <AlertCircle className="w-7 h-7 text-amber-700 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-7 h-7 text-red-700 shrink-0 mt-0.5" />
                )}
                <div>
                  <p
                    className={`text-xs font-semibold ${
                      popup.status === 'checked_in' || popup.status === 'new_from_qr'
                        ? 'text-emerald-800'
                        : popup.status === 'already_checked_in'
                          ? 'text-amber-800'
                          : 'text-red-800'
                    }`}
                  >
                    {popup.title}
                  </p>
                  <h2 className="text-xl font-bold text-zinc-900 mt-0.5">{popup.attendeeName}</h2>
                  <p className="text-xs text-zinc-700 mt-1">{popup.message}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPopup(null)}
                aria-label="Close popup"
                className="p-1.5 text-zinc-500 hover:text-zinc-900 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {popup.status !== 'invalid' && (
              <div className="mx-6 my-4 divide-y divide-zinc-200 text-xs">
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

            <div className="px-6 py-4 bg-[#F3EEE4] border-t border-zinc-200">
              <button
                type="button"
                onClick={() => setPopup(null)}
                className="tactile-primary w-full h-11 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Scan Next Guest
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
