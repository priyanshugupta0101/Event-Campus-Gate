import { sanitizeSpreadsheetCell } from '../utils/security';

export interface SheetSyncPayload {
  action: 'check_in' | 'bulk_sync';
  eventName: string;
  passId: string;
  name: string;
  phone: string;
  email: string;
  purpose: string;
  passType: string;
  organization: string;
  status: string;
  checkedInAt: string;
  checkedInBy: string;
  memberDomain: string;
  rows?: Record<string, string | number | boolean>[];
}

export function normalizeSheetUrlClient(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    const sheetMatch = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    if (sheetMatch && !parsed.searchParams.get('output') && !parsed.pathname.includes('/export')) {
      const gid = parsed.searchParams.get('gid') || parsed.hash.match(/gid=(\d+)/)?.[1] || '0';
      return `https://docs.google.com/spreadsheets/d/${sheetMatch[1]}/export?format=csv&gid=${gid}`;
    }
    const driveMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (parsed.hostname === 'drive.google.com' && driveMatch) {
      return `https://drive.google.com/uc?export=download&id=${driveMatch[1]}`;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export async function fetchSheetTextFromLink(url: string): Promise<string> {
  // First try backend proxy (/api/fetch-sheet) which avoids CORS in AI Studio / Node hosts
  try {
    const res = await fetch('/api/fetch-sheet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = (await res.json()) as { content?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || `Failed to fetch sheet (HTTP ${res.status}).`);
      }
      if (typeof data.content === 'string') {
        return data.content;
      }
    }
  } catch (err) {
    // Only rethrow explicit server validation errors; otherwise fall back to direct fetch (e.g. static Vercel)
    if (
      err instanceof Error &&
      (err.message.includes('private') ||
        err.message.includes('login') ||
        err.message.includes('valid public HTTPS'))
    ) {
      throw err;
    }
  }

  // Direct browser fetch fallback for static deployments (works for public Google Sheets CSV URLs)
  const exportUrl = normalizeSheetUrlClient(url);
  if (!exportUrl) {
    throw new Error('Enter a valid public HTTPS Google Sheets or Drive link.');
  }
  const direct = await fetch(exportUrl);
  if (!direct.ok) {
    throw new Error(
      'Unable to read link directly. Set sharing to "Anyone with the link can view" or upload the .xlsx/.csv file.'
    );
  }
  const text = await direct.text();
  if (text.trimStart().toLowerCase().startsWith('<!doctype html')) {
    throw new Error(
      'Link requires Google sign-in. Make it readable via link or upload the downloaded .xlsx/.csv file.'
    );
  }
  return text;
}

export async function syncCheckInToWebhook(
  webhookUrl: string,
  payload: SheetSyncPayload
): Promise<{ synced: boolean; error?: string }> {
  const trimmed = webhookUrl.trim();
  if (!trimmed) {
    return { synced: false };
  }

  const sanitizedPayload: SheetSyncPayload = {
    ...payload,
    eventName: sanitizeSpreadsheetCell(payload.eventName),
    passId: sanitizeSpreadsheetCell(payload.passId),
    name: sanitizeSpreadsheetCell(payload.name),
    phone: sanitizeSpreadsheetCell(payload.phone),
    email: sanitizeSpreadsheetCell(payload.email),
    purpose: sanitizeSpreadsheetCell(payload.purpose),
    passType: sanitizeSpreadsheetCell(payload.passType),
    organization: sanitizeSpreadsheetCell(payload.organization),
    status: sanitizeSpreadsheetCell(payload.status),
    checkedInBy: sanitizeSpreadsheetCell(payload.checkedInBy),
    memberDomain: sanitizeSpreadsheetCell(payload.memberDomain),
  };

  // Try backend forwarder first (avoids browser CORS)
  try {
    const res = await fetch('/api/sheet-webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ webhookUrl: trimmed, payload: sanitizedPayload }),
    });
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (res.ok && data.ok) {
        return { synced: true };
      }
      return { synced: false, error: data.error || 'Sheet webhook rejected the update.' };
    }
  } catch {
    // Fall through to direct browser POST for static Vercel deployments
  }

  try {
    await fetch(trimmed, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(sanitizedPayload),
    });
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      error: err instanceof Error ? err.message : 'Unable to reach Sheet webhook URL.',
    };
  }
}
