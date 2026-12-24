import QRCode from 'qrcode';
import type { EventSettings, Registration } from '../types/esummit';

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

  const maxSide = 220;
  const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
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

export async function renderQrStampDataUrl(params: {
  registration: Registration;
  settings: EventSettings;
  includeLabel?: boolean;
}): Promise<string> {
  const { registration, includeLabel = true } = params;
  const qrValue = (registration.qrPayload || registration.passId || '').trim();
  if (!qrValue) {
    throw new Error('Missing QR code value for this attendee.');
  }

  // Simple, crisp black-on-white QR code (zero template/stickers/overlays)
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

export function downloadDataUrl(dataUrl: string, fileName: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = fileName;
  a.click();
}

export async function printStampGridSheet(params: {
  registrations: Registration[];
  settings: EventSettings;
}): Promise<void> {
  const items: { reg: Registration; url: string }[] = [];
  for (const reg of params.registrations) {
    const url = await renderQrStampDataUrl({
      registration: reg,
      settings: params.settings,
      includeLabel: true,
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
  doc.write(`<!doctype html><html><head><title>${params.settings.eventName} QR Codes</title>
    <style>
      @page { size: A4; margin: 12mm; }
      body { margin: 0; font-family: Arial, sans-serif; }
      .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8mm; }
      .card { break-inside: avoid; border: 1px solid #e2e8f0; border-radius: 6px; padding: 6px; text-align: center; }
      .card img { width: 100%; max-width: 54mm; height: auto; display: block; margin: 0 auto; }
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
