import { type Attendee, type AttendeeInput, type CollegeEvent } from '../types/event';
import { sanitizeSpreadsheetCell } from '../utils/security';
import { rowsToAttendeeInputs } from './excelService';

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }
  return trimmed.replace(/[^a-zA-Z0-9-_]/g, '');
}

function escapeSheetTab(name: string): string {
  return name.replace(/'/g, "''");
}

const ROSTER_HEADERS = [
  'Pass Code',
  'Full Name',
  'Roll Number',
  'Email',
  'Phone',
  'Department',
  'Year',
  'Ticket Type',
  'Status',
  'Checked-In At',
  'Gate',
  'Verified By',
];

const SCAN_LOG_HEADERS = [
  'Timestamp',
  'Pass Code',
  'Full Name',
  'Roll Number',
  'Department',
  'Email',
  'Phone',
  'Ticket Type',
  'Gate',
  'Verified By',
  'Status',
];

function attendeeToSheetRow(a: Attendee): string[] {
  return [
    sanitizeSpreadsheetCell(a.passCode),
    sanitizeSpreadsheetCell(a.fullName),
    sanitizeSpreadsheetCell(a.rollNumber),
    sanitizeSpreadsheetCell(a.email),
    sanitizeSpreadsheetCell(a.phone),
    sanitizeSpreadsheetCell(a.department),
    sanitizeSpreadsheetCell(a.year),
    sanitizeSpreadsheetCell(a.ticketType),
    a.status === 'checked_in' ? 'Checked In' : 'Registered',
    a.checkedInAt ? new Date(a.checkedInAt).toLocaleString() : '',
    sanitizeSpreadsheetCell(a.checkedInGate || ''),
    sanitizeSpreadsheetCell(a.checkedInBy || ''),
  ];
}

async function parseGoogleError(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { error?: { message?: string } };
    return data.error?.message || `Google Sheets API error (${res.status})`;
  } catch {
    return `Google Sheets API error (${res.status})`;
  }
}

export interface SpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheetTitles: string[];
}

export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMeta> {
  const safeId = encodeURIComponent(spreadsheetId.trim());
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(await parseGoogleError(res));
  }
  const json = (await res.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
    sheets?: { properties?: { title?: string } }[];
  };

  return {
    spreadsheetId: json.spreadsheetId,
    title: json.properties?.title || 'Google Spreadsheet',
    spreadsheetUrl: json.spreadsheetUrl,
    sheetTitles: (json.sheets || [])
      .map((s) => s.properties?.title)
      .filter((t): t is string => Boolean(t)),
  };
}

export async function createAttendanceSpreadsheet(
  accessToken: string,
  event: CollegeEvent,
  attendees: Attendee[]
): Promise<SpreadsheetMeta> {
  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title: `${event.title} — Attendance`,
      },
      sheets: [
        { properties: { title: 'Attendance Roster' } },
        { properties: { title: 'Gate Scan Log' } },
      ],
    }),
  });

  if (!createRes.ok) {
    throw new Error(await parseGoogleError(createRes));
  }

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
  };

  const safeId = encodeURIComponent(created.spreadsheetId);
  const rosterValues = [ROSTER_HEADERS, ...attendees.map(attendeeToSheetRow)];
  const checkedInLogs = attendees
    .filter((a) => a.status === 'checked_in')
    .map((a) => [
      a.checkedInAt ? new Date(a.checkedInAt).toLocaleString() : '',
      sanitizeSpreadsheetCell(a.passCode),
      sanitizeSpreadsheetCell(a.fullName),
      sanitizeSpreadsheetCell(a.rollNumber),
      sanitizeSpreadsheetCell(a.department),
      sanitizeSpreadsheetCell(a.email),
      sanitizeSpreadsheetCell(a.phone),
      sanitizeSpreadsheetCell(a.ticketType),
      sanitizeSpreadsheetCell(a.checkedInGate),
      sanitizeSpreadsheetCell(a.checkedInBy),
      'Checked In',
    ]);

  const batchRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          {
            range: `'Attendance Roster'!A1`,
            values: rosterValues,
          },
          {
            range: `'Gate Scan Log'!A1`,
            values: [SCAN_LOG_HEADERS, ...checkedInLogs],
          },
        ],
      }),
    }
  );

  if (!batchRes.ok) {
    throw new Error(await parseGoogleError(batchRes));
  }

  return {
    spreadsheetId: created.spreadsheetId,
    title: created.properties?.title || `${event.title} — Attendance`,
    spreadsheetUrl: created.spreadsheetUrl,
    sheetTitles: ['Attendance Roster', 'Gate Scan Log'],
  };
}

export async function appendCheckInToSheet(
  accessToken: string,
  spreadsheetId: string,
  attendee: Attendee,
  checkedInAtIso: string,
  gateName: string,
  scannerEmail: string
): Promise<void> {
  const meta = await getSpreadsheetMetadata(accessToken, spreadsheetId);
  const targetTab =
    meta.sheetTitles.find((t) => t.toLowerCase() === 'gate scan log') ||
    meta.sheetTitles[0] ||
    'Sheet1';

  const safeId = encodeURIComponent(meta.spreadsheetId);
  const escapedTab = escapeSheetTab(targetTab);
  const encodedRange = encodeURIComponent(`'${escapedTab}'!A:K`);

  const checkRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${encodeURIComponent(`'${escapedTab}'!A1:A1`)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  let needsHeader = false;
  if (checkRes.ok) {
    const checkData = (await checkRes.json()) as { values?: string[][] };
    if (!checkData.values || checkData.values.length === 0) {
      needsHeader = true;
    }
  }

  const row = [
    new Date(checkedInAtIso).toLocaleString(),
    sanitizeSpreadsheetCell(attendee.passCode),
    sanitizeSpreadsheetCell(attendee.fullName),
    sanitizeSpreadsheetCell(attendee.rollNumber),
    sanitizeSpreadsheetCell(attendee.department),
    sanitizeSpreadsheetCell(attendee.email),
    sanitizeSpreadsheetCell(attendee.phone),
    sanitizeSpreadsheetCell(attendee.ticketType),
    sanitizeSpreadsheetCell(gateName),
    sanitizeSpreadsheetCell(scannerEmail),
    'Checked In',
  ];

  const rowsToAppend = needsHeader ? [SCAN_LOG_HEADERS, row] : [row];

  const appendRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${encodedRange}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        values: rowsToAppend,
      }),
    }
  );

  if (!appendRes.ok) {
    throw new Error(await parseGoogleError(appendRes));
  }
}

export async function syncFullRosterToSheet(
  accessToken: string,
  spreadsheetId: string,
  attendees: Attendee[]
): Promise<{ sheetTitle: string; rowCount: number }> {
  const meta = await getSpreadsheetMetadata(accessToken, spreadsheetId);
  const targetTab =
    meta.sheetTitles.find((t) => t.toLowerCase() === 'attendance roster') ||
    meta.sheetTitles[0];

  if (!targetTab) {
    throw new Error('No tabs found in the target Google Spreadsheet.');
  }

  const safeId = encodeURIComponent(meta.spreadsheetId);
  const escapedTab = escapeSheetTab(targetTab);
  const clearRange = encodeURIComponent(`'${escapedTab}'!A:L`);

  const clearRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${clearRange}:clear`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!clearRes.ok) {
    throw new Error(await parseGoogleError(clearRes));
  }

  const values = [ROSTER_HEADERS, ...attendees.map(attendeeToSheetRow)];
  const updateRange = encodeURIComponent(`'${escapedTab}'!A1`);
  const updateRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${updateRange}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values }),
    }
  );

  if (!updateRes.ok) {
    throw new Error(await parseGoogleError(updateRes));
  }

  return { sheetTitle: targetTab, rowCount: attendees.length };
}

export async function importAttendeesFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string
): Promise<{ sheetTitle: string; attendees: AttendeeInput[] }> {
  const meta = await getSpreadsheetMetadata(accessToken, spreadsheetId);
  const firstTab = meta.sheetTitles[0];
  if (!firstTab) {
    throw new Error('The linked Google Spreadsheet has no sheets.');
  }

  const safeId = encodeURIComponent(meta.spreadsheetId);
  const escapedTab = escapeSheetTab(firstTab);
  const range = encodeURIComponent(`'${escapedTab}'!A1:Z2000`);
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${range}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!res.ok) {
    throw new Error(await parseGoogleError(res));
  }

  const data = (await res.json()) as { values?: string[][] };
  const rawRows = data.values || [];
  if (rawRows.length < 2) {
    return { sheetTitle: firstTab, attendees: [] };
  }

  const headers = rawRows[0].map((h) => h.trim());
  const objects = rawRows.slice(1).map((row) => {
    const obj: Record<string, string> = {};
    headers.forEach((header, idx) => {
      if (header) {
        obj[header] = row[idx] ?? '';
      }
    });
    return obj;
  });

  return {
    sheetTitle: firstTab,
    attendees: rowsToAttendeeInputs(objects),
  };
}
