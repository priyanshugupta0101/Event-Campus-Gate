import * as XLSX from 'xlsx';
import {
  type Attendee,
  type AttendeeInput,
  type CollegeEvent,
  FIELD_LIMITS,
  PASS_CODE_REGEX,
  type TicketType,
} from '../types/event';

function sanitizePassCode(raw: string, fallbackIdx: number): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (cleaned.length >= FIELD_LIMITS.passCodeMin && PASS_CODE_REGEX.test(cleaned)) {
    return cleaned.slice(0, FIELD_LIMITS.passCodeMax);
  }
  const randomPart = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `PASS-${String(fallbackIdx + 1).padStart(3, '0')}-${randomPart}`;
}

function normalizeTicketType(raw: string): TicketType {
  const val = raw.trim().toLowerCase();
  if (val.includes('volunteer')) return 'Volunteer';
  if (val.includes('speaker')) return 'Speaker';
  if (val.includes('vip')) return 'VIP';
  return 'Participant';
}

function pickField(row: Record<string, unknown>, candidates: string[]): string {
  const keys = Object.keys(row);
  for (const candidate of candidates) {
    const match = keys.find(
      (k) => k.trim().toLowerCase().replace(/[\s_-]+/g, '') === candidate.toLowerCase().replace(/[\s_-]+/g, '')
    );
    if (match && row[match] !== undefined && row[match] !== null) {
      return String(row[match]).trim();
    }
  }
  return '';
}

export function rowsToAttendeeInputs(rows: Record<string, unknown>[]): AttendeeInput[] {
  const parsed: AttendeeInput[] = [];

  rows.forEach((row, idx) => {
    const fullName = pickField(row, [
      'Full Name',
      'Name',
      'Student Name',
      'Participant Name',
      'Attendee Name',
    ]).slice(0, FIELD_LIMITS.fullNameMax);

    const rollNumber = pickField(row, [
      'Roll Number',
      'Roll No',
      'Roll',
      'Student ID',
      'Registration ID',
      'Reg No',
      'USN',
      'PRN',
    ]).slice(0, FIELD_LIMITS.rollNumberMax);

    if (!fullName && !rollNumber) return;

    const email = pickField(row, ['Email', 'Email Address', 'College Email', 'E-mail']).slice(
      0,
      FIELD_LIMITS.emailMax
    );
    const phone = pickField(row, ['Phone', 'Phone Number', 'Mobile', 'Contact', 'WhatsApp']).slice(
      0,
      FIELD_LIMITS.phoneMax
    );
    const department = pickField(row, ['Department', 'Dept', 'Branch', 'Course', 'Stream']).slice(
      0,
      FIELD_LIMITS.departmentMax
    );
    const year = pickField(row, ['Year', 'Semester', 'Batch', 'Academic Year']).slice(
      0,
      FIELD_LIMITS.yearMax
    );
    const ticketRaw = pickField(row, ['Ticket Type', 'Pass Type', 'Category', 'Role']);
    const passRaw = pickField(row, ['Pass Code', 'Pass ID', 'QR Code', 'Ticket ID', 'Code']);

    const derivedPass = passRaw
      ? sanitizePassCode(passRaw, idx)
      : sanitizePassCode(rollNumber ? `EVT-${rollNumber}` : '', idx);

    parsed.push({
      passCode: derivedPass,
      fullName: fullName || `Student ${rollNumber}`,
      rollNumber: rollNumber || `ID-${idx + 1}`,
      email,
      phone,
      department: department || 'General',
      year: year || 'N/A',
      ticketType: normalizeTicketType(ticketRaw),
    });
  });

  return parsed;
}

export async function parseAttendeesFromFile(file: File): Promise<AttendeeInput[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('The uploaded workbook has no sheets.');
  }
  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  return rowsToAttendeeInputs(rows);
}

export function exportAttendeesToExcel(
  event: CollegeEvent,
  attendees: Attendee[],
  mode: 'all' | 'checked_in' | 'csv' = 'all'
): void {
  const filtered =
    mode === 'checked_in' ? attendees.filter((a) => a.status === 'checked_in') : attendees;

  const rosterRows = filtered.map((a) => ({
    'Pass Code': a.passCode,
    'Full Name': a.fullName,
    'Roll Number': a.rollNumber,
    Email: a.email,
    Phone: a.phone,
    Department: a.department,
    Year: a.year,
    'Ticket Type': a.ticketType,
    Status: a.status === 'checked_in' ? 'Checked In' : 'Registered',
    'Checked-In At': a.checkedInAt ? new Date(a.checkedInAt).toLocaleString() : '',
    Gate: a.checkedInGate || '',
    'Verified By': a.checkedInBy || '',
  }));

  const worksheet = XLSX.utils.json_to_sheet(rosterRows);
  const safeEventSlug = event.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'event';

  if (mode === 'csv') {
    const csv = XLSX.utils.sheet_to_csv(worksheet);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeEventSlug}-attendance.csv`;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }

  // Auto-fit column widths nicely
  worksheet['!cols'] = [
    { wch: 18 },
    { wch: 24 },
    { wch: 16 },
    { wch: 26 },
    { wch: 15 },
    { wch: 20 },
    { wch: 12 },
    { wch: 14 },
    { wch: 14 },
    { wch: 22 },
    { wch: 18 },
    { wch: 26 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, worksheet, 'Attendance Roster');

  // Add Department Summary tab
  const deptCounts = new Map<string, { total: number; checkedIn: number }>();
  for (const att of attendees) {
    const dept = att.department || 'General';
    const current = deptCounts.get(dept) ?? { total: 0, checkedIn: 0 };
    current.total += 1;
    if (att.status === 'checked_in') current.checkedIn += 1;
    deptCounts.set(dept, current);
  }

  const summaryRows = [
    { Metric: 'Event Title', Value: event.title },
    { Metric: 'Venue', Value: event.venue },
    { Metric: 'Event Date', Value: event.eventDate },
    { Metric: 'Total Registered', Value: attendees.length },
    { Metric: 'Total Checked In', Value: attendees.filter((a) => a.status === 'checked_in').length },
    { Metric: 'Pending Arrival', Value: attendees.filter((a) => a.status === 'registered').length },
    { Metric: '', Value: '' },
    { Metric: 'Department Breakdown', Value: 'Checked In / Total' },
    ...Array.from(deptCounts.entries()).map(([dept, stats]) => ({
      Metric: dept,
      Value: `${stats.checkedIn} / ${stats.total}`,
    })),
  ];
  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet['!cols'] = [{ wch: 28 }, { wch: 36 }];
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');

  const suffix = mode === 'checked_in' ? 'checked-in' : 'full-attendance';
  XLSX.writeFile(wb, `${safeEventSlug}-${suffix}.xlsx`);
}

// --- Google Sheets API v4 Helpers ---

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }
  return trimmed.replace(/[^a-zA-Z0-9-_]/g, '');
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
    a.passCode,
    a.fullName,
    a.rollNumber,
    a.email,
    a.phone,
    a.department,
    a.year,
    a.ticketType,
    a.status === 'checked_in' ? 'Checked In' : 'Registered',
    a.checkedInAt ? new Date(a.checkedInAt).toLocaleString() : '',
    a.checkedInGate || '',
    a.checkedInBy || '',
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

  // Write headers + initial roster to Attendance Roster tab and headers to Gate Scan Log
  const rosterValues = [ROSTER_HEADERS, ...attendees.map(attendeeToSheetRow)];
  const checkedInLogs = attendees
    .filter((a) => a.status === 'checked_in')
    .map((a) => [
      a.checkedInAt ? new Date(a.checkedInAt).toLocaleString() : '',
      a.passCode,
      a.fullName,
      a.rollNumber,
      a.department,
      a.email,
      a.phone,
      a.ticketType,
      a.checkedInGate,
      a.checkedInBy,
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
  const encodedRange = encodeURIComponent(`'${targetTab}'!A:K`);

  // Check if tab is empty and needs header row first
  const checkRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${encodeURIComponent(`'${targetTab}'!A1:A1`)}`,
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
    attendee.passCode,
    attendee.fullName,
    attendee.rollNumber,
    attendee.department,
    attendee.email,
    attendee.phone,
    attendee.ticketType,
    gateName,
    scannerEmail,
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
  const clearRange = encodeURIComponent(`'${targetTab}'!A:L`);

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
  const updateRange = encodeURIComponent(`'${targetTab}'!A1`);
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
  const range = encodeURIComponent(`'${firstTab}'!A1:Z2000`);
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
