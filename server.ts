import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import nodemailer from 'nodemailer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_FETCH_BYTES = 5 * 1024 * 1024;
const ALLOWED_SHEET_HOSTS = new Set([
  'docs.google.com',
  'sheets.googleapis.com',
  'drive.google.com',
  'googleusercontent.com',
]);
const ALLOWED_WEBHOOK_HOSTS = new Set([
  'script.google.com',
  'script.googleusercontent.com',
]);

function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripHeaderBreaks(value: string): string {
  return String(value).replace(/[\r\n]+/g, ' ').trim();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

function normalizeGoogleSheetUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (!ALLOWED_SHEET_HOSTS.has(parsed.hostname)) return null;

  // Convert standard Google Sheets edit/view URLs into direct CSV export URLs
  const sheetMatch = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (sheetMatch && !parsed.searchParams.get('output') && !parsed.pathname.includes('/export')) {
    const gid = parsed.searchParams.get('gid') || parsed.hash.match(/gid=(\d+)/)?.[1] || '0';
    return `https://docs.google.com/spreadsheets/d/${sheetMatch[1]}/export?format=csv&gid=${gid}`;
  }

  // Convert Google Drive file links to direct download URLs
  const driveMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (parsed.hostname === 'drive.google.com' && driveMatch) {
    return `https://drive.google.com/uc?export=download&id=${driveMatch[1]}`;
  }

  return parsed.toString();
}

function isAllowedWebhookUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_WEBHOOK_HOSTS.has(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

function createTransporter() {
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = port === 465 || process.env.SMTP_SECURE === 'true';
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST!.trim(),
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER!.trim(),
      pass: process.env.SMTP_PASS!.trim(),
    },
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });
  app.use(express.json({ limit: '15mb' }));

  // --- Email Configuration Status (never leaks credentials) ---
  app.get('/api/email-status', (_req: Request, res: Response) => {
    const configured = isSmtpConfigured();
    res.json({
      configured,
      fromAddress: configured ? process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim() || '' : '',
    });
  });

  // --- Safe Google Sheets / Drive Link Fetcher ---
  app.post('/api/fetch-sheet', async (req: Request, res: Response) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    const exportUrl = normalizeGoogleSheetUrl(rawUrl);
    if (!exportUrl) {
      res.status(400).json({
        error: 'Please enter a valid public HTTPS Google Sheets or Google Drive link.',
      });
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const upstream = await fetch(exportUrl, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          Accept: 'text/csv,text/plain,application/json,*/*',
        },
      });

      if (!upstream.ok) {
        res.status(upstream.status).json({
          error:
            upstream.status === 401 || upstream.status === 403
              ? 'Sheet is private. Set sharing to "Anyone with the link can view" or download it as .xlsx/.csv and upload.'
              : `Unable to fetch sheet (HTTP ${upstream.status}).`,
        });
        return;
      }

      const contentType = upstream.headers.get('content-type') || '';
      if (contentType.includes('text/html')) {
        res.status(403).json({
          error:
            'This Google link returned a login or preview page. Set link sharing to "Anyone with the link can view", or upload the .xlsx/.csv file directly.',
        });
        return;
      }

      const arrayBuf = await upstream.arrayBuffer();
      if (arrayBuf.byteLength > MAX_FETCH_BYTES) {
        res.status(413).json({ error: 'Sheet exceeds the 5 MB limit. Upload a smaller file.' });
        return;
      }

      const text = new TextDecoder('utf-8').decode(arrayBuf);
      res.json({ content: text, contentType, resolvedUrl: exportUrl });
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'AbortError'
          ? 'Request timed out while fetching the sheet.'
          : 'Could not reach the Google Sheet link. Try uploading the downloaded file instead.';
      res.status(502).json({ error: message });
    } finally {
      clearTimeout(timeout);
    }
  });

  // --- Safe Google Apps Script Webhook Forwarder (no OAuth required) ---
  app.post('/api/sheet-webhook', async (req: Request, res: Response) => {
    const webhookUrl = typeof req.body?.webhookUrl === 'string' ? req.body.webhookUrl : '';
    const parsedUrl = isAllowedWebhookUrl(webhookUrl);
    if (!parsedUrl) {
      res.status(400).json({
        error: 'Webhook URL must be an HTTPS Google Apps Script URL (https://script.google.com/...).',
      });
      return;
    }

    const payload = req.body?.payload;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      res.status(400).json({ error: 'Invalid sync payload.' });
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const upstream = await fetch(parsedUrl.toString(), {
        method: 'POST',
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!upstream.ok) {
        res.status(502).json({ error: `Apps Script returned HTTP ${upstream.status}.` });
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(502).json({ error: 'Failed to reach Google Apps Script webhook.' });
    } finally {
      clearTimeout(timeout);
    }
  });

  // --- Send Stamp QR Passes via SMTP Email ---
  app.post('/api/send-qr-emails', async (req: Request, res: Response) => {
    if (!isSmtpConfigured()) {
      res.status(503).json({
        error:
          'SMTP email is not configured on the server yet. Add SMTP_HOST, SMTP_USER, and SMTP_PASS in your environment secrets to send emails directly.',
      });
      return;
    }

    const rawItems = Array.isArray(req.body?.recipients) ? req.body.recipients : [];
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'No recipients provided.' });
      return;
    }
    if (rawItems.length > 50) {
      res.status(400).json({ error: 'Send at most 50 emails per batch.' });
      return;
    }

    const eventName = stripHeaderBreaks(String(req.body?.eventName || 'e-Summit')).slice(0, 100);
    const subjectTemplate = stripHeaderBreaks(
      String(req.body?.subject || 'Your {eventName} Entry Stamp & QR Pass')
    ).slice(0, 180);
    const bodyTemplate = String(
      req.body?.message ||
        'Hi {name},\n\nHere is your official QR stamp pass for {eventName}. Show this stamp at the registration desk for instant check-in.'
    ).slice(0, 2000);

    const fromAddress = stripHeaderBreaks(
      process.env.SMTP_FROM?.trim() || `${eventName} <${process.env.SMTP_USER!.trim()}>`
    );

    const transporter = createTransporter();
    const results: { id: string; email: string; ok: boolean; error?: string }[] = [];

    for (const item of rawItems) {
      const id = String(item?.id || '').slice(0, 128);
      const email = stripHeaderBreaks(String(item?.email || '')).slice(0, 160);
      const name = String(item?.name || 'Participant').slice(0, 120);
      const passId = String(item?.passId || '').slice(0, 64);
      const phone = String(item?.phone || '').slice(0, 40);
      const purpose = String(item?.purpose || '').slice(0, 120);
      const passType = String(item?.passType || '').slice(0, 60);
      const organization = String(item?.organization || '').slice(0, 120);
      const qrDataUrl = typeof item?.qrDataUrl === 'string' ? item.qrDataUrl : '';

      if (!isValidEmail(email)) {
        results.push({ id, email, ok: false, error: 'Invalid email address' });
        continue;
      }

      if (!qrDataUrl.startsWith('data:image/png;base64,') || qrDataUrl.length > 2_000_000) {
        results.push({ id, email, ok: false, error: 'Invalid QR image data' });
        continue;
      }

      const base64Png = qrDataUrl.slice('data:image/png;base64,'.length);

      const interpolate = (tpl: string) =>
        tpl
          .replace(/\{name\}/g, name)
          .replace(/\{passId\}/g, passId)
          .replace(/\{passType\}/g, passType)
          .replace(/\{purpose\}/g, purpose)
          .replace(/\{eventName\}/g, eventName)
          .replace(/\{organization\}/g, organization);

      const subject = stripHeaderBreaks(interpolate(subjectTemplate));
      const safeBodyHtml = escapeHtml(interpolate(bodyTemplate)).replace(/\n/g, '<br/>');

      const html = `
        <div style="font-family: 'DM Sans', Arial, sans-serif; color:#0f172a; max-width:520px; margin:0 auto; padding:24px; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px;">
          <h2 style="margin:0 0 12px; font-size:20px; color:#0f172a;">${escapeHtml(eventName)} — Entry Pass</h2>
          <p style="font-size:14px; line-height:1.6; color:#334155; margin:0 0 18px;">${safeBodyHtml}</p>
          <div style="text-align:center; padding:16px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; margin-bottom:18px;">
            <img src="cid:esummit-qr-stamp" alt="e-Summit QR Stamp for ${escapeHtml(name)}" style="width:220px; height:auto; display:inline-block; border-radius:8px;" />
          </div>
          <table style="width:100%; border-collapse:collapse; font-size:13px; color:#334155;">
            <tr><td style="padding:6px 0; color:#64748b;">Pass ID</td><td style="padding:6px 0; font-family:monospace; font-weight:600; text-align:right;">${escapeHtml(passId)}</td></tr>
            <tr><td style="padding:6px 0; color:#64748b;">Name</td><td style="padding:6px 0; font-weight:600; text-align:right;">${escapeHtml(name)}</td></tr>
            <tr><td style="padding:6px 0; color:#64748b;">Pass Type</td><td style="padding:6px 0; text-align:right;">${escapeHtml(passType || 'Standard')}</td></tr>
            <tr><td style="padding:6px 0; color:#64748b;">Purpose</td><td style="padding:6px 0; text-align:right;">${escapeHtml(purpose || 'Event Access')}</td></tr>
            ${phone ? `<tr><td style="padding:6px 0; color:#64748b;">Phone</td><td style="padding:6px 0; font-family:monospace; text-align:right;">${escapeHtml(phone)}</td></tr>` : ''}
          </table>
          <p style="margin:18px 0 0; font-size:12px; color:#64748b;">Your QR stamp is also attached as a PNG file for quick access at the registration desk.</p>
        </div>
      `;

      try {
        await transporter.sendMail({
          from: fromAddress,
          to: email,
          subject,
          text: `${interpolate(bodyTemplate)}\n\nPass ID: ${passId}\nName: ${name}\nPass Type: ${passType}\nPurpose: ${purpose}\nPhone: ${phone}`,
          html,
          attachments: [
            {
              filename: `${passId || 'esummit-pass'}.png`,
              content: Buffer.from(base64Png, 'base64'),
              cid: 'esummit-qr-stamp',
            },
          ],
        });
        results.push({ id, email, ok: true });
      } catch (err) {
        results.push({
          id,
          email,
          ok: false,
          error: err instanceof Error ? err.message : 'SMTP delivery failed',
        });
      }
    }

    res.json({
      sent: results.filter((r) => r.ok).length,
      failed: results.filter((r) => !r.ok).length,
      results,
    });
  });

  // --- Serve Vite in Dev / Static dist in Production ---
  const distPath = path.resolve(__dirname, 'dist');
  const isProduction = process.env.NODE_ENV === 'production' && fs.existsSync(distPath);

  if (isProduction) {
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`e-Summit Check-In running on http://localhost:${PORT}`);
  });
}

void startServer();
