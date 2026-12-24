import * as XLSX from 'xlsx';
import {
  type Attendee,
  type AttendeeInput,
  type CollegeEvent,
  FIELD_LIMITS,
  PASS_CODE_REGEX,
  type TicketType,
} from '../types/event';
import { sanitizeSpreadsheetCell } from '../utils/security';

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
      (k) =>
        k.trim().toLowerCase().replace(/[\s_-]+/g, '') ===
        candidate.toLowerCase().replace(/[\s_-]+/g, '')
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
    'Pass Code': sanitizeSpreadsheetCell(a.passCode),
    'Full Name': sanitizeSpreadsheetCell(a.fullName),
    'Roll Number': sanitizeSpreadsheetCell(a.rollNumber),
    Email: sanitizeSpreadsheetCell(a.email),
    Phone: sanitizeSpreadsheetCell(a.phone),
    Department: sanitizeSpreadsheetCell(a.department),
    Year: sanitizeSpreadsheetCell(a.year),
    'Ticket Type': sanitizeSpreadsheetCell(a.ticketType),
    Status: a.status === 'checked_in' ? 'Checked In' : 'Registered',
    'Checked-In At': a.checkedInAt ? new Date(a.checkedInAt).toLocaleString() : '',
    Gate: sanitizeSpreadsheetCell(a.checkedInGate || ''),
    'Verified By': sanitizeSpreadsheetCell(a.checkedInBy || ''),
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

  const deptCounts = new Map<string, { total: number; checkedIn: number }>();
  for (const att of attendees) {
    const dept = att.department || 'General';
    const current = deptCounts.get(dept) ?? { total: 0, checkedIn: 0 };
    current.total += 1;
    if (att.status === 'checked_in') current.checkedIn += 1;
    deptCounts.set(dept, current);
  }

  const summaryRows = [
    { Metric: 'Event Title', Value: sanitizeSpreadsheetCell(event.title) },
    { Metric: 'Venue', Value: sanitizeSpreadsheetCell(event.venue) },
    { Metric: 'Event Date', Value: sanitizeSpreadsheetCell(event.eventDate) },
    { Metric: 'Total Registered', Value: attendees.length },
    { Metric: 'Total Checked In', Value: attendees.filter((a) => a.status === 'checked_in').length },
    { Metric: 'Pending Arrival', Value: attendees.filter((a) => a.status === 'registered').length },
    { Metric: '', Value: '' },
    { Metric: 'Department Breakdown', Value: 'Checked In / Total' },
    ...Array.from(deptCounts.entries()).map(([dept, stats]) => ({
      Metric: sanitizeSpreadsheetCell(dept),
      Value: `${stats.checkedIn} / ${stats.total}`,
    })),
  ];
  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet['!cols'] = [{ wch: 28 }, { wch: 36 }];
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');

  const suffix = mode === 'checked_in' ? 'checked-in' : 'full-attendance';
  XLSX.writeFile(wb, `${safeEventSlug}-${suffix}.xlsx`);
}
