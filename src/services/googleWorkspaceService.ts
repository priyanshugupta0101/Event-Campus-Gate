import type { CheckInRecord, EventSettings, Registration, TeamMember } from '../types/esummit';
import { sanitizeSpreadsheetCell } from '../utils/security';

export class WorkspaceAuthError extends Error {
  constructor(message = 'Your Google connection expired. Please reconnect your Gmail account.') {
    super(message);
    this.name = 'WorkspaceAuthError';
  }
}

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

function utf8ToBase64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64UrlEncodeUtf8(input: string): string {
  return utf8ToBase64(input).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function wrapBase64(b64: string): string {
  return b64.replace(/(.{76})/g, '$1\r\n');
}

function encodeMimeHeader(value: string): string {
  const clean = stripHeaderBreaks(value);
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${utf8ToBase64(clean)}?=`;
}

export function extractSpreadsheetId(rawUrlOrId: string): string | null {
  const trimmed = rawUrlOrId.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (match) return match[1];
  if (/^[a-zA-Z0-9_-]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

// --- Gmail API: Send Stamp QR Pass directly from connected Gmail ---
export async function sendStampPassViaGmail(params: {
  accessToken: string;
  fromEmail: string;
  eventName: string;
  recipient: Registration;
  subjectTemplate: string;
  messageTemplate: string;
  qrDataUrl: string;
}): Promise<void> {
  const {
    accessToken,
    fromEmail,
    eventName,
    recipient,
    subjectTemplate,
    messageTemplate,
    qrDataUrl,
  } = params;

  const toEmail = stripHeaderBreaks(recipient.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(toEmail)) {
    throw new Error('Invalid recipient email address.');
  }

  if (!qrDataUrl.startsWith('data:image/png;base64,')) {
    throw new Error('Invalid QR code image data.');
  }

  const interpolate = (tpl: string) =>
    tpl
      .replace(/\{name\}/g, recipient.name)
      .replace(/\{passId\}/g, recipient.passId)
      .replace(/\{passType\}/g, recipient.passType || 'Standard')
      .replace(/\{purpose\}/g, recipient.purpose || 'Event Entry')
      .replace(/\{eventName\}/g, eventName)
      .replace(/\{organization\}/g, recipient.organization || '');

  const subject = stripHeaderBreaks(interpolate(subjectTemplate));
  const plainBody = `${interpolate(messageTemplate)}\n\nPass ID: ${recipient.passId}\nName: ${recipient.name}\nPass Type: ${recipient.passType || 'Standard'}\nPurpose: ${recipient.purpose || 'Event Entry'}${recipient.phone ? `\nPhone: ${recipient.phone}` : ''}`;
  const htmlMessage = escapeHtml(interpolate(messageTemplate)).replace(/\n/g, '<br/>');

  const htmlBody = [
    `<div style="font-family:Arial,sans-serif;color:#0f172a;max-width:520px;margin:0 auto;padding:24px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;">`,
    `<h2 style="margin:0 0 12px;font-size:20px;color:#0f172a;">${escapeHtml(eventName)} — QR Pass</h2>`,
    `<p style="font-size:14px;line-height:1.6;color:#334155;margin:0 0 18px;">${htmlMessage}</p>`,
    `<div style="text-align:center;margin-bottom:20px;">`,
    `<img src="cid:esummit-qr-stamp" alt="QR pass for ${escapeHtml(recipient.name)}" style="width:100%;max-width:340px;height:auto;display:block;margin:0 auto;border-radius:12px;border:1px solid #e2e8f0;" />`,
    `</div>`,
    `<table style="width:100%;border-collapse:collapse;font-size:13px;color:#334155;">`,
    `<tr><td style="padding:6px 0;color:#64748b;">Pass ID</td><td style="padding:6px 0;font-family:monospace;font-weight:700;text-align:right;">${escapeHtml(recipient.passId)}</td></tr>`,
    `<tr><td style="padding:6px 0;color:#64748b;">Name</td><td style="padding:6px 0;font-weight:700;text-align:right;">${escapeHtml(recipient.name)}</td></tr>`,
    `<tr><td style="padding:6px 0;color:#64748b;">Pass Type</td><td style="padding:6px 0;text-align:right;">${escapeHtml(recipient.passType || 'Standard')}</td></tr>`,
    `<tr><td style="padding:6px 0;color:#64748b;">Purpose</td><td style="padding:6px 0;text-align:right;">${escapeHtml(recipient.purpose || 'Event Entry')}</td></tr>`,
    recipient.phone
      ? `<tr><td style="padding:6px 0;color:#64748b;">Phone</td><td style="padding:6px 0;font-family:monospace;text-align:right;">${escapeHtml(recipient.phone)}</td></tr>`
      : '',
    `</table>`,
    `<p style="margin:18px 0 0;font-size:12px;color:#64748b;">Your personalized QR pass is shown above and attached as a PNG image file so you can save it and show it at the entry gate.</p>`,
    `</div>`,
  ].join('');

  const pngBase64 = qrDataUrl.slice('data:image/png;base64,'.length);
  const wrappedPng = wrapBase64(pngBase64);
  const safeFileName = `${(recipient.passId || 'esummit-pass').replace(/[^a-zA-Z0-9_-]/g, '')}-qr-pass.png`;
  const uid = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const boundaryMixed = `es_mix_${uid}`;
  const boundaryRelated = `es_rel_${uid}`;
  const boundaryAlt = `es_alt_${uid}`;

  const mimeLines = [
    `From: ${encodeMimeHeader(eventName)} <${stripHeaderBreaks(fromEmail)}>`,
    `To: ${toEmail}`,
    `Subject: ${encodeMimeHeader(subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundaryMixed}"`,
    '',
    `--${boundaryMixed}`,
    `Content-Type: multipart/related; boundary="${boundaryRelated}"`,
    '',
    `--${boundaryRelated}`,
    `Content-Type: multipart/alternative; boundary="${boundaryAlt}"`,
    '',
    `--${boundaryAlt}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(utf8ToBase64(plainBody)),
    '',
    `--${boundaryAlt}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(utf8ToBase64(htmlBody)),
    '',
    `--${boundaryAlt}--`,
    '',
    `--${boundaryRelated}`,
    `Content-Type: image/png; name="${safeFileName}"`,
    'Content-Transfer-Encoding: base64',
    'Content-ID: <esummit-qr-stamp>',
    `Content-Disposition: inline; filename="${safeFileName}"`,
    '',
    wrappedPng,
    '',
    `--${boundaryRelated}--`,
    '',
    `--${boundaryMixed}`,
    `Content-Type: image/png; name="${safeFileName}"`,
    'Content-Transfer-Encoding: base64',
    `Content-Disposition: attachment; filename="${safeFileName}"`,
    '',
    wrappedPng,
    '',
    `--${boundaryMixed}--`,
  ];

  const raw = base64UrlEncodeUtf8(mimeLines.join('\r\n'));

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (res.status === 401) {
    throw new WorkspaceAuthError();
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(errText || `Gmail could not send this email (HTTP ${res.status}).`);
  }
}

// --- Google Sheets API: Create Live Spreadsheet & Sync Automatically ---
function buildSheetRows(
  registrations: Registration[],
  members: TeamMember[],
  checkIns: CheckInRecord[]
) {
  const regHeader = [
    'Pass ID',
    'Name',
    'Phone',
    'Email',
    'Purpose',
    'Pass Type',
    'Organization',
    'Source',
    'Status',
    'Checked In At',
    'Checked In By',
    'Domain',
    'Email Status',
  ];
  const regData = registrations.map((r) => [
    sanitizeSpreadsheetCell(r.passId),
    sanitizeSpreadsheetCell(r.name),
    sanitizeSpreadsheetCell(r.phone),
    sanitizeSpreadsheetCell(r.email),
    sanitizeSpreadsheetCell(r.purpose),
    sanitizeSpreadsheetCell(r.passType),
    sanitizeSpreadsheetCell(r.organization),
    sanitizeSpreadsheetCell(r.source),
    r.checkedIn ? 'Checked In' : 'Remaining',
    r.checkedInAt ? new Date(r.checkedInAt).toLocaleString() : '',
    sanitizeSpreadsheetCell(r.checkedInByName),
    sanitizeSpreadsheetCell(r.checkedInByDomain),
    sanitizeSpreadsheetCell(r.emailStatus),
  ]);

  const totalCheckedIn = registrations.filter((r) => r.checkedIn).length;
  const memberHeader = ['Member Name', 'Domain', 'Status', 'Check-Ins Done', 'Share (%)', 'Last Scan'];
  const memberData = members.map((m) => {
    const liveCount = Math.max(
      m.checkInCount,
      registrations.filter((r) => r.checkedIn && r.checkedInByMemberId === m.id).length
    );
    return [
      sanitizeSpreadsheetCell(m.name),
      sanitizeSpreadsheetCell(m.domain),
      m.isActive ? 'Active' : 'Paused',
      String(liveCount),
      totalCheckedIn > 0 ? `${Math.round((liveCount / totalCheckedIn) * 100)}%` : '0%',
      m.lastCheckInAt ? new Date(m.lastCheckInAt).toLocaleString() : '',
    ];
  });

  const logHeader = [
    'Scanned At',
    'Pass ID',
    'Attendee Name',
    'Phone',
    'Email',
    'Purpose',
    'Pass Type',
    'Desk Member',
    'Domain',
    'Status',
  ];
  const logData = checkIns.map((c) => [
    c.scannedAt ? new Date(c.scannedAt).toLocaleString() : '',
    sanitizeSpreadsheetCell(c.passId),
    sanitizeSpreadsheetCell(c.attendeeName),
    sanitizeSpreadsheetCell(c.attendeePhone),
    sanitizeSpreadsheetCell(c.attendeeEmail),
    sanitizeSpreadsheetCell(c.purpose),
    sanitizeSpreadsheetCell(c.passType),
    sanitizeSpreadsheetCell(c.memberName),
    sanitizeSpreadsheetCell(c.memberDomain),
    sanitizeSpreadsheetCell(c.status),
  ]);

  return {
    registrations: [regHeader, ...regData],
    teamReport: [memberHeader, ...memberData],
    checkIns: [logHeader, ...logData],
  };
}

export async function createLiveEventSpreadsheet(params: {
  accessToken: string;
  settings: EventSettings;
  registrations: Registration[];
  members: TeamMember[];
  checkIns: CheckInRecord[];
}): Promise<{ spreadsheetId: string; spreadsheetUrl: string; title: string }> {
  const title = `${params.settings.eventName || 'e-Summit'} — Attendance & Check-Ins`;

  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title },
      sheets: [
        { properties: { title: 'Registrations' } },
        { properties: { title: 'Team Report' } },
        { properties: { title: 'Check-In Logs' } },
      ],
    }),
  });

  if (createRes.status === 401) throw new WorkspaceAuthError();
  if (!createRes.ok) {
    throw new Error(`Could not create Google Sheet (HTTP ${createRes.status}).`);
  }

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
  };

  await syncDataToGoogleSpreadsheet({
    accessToken: params.accessToken,
    spreadsheetId: created.spreadsheetId,
    registrations: params.registrations,
    members: params.members,
    checkIns: params.checkIns,
  });

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
    title,
  };
}

export async function getSpreadsheetMetadata(accessToken: string, spreadsheetId: string): Promise<{
  title: string;
  sheetTitles: string[];
}> {
  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties.title`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (metaRes.status === 401) throw new WorkspaceAuthError();
  if (!metaRes.ok) {
    throw new Error('Could not open that Google Sheet. Make sure your connected account has edit access.');
  }
  const meta = (await metaRes.json()) as {
    properties?: { title?: string };
    sheets?: { properties?: { title?: string } }[];
  };
  return {
    title: meta.properties?.title || 'Google Sheet',
    sheetTitles: (meta.sheets || [])
      .map((s) => s.properties?.title || '')
      .filter(Boolean),
  };
}

export async function syncDataToGoogleSpreadsheet(params: {
  accessToken: string;
  spreadsheetId: string;
  registrations: Registration[];
  members: TeamMember[];
  checkIns: CheckInRecord[];
}): Promise<{ title: string; rowCount: number }> {
  const { accessToken, spreadsheetId, registrations, members, checkIns } = params;
  const meta = await getSpreadsheetMetadata(accessToken, spreadsheetId);

  const desiredTabs = ['Registrations', 'Team Report', 'Check-In Logs'];
  const missingTabs = desiredTabs.filter((t) => !meta.sheetTitles.includes(t));

  if (missingTabs.length > 0) {
    const addRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requests: missingTabs.map((title) => ({ addSheet: { properties: { title } } })),
        }),
      }
    );
    if (addRes.status === 401) throw new WorkspaceAuthError();
  }

  const values = buildSheetRows(registrations, members, checkIns);

  // Clear existing ranges first so deleted rows don't linger
  const clearRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ranges: ["'Registrations'!A:Z", "'Team Report'!A:Z", "'Check-In Logs'!A:Z"],
      }),
    }
  );
  if (clearRes.status === 401) throw new WorkspaceAuthError();

  const updateRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          { range: "'Registrations'!A1", values: values.registrations },
          { range: "'Team Report'!A1", values: values.teamReport },
          { range: "'Check-In Logs'!A1", values: values.checkIns },
        ],
      }),
    }
  );
  if (updateRes.status === 401) throw new WorkspaceAuthError();
  if (!updateRes.ok) {
    throw new Error(`Failed to write rows to Google Sheet (HTTP ${updateRes.status}).`);
  }

  return { title: meta.title, rowCount: registrations.length };
}

export async function readSpreadsheetRowsWithToken(
  accessToken: string,
  spreadsheetId: string
): Promise<{ headers: string[]; rows: Record<string, string>[]; title: string }> {
  const meta = await getSpreadsheetMetadata(accessToken, spreadsheetId);
  const firstTab = meta.sheetTitles[0];
  if (!firstTab) {
    throw new Error('This Google Sheet has no tabs.');
  }

  const encodedRange = encodeURIComponent(`'${firstTab.replace(/'/g, "''")}'!A1:Z2000`);
  const valRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodedRange}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (valRes.status === 401) throw new WorkspaceAuthError();
  if (!valRes.ok) {
    throw new Error(`Could not read Google Sheet rows (HTTP ${valRes.status}).`);
  }

  const data = (await valRes.json()) as { values?: string[][] };
  const matrix = data.values || [];
  if (matrix.length < 2) {
    throw new Error('This Google Sheet has no data rows yet.');
  }

  const headers = matrix[0].map((h) => String(h || '').trim()).filter(Boolean);
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < matrix.length; i += 1) {
    const rawRow = matrix[i];
    const obj: Record<string, string> = {};
    let hasValue = false;
    headers.forEach((header, idx) => {
      const val = String(rawRow[idx] ?? '').trim();
      obj[header] = val;
      if (val) hasValue = true;
    });
    if (hasValue) rows.push(obj);
  }

  return { headers, rows, title: meta.title };
}
