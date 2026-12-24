import * as XLSX from 'xlsx';
import {
  type CheckInRecord,
  type EventSettings,
  type Registration,
  type RegistrationInput,
  type TeamMember,
} from '../types/esummit';
import { sanitizeSpreadsheetCell } from './security';

export interface ParsedSheetPreview {
  headers: string[];
  rows: Record<string, string>[];
  fileName: string;
}

export interface ColumnMapping {
  name: string;
  phone: string;
  email: string;
  purpose: string;
  passType: string;
  organization: string;
  passId: string;
  existingQr: string;
}

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function findMatchingHeader(headers: string[], candidates: string[]): string {
  const normalized = headers.map((h) => ({ raw: h, norm: normalizeHeader(h) }));
  for (const cand of candidates) {
    const target = normalizeHeader(cand);
    const exact = normalized.find((h) => h.norm === target);
    if (exact) return exact.raw;
  }
  for (const cand of candidates) {
    const target = normalizeHeader(cand);
    const partial = normalized.find((h) => h.norm.includes(target));
    if (partial) return partial.raw;
  }
  return '';
}

export function detectColumnMapping(headers: string[]): ColumnMapping {
  return {
    name: findMatchingHeader(headers, ['fullname', 'name', 'participantname', 'studentname', 'username', 'attendee']),
    phone: findMatchingHeader(headers, ['phone', 'phonenumber', 'mobile', 'mobilenumber', 'whatsapp', 'contact', 'number']),
    email: findMatchingHeader(headers, ['email', 'emailaddress', 'mail', 'collegeemail']),
    purpose: findMatchingHeader(headers, ['purpose', 'track', 'event', 'reason', 'session', 'workshop', 'interest']),
    passType: findMatchingHeader(headers, ['passtype', 'pass', 'tickettype', 'ticket', 'category', 'tier', 'plan']),
    organization: findMatchingHeader(headers, ['organization', 'college', 'institution', 'company', 'startup', 'department', 'school']),
    passId: findMatchingHeader(headers, ['passid', 'passcode', 'ticketid', 'regno', 'registrationid', 'id']),
    existingQr: findMatchingHeader(headers, ['qrcode', 'qrdata', 'qrvalue', 'oldqr', 'qrtext', 'qrstring', 'qr', 'barcode', 'token', 'qrlink', 'qrurl']),
  };
}

function rowsToStringObjects(rawRows: Record<string, unknown>[]): ParsedSheetPreview {
  const headerSet = new Set<string>();
  const rows: Record<string, string>[] = [];

  for (const raw of rawRows) {
    const rowObj: Record<string, string> = {};
    let hasValue = false;
    for (const [key, val] of Object.entries(raw)) {
      const cleanKey = key.trim();
      if (!cleanKey || cleanKey.startsWith('__EMPTY')) continue;
      headerSet.add(cleanKey);
      const str = val === null || val === undefined ? '' : String(val).trim();
      rowObj[cleanKey] = str;
      if (str) hasValue = true;
    }
    if (hasValue) rows.push(rowObj);
  }

  return { headers: Array.from(headerSet), rows, fileName: 'imported-sheet' };
}

export async function parseAnyUploadedFile(file: File): Promise<ParsedSheetPreview> {
  const lower = file.name.toLowerCase();

  // JSON support
  if (lower.endsWith('.json')) {
    const text = await file.text();
    const parsed = JSON.parse(text) as unknown;
    const arr = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { data?: unknown[] }).data)
        ? (parsed as { data: unknown[] }).data
        : [parsed];
    const objRows = arr.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
    const preview = rowsToStringObjects(objRows);
    return { ...preview, fileName: file.name };
  }

  // Excel / CSV / TSV / TXT via SheetJS
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) {
    throw new Error('This file does not contain any readable sheet or table.');
  }
  const sheet = wb.Sheets[firstSheet];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  if (rawRows.length === 0) {
    throw new Error('No rows found in the uploaded file.');
  }
  const preview = rowsToStringObjects(rawRows);
  return { ...preview, fileName: file.name };
}

export function parseCsvOrJsonText(text: string, sourceLabel = 'google-sheet'): ParsedSheetPreview {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('The linked sheet appears to be empty.');
  }
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as unknown;
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    const objRows = arr.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
    return { ...rowsToStringObjects(objRows), fileName: sourceLabel };
  }

  const wb = XLSX.read(trimmed, { type: 'string' });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) throw new Error('Could not read rows from the linked sheet.');
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet], { defval: '' });
  if (rawRows.length === 0) throw new Error('The linked sheet has no data rows.');
  return { ...rowsToStringObjects(rawRows), fileName: sourceLabel };
}

export function mapRowsToRegistrationInputs(
  rows: Record<string, string>[],
  mapping: ColumnMapping
): RegistrationInput[] {
  const results: RegistrationInput[] = [];
  for (const row of rows) {
    const name = mapping.name ? (row[mapping.name] || '').trim() : '';
    const email = mapping.email ? (row[mapping.email] || '').trim() : '';
    const phone = mapping.phone ? (row[mapping.phone] || '').trim() : '';
    const derivedName = name || (email ? email.split('@')[0] : '');
    if (!derivedName) continue;

    const rawOldQr = mapping.existingQr ? (row[mapping.existingQr] || '').trim() : '';
    const rawPassId = mapping.passId ? (row[mapping.passId] || '').trim() : '';

    results.push({
      name: derivedName,
      phone,
      email,
      purpose: (mapping.purpose ? row[mapping.purpose] : '') || 'Event Entry',
      passType: (mapping.passType ? row[mapping.passType] : '') || 'Standard',
      organization: mapping.organization ? row[mapping.organization] : '',
      passId: rawPassId || (rawOldQr && /^[a-zA-Z0-9_-]{3,48}$/.test(rawOldQr) ? rawOldQr : ''),
      qrPayload: rawOldQr || undefined,
      source: 'import',
    });
  }
  return results;
}

export function exportFullWorkbookExcel(params: {
  settings: EventSettings;
  registrations: Registration[];
  members: TeamMember[];
  checkIns: CheckInRecord[];
  format?: 'xlsx' | 'csv';
}): void {
  const { settings, registrations, members, checkIns, format = 'xlsx' } = params;
  const safeFile =
    (settings.excelFileName || settings.eventName || 'esummit-attendance')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .slice(0, 50) || 'esummit-attendance';

  const regRows = registrations.map((r) => ({
    'Pass ID': sanitizeSpreadsheetCell(r.passId),
    Name: sanitizeSpreadsheetCell(r.name),
    Phone: sanitizeSpreadsheetCell(r.phone),
    Email: sanitizeSpreadsheetCell(r.email),
    Purpose: sanitizeSpreadsheetCell(r.purpose),
    'Pass Type': sanitizeSpreadsheetCell(r.passType),
    Organization: sanitizeSpreadsheetCell(r.organization),
    Source: sanitizeSpreadsheetCell(r.source),
    Status: r.checkedIn ? 'Checked In' : 'Remaining',
    'Checked In At': r.checkedInAt ? new Date(r.checkedInAt).toLocaleString() : '',
    'Checked In By': sanitizeSpreadsheetCell(r.checkedInByName),
    Domain: sanitizeSpreadsheetCell(r.checkedInByDomain),
    'Email Status': sanitizeSpreadsheetCell(r.emailStatus),
    'Sheet Synced': r.sheetSynced ? 'Yes' : 'No',
  }));

  const regSheet = XLSX.utils.json_to_sheet(regRows);

  if (format === 'csv') {
    const csv = XLSX.utils.sheet_to_csv(regSheet);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeFile}-registrations.csv`;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }

  regSheet['!cols'] = [
    { wch: 16 }, { wch: 24 }, { wch: 16 }, { wch: 28 }, { wch: 20 },
    { wch: 14 }, { wch: 22 }, { wch: 10 }, { wch: 12 }, { wch: 22 },
    { wch: 20 }, { wch: 14 }, { wch: 12 }, { wch: 12 },
  ];

  const memberRows = members.map((m) => ({
    Name: sanitizeSpreadsheetCell(m.name),
    Domain: sanitizeSpreadsheetCell(m.domain),
    PIN: sanitizeSpreadsheetCell(m.pinCode),
    Active: m.isActive ? 'Yes' : 'No',
    'Check-Ins Done': m.checkInCount,
    'Last Scan': m.lastCheckInAt ? new Date(m.lastCheckInAt).toLocaleString() : '',
  }));
  const memberSheet = XLSX.utils.json_to_sheet(memberRows);
  memberSheet['!cols'] = [{ wch: 24 }, { wch: 16 }, { wch: 10 }, { wch: 10 }, { wch: 16 }, { wch: 22 }];

  const logRows = checkIns.map((c) => ({
    'Scanned At': c.scannedAt ? new Date(c.scannedAt).toLocaleString() : '',
    'Pass ID': sanitizeSpreadsheetCell(c.passId),
    Name: sanitizeSpreadsheetCell(c.attendeeName),
    Phone: sanitizeSpreadsheetCell(c.attendeePhone),
    Email: sanitizeSpreadsheetCell(c.attendeeEmail),
    Purpose: sanitizeSpreadsheetCell(c.purpose),
    'Pass Type': sanitizeSpreadsheetCell(c.passType),
    'Desk Member': sanitizeSpreadsheetCell(c.memberName),
    Domain: sanitizeSpreadsheetCell(c.memberDomain),
    Result: sanitizeSpreadsheetCell(c.status),
  }));
  const logSheet = XLSX.utils.json_to_sheet(logRows);
  logSheet['!cols'] = [
    { wch: 22 }, { wch: 16 }, { wch: 22 }, { wch: 16 }, { wch: 26 },
    { wch: 18 }, { wch: 14 }, { wch: 20 }, { wch: 14 }, { wch: 18 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, regSheet, 'Registrations');
  XLSX.utils.book_append_sheet(wb, memberSheet, 'Team Report');
  XLSX.utils.book_append_sheet(wb, logSheet, 'Check-In Logs');
  XLSX.writeFile(wb, `${safeFile}.xlsx`);
}

export function exportTeamReportExcel(members: TeamMember[], totalCheckIns: number, eventName: string): void {
  const rows = members.map((m) => ({
    Name: sanitizeSpreadsheetCell(m.name),
    Domain: sanitizeSpreadsheetCell(m.domain),
    'Login PIN': sanitizeSpreadsheetCell(m.pinCode),
    Status: m.isActive ? 'Active' : 'Inactive',
    'Check-Ins Done': m.checkInCount,
    'Share (%)': totalCheckIns > 0 ? Math.round((m.checkInCount / totalCheckIns) * 100) : 0,
    'Last Check-In': m.lastCheckInAt ? new Date(m.lastCheckInAt).toLocaleString() : '',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 24 }, { wch: 16 }, { wch: 12 }, { wch: 12 }, { wch: 16 }, { wch: 12 }, { wch: 22 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Team Report');
  const slug = eventName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'esummit';
  XLSX.writeFile(wb, `${slug}-team-report.xlsx`);
}

export function exportMailMergeCsv(registrations: Registration[], eventName: string): void {
  const rows = registrations.map((r) => ({
    Name: sanitizeSpreadsheetCell(r.name),
    Email: sanitizeSpreadsheetCell(r.email),
    Phone: sanitizeSpreadsheetCell(r.phone),
    'Pass ID': sanitizeSpreadsheetCell(r.passId),
    'Pass Type': sanitizeSpreadsheetCell(r.passType),
    Purpose: sanitizeSpreadsheetCell(r.purpose),
    Organization: sanitizeSpreadsheetCell(r.organization),
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${eventName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'esummit'}-mail-merge.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
