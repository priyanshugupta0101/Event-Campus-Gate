import {
  type Attendee,
  type AttendeeInput,
  type CollegeEvent,
  FIELD_LIMITS,
  PASS_CODE_REGEX,
  type ScanLog,
  type ScanResultType,
  type VerificationOutcome,
} from '../types/event';
import { extractPassCodeFromQrRaw, generatePassCode } from '../services/eventService';
import { isSafeExternalUrl } from '../utils/security';

const STORAGE_KEY_EVENTS = 'campusgate_local_events_v1';
const STORAGE_KEY_ATTENDEES = 'campusgate_local_attendees_v1';
const STORAGE_KEY_LOGS = 'campusgate_local_scan_logs_v1';

const LOCAL_ORGANIZER_UID = 'local-device-organizer';
const LOCAL_ORGANIZER_EMAIL = 'local-device';

function makeLocalId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage quota full or blocked
  }
}

function normalizeOptionalUrl(raw: string | undefined): string {
  const trimmed = (raw || '').trim().slice(0, FIELD_LIMITS.urlMax);
  if (!trimmed) return '';
  return isSafeExternalUrl(trimmed) ? trimmed : '';
}

export function loadLocalEvents(): CollegeEvent[] {
  return readJson<CollegeEvent[]>(STORAGE_KEY_EVENTS, []);
}

export function saveLocalEvents(events: CollegeEvent[]): void {
  writeJson(STORAGE_KEY_EVENTS, events);
}

export function loadLocalAttendees(eventId?: string): Attendee[] {
  const all = readJson<Attendee[]>(STORAGE_KEY_ATTENDEES, []);
  const filtered = eventId ? all.filter((a) => a.eventId === eventId) : all;
  return filtered.sort((a, b) => a.fullName.localeCompare(b.fullName));
}

function loadAllLocalAttendees(): Attendee[] {
  return readJson<Attendee[]>(STORAGE_KEY_ATTENDEES, []);
}

function saveAllLocalAttendees(attendees: Attendee[]): void {
  writeJson(STORAGE_KEY_ATTENDEES, attendees);
}

export function loadLocalScanLogs(eventId?: string): ScanLog[] {
  const all = readJson<ScanLog[]>(STORAGE_KEY_LOGS, []);
  if (!eventId) return all;
  return all.filter((l) => l.eventId === eventId).slice(0, 50);
}

function loadAllLocalScanLogs(): ScanLog[] {
  return readJson<ScanLog[]>(STORAGE_KEY_LOGS, []);
}

function saveAllLocalScanLogs(logs: ScanLog[]): void {
  writeJson(STORAGE_KEY_LOGS, logs.slice(0, 500));
}

export function createLocalEvent(input: {
  title: string;
  venue: string;
  eventDate: string;
  gates: string[];
  googleFormUrl?: string;
}): CollegeEvent {
  const cleanGates = input.gates
    .map((g) => g.trim().slice(0, FIELD_LIMITS.gateMax))
    .filter(Boolean)
    .slice(0, 15);
  if (cleanGates.length === 0) {
    cleanGates.push('Main Gate A');
  }

  const nowIso = new Date().toISOString();
  const next: CollegeEvent = {
    id: makeLocalId('evt'),
    title: input.title.trim().slice(0, FIELD_LIMITS.titleMax),
    venue: input.venue.trim().slice(0, FIELD_LIMITS.venueMax),
    eventDate: input.eventDate.trim().slice(0, FIELD_LIMITS.eventDateMax),
    organizerUid: LOCAL_ORGANIZER_UID,
    organizerEmail: LOCAL_ORGANIZER_EMAIL,
    sheetId: '',
    sheetUrl: '',
    googleFormUrl: normalizeOptionalUrl(input.googleFormUrl),
    gates: cleanGates,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const existing = loadLocalEvents();
  saveLocalEvents([next, ...existing]);
  return next;
}

export function updateLocalEventMeta(
  eventId: string,
  input: {
    title: string;
    venue: string;
    eventDate: string;
    gates: string[];
    googleFormUrl: string;
  }
): CollegeEvent[] {
  const cleanGates = input.gates
    .map((g) => g.trim().slice(0, FIELD_LIMITS.gateMax))
    .filter(Boolean)
    .slice(0, 15);
  if (cleanGates.length === 0) {
    cleanGates.push('Main Gate A');
  }

  const updated = loadLocalEvents().map((ev) =>
    ev.id === eventId
      ? {
          ...ev,
          title: input.title.trim().slice(0, FIELD_LIMITS.titleMax),
          venue: input.venue.trim().slice(0, FIELD_LIMITS.venueMax),
          eventDate: input.eventDate.trim().slice(0, FIELD_LIMITS.eventDateMax),
          gates: cleanGates,
          googleFormUrl: normalizeOptionalUrl(input.googleFormUrl),
          updatedAt: new Date().toISOString(),
        }
      : ev
  );
  saveLocalEvents(updated);
  return updated;
}

export function updateLocalEventSheetLink(
  eventId: string,
  sheetId: string,
  sheetUrl: string
): CollegeEvent[] {
  const updated = loadLocalEvents().map((ev) =>
    ev.id === eventId
      ? {
          ...ev,
          sheetId: sheetId.trim().slice(0, FIELD_LIMITS.emailMax),
          sheetUrl: normalizeOptionalUrl(sheetUrl),
          updatedAt: new Date().toISOString(),
        }
      : ev
  );
  saveLocalEvents(updated);
  return updated;
}

function buildLocalAttendee(eventId: string, input: AttendeeInput): Attendee {
  let passCode = (input.passCode || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (passCode.length < FIELD_LIMITS.passCodeMin || !PASS_CODE_REGEX.test(passCode)) {
    passCode = generatePassCode(input.rollNumber);
  }
  passCode = passCode.slice(0, FIELD_LIMITS.passCodeMax);
  const nowIso = new Date().toISOString();

  return {
    id: makeLocalId('att'),
    organizerUid: LOCAL_ORGANIZER_UID,
    eventId,
    passCode,
    fullName: input.fullName.trim().slice(0, FIELD_LIMITS.fullNameMax),
    rollNumber: input.rollNumber.trim().slice(0, FIELD_LIMITS.rollNumberMax),
    email: input.email.trim().slice(0, FIELD_LIMITS.emailMax),
    phone: input.phone.trim().slice(0, FIELD_LIMITS.phoneMax),
    department: (input.department.trim() || 'General').slice(0, FIELD_LIMITS.departmentMax),
    year: (input.year.trim() || 'N/A').slice(0, FIELD_LIMITS.yearMax),
    ticketType: input.ticketType,
    status: 'registered',
    checkedInAt: '',
    checkedInGate: '',
    checkedInBy: '',
    sheetSynced: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function addLocalAttendee(eventId: string, input: AttendeeInput): Attendee[] {
  const all = loadAllLocalAttendees();
  all.push(buildLocalAttendee(eventId, input));
  saveAllLocalAttendees(all);
  return loadLocalAttendees(eventId);
}

export function bulkImportLocalAttendees(
  eventId: string,
  inputs: AttendeeInput[]
): { imported: number; skippedDuplicates: number; attendees: Attendee[] } {
  const all = loadAllLocalAttendees();
  const forEvent = all.filter((a) => a.eventId === eventId);
  const existingPassCodes = new Set(forEvent.map((a) => a.passCode.toUpperCase()));
  const existingRolls = new Set(
    forEvent.map((a) => a.rollNumber.trim().toUpperCase()).filter(Boolean)
  );

  let imported = 0;
  let skippedDuplicates = 0;

  for (const item of inputs) {
    const rollKey = item.rollNumber.trim().toUpperCase();
    const passKey = (item.passCode || '').trim().toUpperCase();
    if ((passKey && existingPassCodes.has(passKey)) || (rollKey && existingRolls.has(rollKey))) {
      skippedDuplicates += 1;
      continue;
    }
    if (passKey) existingPassCodes.add(passKey);
    if (rollKey) existingRolls.add(rollKey);
    all.push(buildLocalAttendee(eventId, item));
    imported += 1;
  }

  saveAllLocalAttendees(all);
  return {
    imported,
    skippedDuplicates,
    attendees: loadLocalAttendees(eventId),
  };
}

function appendLocalScanLog(
  eventId: string,
  payload: {
    passCode: string;
    attendeeId: string;
    attendeeName: string;
    rollNumber: string;
    result: ScanResultType;
    gateName: string;
  }
): ScanLog[] {
  const all = loadAllLocalScanLogs();
  const entry: ScanLog = {
    id: makeLocalId('log'),
    organizerUid: LOCAL_ORGANIZER_UID,
    eventId,
    passCode: payload.passCode.slice(0, 128) || 'UNKNOWN',
    attendeeId: payload.attendeeId.slice(0, 128),
    attendeeName: payload.attendeeName.slice(0, FIELD_LIMITS.fullNameMax),
    rollNumber: payload.rollNumber.slice(0, FIELD_LIMITS.rollNumberMax),
    result: payload.result,
    gateName: payload.gateName.slice(0, FIELD_LIMITS.gateMax) || 'Main Gate',
    scannerEmail: LOCAL_ORGANIZER_EMAIL,
    scannedAt: {
      toDate: () => new Date(),
    },
  };
  // Store ISO string safely so JSON serialization keeps the timestamp.
  const serializableEntry = {
    ...entry,
    scannedAt: new Date().toISOString(),
  };
  const next = [serializableEntry, ...all];
  saveAllLocalScanLogs(next);
  return loadLocalScanLogs(eventId);
}

export function processLocalGateVerification(params: {
  eventId: string;
  rawInput: string;
  gateName: string;
}): {
  outcome: VerificationOutcome;
  attendees: Attendee[];
  scanLogs: ScanLog[];
} {
  const { eventId, rawInput, gateName } = params;
  const code = extractPassCodeFromQrRaw(rawInput);
  const nowIso = new Date().toISOString();
  const all = loadAllLocalAttendees();
  const idx = all.findIndex(
    (a) =>
      a.eventId === eventId &&
      (a.passCode.toUpperCase() === code.toUpperCase() ||
        a.rollNumber.toUpperCase() === code.toUpperCase())
  );

  if (idx === -1) {
    const scanLogs = appendLocalScanLog(eventId, {
      passCode: code || 'EMPTY',
      attendeeId: '',
      attendeeName: 'Unrecognized Pass',
      rollNumber: '',
      result: 'invalid',
      gateName,
    });
    return {
      outcome: {
        result: 'invalid',
        passCode: code,
        message: 'No registered attendee matches this QR code or roll number.',
        gateName,
        timestamp: nowIso,
      },
      attendees: loadLocalAttendees(eventId),
      scanLogs,
    };
  }

  const matched = all[idx];
  if (matched.status === 'checked_in') {
    const scanLogs = appendLocalScanLog(eventId, {
      passCode: matched.passCode,
      attendeeId: matched.id,
      attendeeName: matched.fullName,
      rollNumber: matched.rollNumber,
      result: 'already_checked_in',
      gateName,
    });
    return {
      outcome: {
        result: 'already_checked_in',
        passCode: matched.passCode,
        message: `Already checked in at ${matched.checkedInGate || 'gate'} (${
          matched.checkedInAt ? new Date(matched.checkedInAt).toLocaleTimeString() : 'earlier'
        }).`,
        attendee: matched,
        gateName,
        timestamp: nowIso,
      },
      attendees: loadLocalAttendees(eventId),
      scanLogs,
    };
  }

  const updatedAttendee: Attendee = {
    ...matched,
    status: 'checked_in',
    checkedInAt: nowIso,
    checkedInGate: gateName.slice(0, FIELD_LIMITS.gateMax),
    checkedInBy: LOCAL_ORGANIZER_EMAIL,
    sheetSynced: false,
    updatedAt: nowIso,
  };
  all[idx] = updatedAttendee;
  saveAllLocalAttendees(all);

  const scanLogs = appendLocalScanLog(eventId, {
    passCode: matched.passCode,
    attendeeId: matched.id,
    attendeeName: matched.fullName,
    rollNumber: matched.rollNumber,
    result: 'checked_in',
    gateName,
  });

  return {
    outcome: {
      result: 'checked_in',
      passCode: matched.passCode,
      message: `Verified and checked in at ${gateName} (saved in this browser).`,
      attendee: updatedAttendee,
      gateName,
      timestamp: nowIso,
    },
    attendees: loadLocalAttendees(eventId),
    scanLogs,
  };
}

export function resetLocalAttendeeCheckIn(eventId: string, attendeeId: string): Attendee[] {
  const all = loadAllLocalAttendees().map((a) =>
    a.id === attendeeId && a.eventId === eventId
      ? {
          ...a,
          status: 'registered' as const,
          checkedInAt: '',
          checkedInGate: '',
          checkedInBy: '',
          sheetSynced: false,
          updatedAt: new Date().toISOString(),
        }
      : a
  );
  saveAllLocalAttendees(all);
  return loadLocalAttendees(eventId);
}

export function deleteLocalAttendee(eventId: string, attendeeId: string): Attendee[] {
  const all = loadAllLocalAttendees().filter(
    (a) => !(a.id === attendeeId && a.eventId === eventId)
  );
  saveAllLocalAttendees(all);
  return loadLocalAttendees(eventId);
}
