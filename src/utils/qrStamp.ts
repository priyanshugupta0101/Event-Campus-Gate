import QRCode from 'qrcode';
import type { EventSettings, Registration } from '../types/esummit';

export const OFFICIAL_PASS_TEMPLATE_PATH = '/assets/aistudio/IMG-20261225-WA0024_b5fb8fad.jpg';
export type QrRenderVariant = 'template' | 'plain';

let cachedTemplatePromise: Promise<HTMLImageElement> | null = null;

function loadPassTemplateImage(): Promise<HTMLImageElement> {
  if (!cachedTemplatePromise) {
    cachedTemplatePromise = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => {
        cachedTemplatePromise = null;
        reject(new Error('Could not load pass template image.'));
      };
      img.src = OFFICIAL_PASS_TEMPLATE_PATH;
    });
  }
  return cachedTemplatePromise;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export async function compressLogoFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload an image file (PNG, JPG, WebP, or SVG).');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode image.'));
    el.src = dataUrl;
  });

  const maxWidth = 680;
  const maxHeight = 160;
  const scale = Math.min(1, maxWidth / (img.width || 1), maxHeight / (img.height || 1));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, w, h);

  const png = canvas.toDataURL('image/png');
  if (png.length <= 200_000) return png;
  return canvas.toDataURL('image/jpeg', 0.82);
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

async function renderTemplateCardDataUrl(registration: Registration, qrValue: string): Promise<string> {
  try {
    if (typeof document !== 'undefined' && 'fonts' in document) {
      await document.fonts.ready;
    }
  } catch {
    // Proceed cleanly even if FontFaceSet readiness rejects
  }

  const templateImg = await loadPassTemplateImage();
  const W = templateImg.naturalWidth || 900;
  const H = templateImg.naturalHeight || 1400;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable.');

  ctx.drawImage(templateImg, 0, 0, W, H);

  // Scale reference coordinates from the 900x1400 base artwork
  const sx = W / 900;
  const sy = H / 1400;

  // 1. Replace placeholder QR box (159..741, 429..1011) with crisp white background
  ctx.save();
  drawRoundedRectPath(ctx, 159 * sx, 429 * sy, 582 * sx, 582 * sy, 28 * sx);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  // 2. Render ordinary, high-contrast black-on-white scannable QR code centered inside box
  const qrSize = Math.round(544 * sx);
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, qrValue, {
    width: qrSize,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
  const qrX = Math.round((W - qrSize) / 2);
  const qrY = Math.round(448 * sy);
  ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);

  // 3. Clear placeholder "Sample Name" & "Attendee" capsule without touching blue card or footer text
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(72 * sx, 1084 * sy, 756 * sx, 184 * sy);

  // 4. Draw attendee's actual name (auto-fit width cleanly)
  const displayName = (registration.name || 'Attendee').trim() || 'Attendee';
  let nameFontSize = Math.round(46 * sx);
  const maxNameWidth = 710 * sx;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#14142B';
  do {
    ctx.font = `700 ${nameFontSize}px "Plus Jakarta Sans", "DM Sans", Arial, sans-serif`;
    if (ctx.measureText(displayName).width <= maxNameWidth || nameFontSize <= Math.round(28 * sx)) {
      break;
    }
    nameFontSize -= 2;
  } while (nameFontSize > Math.round(28 * sx));

  const fittedName = truncateText(ctx, displayName, maxNameWidth);
  ctx.fillText(fittedName, W / 2, 1138 * sy);

  // 5. Draw crimson capsule for pass type (Attendee, VIP, Speaker, Delegate, etc.)
  const passLabel = (registration.passType || 'Attendee').trim() || 'Attendee';
  const pillFontSize = Math.round(28 * sx);
  ctx.font = `700 ${pillFontSize}px "Plus Jakarta Sans", "DM Sans", Arial, sans-serif`;
  const fittedPassLabel = truncateText(ctx, passLabel, 540 * sx);
  const labelWidth = ctx.measureText(fittedPassLabel).width;
  const pillWidth = Math.max(240 * sx, Math.min(640 * sx, labelWidth + 96 * sx));
  const pillHeight = 60 * sy;
  const pillX = (W - pillWidth) / 2;
  const pillY = 1188 * sy;

  ctx.save();
  drawRoundedRectPath(ctx, pillX, pillY, pillWidth, pillHeight, 30 * sy);
  ctx.fillStyle = '#A81219';
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(fittedPassLabel, W / 2, pillY + pillHeight / 2 + 1 * sy);

  return canvas.toDataURL('image/png');
}

async function renderPlainQrDataUrl(
  registration: Registration,
  qrValue: string,
  includeLabel: boolean
): Promise<string> {
  const qrSize = 320;
  const pad = 20;
  const labelHeight = includeLabel ? 56 : 0;
  const W = qrSize + pad * 2;
  const H = qrSize + pad * 2 + labelHeight;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable.');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, qrValue, {
    width: qrSize,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
  ctx.drawImage(qrCanvas, pad, pad, qrSize, qrSize);

  if (includeLabel) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#0F172A';
    ctx.font = '600 18px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText(truncateText(ctx, registration.name, W - 32), W / 2, pad + qrSize + 4);

    ctx.fillStyle = '#475569';
    ctx.font = '500 13px "JetBrains Mono", monospace';
    ctx.fillText(truncateText(ctx, registration.passId, W - 32), W / 2, pad + qrSize + 28);
  }

  return canvas.toDataURL('image/png');
}

export async function renderQrStampDataUrl(params: {
  registration: Registration;
  settings: EventSettings;
  includeLabel?: boolean;
  variant?: QrRenderVariant;
}): Promise<string> {
  const { registration, includeLabel = true, variant = 'template' } = params;
  const qrValue = (registration.qrPayload || registration.passId || '').trim();
  if (!qrValue) {
    throw new Error('Missing QR code value for this attendee.');
  }

  if (variant === 'plain') {
    return renderPlainQrDataUrl(registration, qrValue, includeLabel);
  }

  return renderTemplateCardDataUrl(registration, qrValue);
}

export function downloadDataUrl(dataUrl: string, fileName: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = fileName;
  a.click();
}

export async function printStampGridSheet(params: {
  registrations: Registration[];
  settings: EventSettings;
  variant?: QrRenderVariant;
}): Promise<void> {
  const variant = params.variant || 'template';
  const items: { reg: Registration; url: string }[] = [];
  for (const reg of params.registrations) {
    const url = await renderQrStampDataUrl({
      registration: reg,
      settings: params.settings,
      includeLabel: true,
      variant,
    });
    items.push({ reg, url });
  }

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(`<!doctype html><html><head><title>${params.settings.eventName} QR Passes</title>
    <style>
      @page { size: A4; margin: 12mm; }
      body { margin: 0; font-family: Arial, sans-serif; }
      .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8mm; }
      .card { break-inside: avoid; border: 1px solid #e2e8f0; border-radius: 6px; padding: 4px; text-align: center; }
      .card img { width: 100%; max-width: 56mm; height: auto; display: block; margin: 0 auto; border-radius: 4px; }
    </style>
  </head><body><div class="grid"></div></body></html>`);
  doc.close();

  const grid = doc.querySelector('.grid');
  if (grid) {
    for (const item of items) {
      const wrap = doc.createElement('div');
      wrap.className = 'card';
      const img = doc.createElement('img');
      img.src = item.url;
      img.alt = item.reg.name;
      wrap.appendChild(img);
      grid.appendChild(wrap);
    }
  }

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      document.body.removeChild(iframe);
    }, 1000);
  }, 250);
}
