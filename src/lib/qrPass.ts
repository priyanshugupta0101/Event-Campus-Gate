import QRCode from 'qrcode';
import { type Attendee, type CollegeEvent } from '../types/event';

export async function generateQrDataUrl(text: string, size = 240): Promise<string> {
  return QRCode.toDataURL(text, {
    width: size,
    margin: 2,
    color: {
      dark: '#0F172A',
      light: '#FFFFFF',
    },
    errorCorrectionLevel: 'M',
  });
}

export async function downloadPassBadgePng(
  event: CollegeEvent,
  attendee: Attendee
): Promise<void> {
  const width = 760;
  const height = 420;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Clean white card with slate frame
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 12, width - 24, height - 24);

  // Top cobalt header band
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(12, 12, width - 24, 82);

  ctx.fillStyle = '#93C5FD';
  ctx.font = '600 13px sans-serif';
  ctx.fillText('OFFICIAL EVENT ENTRY PASS', 36, 42);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 24px sans-serif';
  ctx.fillText(event.title.slice(0, 38), 36, 74);

  // Attendee details (Left column)
  ctx.fillStyle = '#64748B';
  ctx.font = '600 12px sans-serif';
  ctx.fillText('ATTENDEE NAME', 36, 134);

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 28px sans-serif';
  ctx.fillText(attendee.fullName.slice(0, 26), 36, 166);

  ctx.fillStyle = '#475569';
  ctx.font = '500 16px sans-serif';
  ctx.fillText(
    `${attendee.rollNumber}  ·  ${attendee.department}  ·  ${attendee.year}`,
    36,
    198
  );

  ctx.fillStyle = '#64748B';
  ctx.font = '600 12px sans-serif';
  ctx.fillText('PASS CATEGORY & VENUE', 36, 246);

  ctx.fillStyle = '#1D4ED8';
  ctx.font = '700 17px sans-serif';
  ctx.fillText(`${attendee.ticketType} Pass`, 36, 272);

  ctx.fillStyle = '#334155';
  ctx.font = '500 15px sans-serif';
  ctx.fillText(`${event.venue}  ·  ${event.eventDate}`, 36, 298);

  // Pass Code Box at bottom-left
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(36, 326, 390, 56);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.strokeRect(36, 326, 390, 56);

  ctx.fillStyle = '#64748B';
  ctx.font = '600 11px sans-serif';
  ctx.fillText('PASS ID', 50, 346);

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 18px monospace';
  ctx.fillText(attendee.passCode, 50, 370);

  // QR Code (Right column)
  const qrDataUrl = await generateQrDataUrl(attendee.passCode, 250);
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = (err) => reject(err);
    img.src = qrDataUrl;
  });

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(472, 118, 252, 252);
  ctx.strokeStyle = '#E2E8F0';
  ctx.strokeRect(472, 118, 252, 252);
  ctx.drawImage(img, 480, 126, 236, 236);

  ctx.fillStyle = '#64748B';
  ctx.font = '500 12px sans-serif';
  ctx.fillText('Present QR code at entry gate', 514, 392);

  const link = document.createElement('a');
  link.download = `${attendee.rollNumber || attendee.passCode}-pass.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
