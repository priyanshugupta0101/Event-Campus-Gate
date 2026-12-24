import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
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
import { db, handleFirestoreError, OperationType } from './firebase';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function generatePassCode(rollNumber?: string): string {
  const cleanRoll = (rollNumber || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 10);
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  if (cleanRoll.length >= 2) {
    return `CG-${cleanRoll}-${rand}`.slice(0, FIELD_LIMITS.passCodeMax);
  }
  return `CG-${Date.now().toString(36).toUpperCase().slice(-4)}-${rand}`;
}

export function subscribeEvents(
  organizerUid: string,
  onData: (events: CollegeEvent[]) => void
): () => void {
  const path = 'events';
  const q = query(
    collection(db, path),
    where('organizerUid', '==', organizerUid),
    orderBy('createdAt', 'desc'),
    limit(25)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: CollegeEvent[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CollegeEvent, 'id'>),
      }));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeAttendees(
  eventId: string,
  organizerUid: string,
  onData: (attendees: Attendee[]) => void
): () => void {
  const path = `events/${eventId}/attendees`;
  const q = query(
    collection(db, path),
    where('organizerUid', '==', organizerUid),
    limit(500)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: Attendee[] = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Attendee, 'id'>),
        }))
        .sort((a, b) => a.fullName.localeCompare(b.fullName));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeScanLogs(
  eventId: string,
  organizerUid: string,
  onData: (logs: ScanLog[]) => void
): () => void {
  const path = `events/${eventId}/scanLogs`;
  const q = query(
    collection(db, path),
    where('organizerUid', '==', organizerUid),
    orderBy('scannedAt', 'desc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: ScanLog[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ScanLog, 'id'>),
      }));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createEvent(
  organizerUid: string,
  organizerEmail: string,
  input: {
    title: string;
    venue: string;
    eventDate: string;
    gates: string[];
    googleFormUrl?: string;
  }
): Promise<string> {
  const eventId = makeSafeId('evt');
  const path = `events/${eventId}`;
  const cleanGates = input.gates
    .map((g) => g.trim().slice(0, FIELD_LIMITS.gateMax))
    .filter(Boolean)
    .slice(0, 15);
  if (cleanGates.length === 0) {
    cleanGates.push('Main Gate A');
  }

  try {
    await setDoc(doc(db, 'events', eventId), {
      title: input.title.trim().slice(0, FIELD_LIMITS.titleMax),
      venue: input.venue.trim().slice(0, FIELD_LIMITS.venueMax),
      eventDate: input.eventDate.trim().slice(0, FIELD_LIMITS.eventDateMax),
      organizerUid,
      organizerEmail: organizerEmail.slice(0, FIELD_LIMITS.emailMax),
      sheetId: '',
      sheetUrl: '',
      googleFormUrl: (input.googleFormUrl || '').trim().slice(0, FIELD_LIMITS.urlMax),
      gates: cleanGates,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return eventId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateEventMeta(
  eventId: string,
  input: {
    title: string;
    venue: string;
    eventDate: string;
    gates: string[];
    googleFormUrl: string;
  }
): Promise<void> {
  const path = `events/${eventId}`;
  const cleanGates = input.gates
    .map((g) => g.trim().slice(0, FIELD_LIMITS.gateMax))
    .filter(Boolean)
    .slice(0, 15);
  if (cleanGates.length === 0) {
    cleanGates.push('Main Gate A');
  }

  try {
    await updateDoc(doc(db, 'events', eventId), {
      title: input.title.trim().slice(0, FIELD_LIMITS.titleMax),
      venue: input.venue.trim().slice(0, FIELD_LIMITS.venueMax),
      eventDate: input.eventDate.trim().slice(0, FIELD_LIMITS.eventDateMax),
      gates: cleanGates,
      googleFormUrl: input.googleFormUrl.trim().slice(0, FIELD_LIMITS.urlMax),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateEventSheetLink(
  eventId: string,
  sheetId: string,
  sheetUrl: string
): Promise<void> {
  const path = `events/${eventId}`;
  try {
    await updateDoc(doc(db, 'events', eventId), {
      sheetId: sheetId.trim().slice(0, FIELD_LIMITS.emailMax),
      sheetUrl: sheetUrl.trim().slice(0, FIELD_LIMITS.urlMax),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function buildAttendeePayload(
  organizerUid: string,
  eventId: string,
  input: AttendeeInput
) {
  let passCode = (input.passCode || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (passCode.length < FIELD_LIMITS.passCodeMin || !PASS_CODE_REGEX.test(passCode)) {
    passCode = generatePassCode(input.rollNumber);
  }
  passCode = passCode.slice(0, FIELD_LIMITS.passCodeMax);

  return {
    organizerUid,
    eventId,
    passCode,
    fullName: input.fullName.trim().slice(0, FIELD_LIMITS.fullNameMax),
    rollNumber: input.rollNumber.trim().slice(0, FIELD_LIMITS.rollNumberMax),
    email: input.email.trim().slice(0, FIELD_LIMITS.emailMax),
    phone: input.phone.trim().slice(0, FIELD_LIMITS.phoneMax),
    department: (input.department.trim() || 'General').slice(0, FIELD_LIMITS.departmentMax),
    year: (input.year.trim() || 'N/A').slice(0, FIELD_LIMITS.yearMax),
    ticketType: input.ticketType,
    status: 'registered' as const,
    checkedInAt: '',
    checkedInGate: '',
    checkedInBy: '',
    sheetSynced: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export async function addAttendee(
  organizerUid: string,
  eventId: string,
  input: AttendeeInput
): Promise<string> {
  const attendeeId = makeSafeId('att');
  const path = `events/${eventId}/attendees/${attendeeId}`;
  try {
    await setDoc(
      doc(db, 'events', eventId, 'attendees', attendeeId),
      buildAttendeePayload(organizerUid, eventId, input)
    );
    return attendeeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function bulkImportAttendees(
  organizerUid: string,
  eventId: string,
  inputs: AttendeeInput[],
  existingAttendees: Attendee[]
): Promise<{ imported: number; skippedDuplicates: number }> {
  const existingPassCodes = new Set(existingAttendees.map((a) => a.passCode.toUpperCase()));
  const existingRolls = new Set(
    existingAttendees.map((a) => a.rollNumber.trim().toUpperCase()).filter(Boolean)
  );

  const uniqueNew: AttendeeInput[] = [];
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
    uniqueNew.push(item);
  }

  const chunkSize = 400;
  for (let i = 0; i < uniqueNew.length; i += chunkSize) {
    const chunk = uniqueNew.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const item of chunk) {
      const attId = makeSafeId('att');
      const ref = doc(db, 'events', eventId, 'attendees', attId);
      batch.set(ref, buildAttendeePayload(organizerUid, eventId, item));
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `events/${eventId}/attendees`);
    }
  }

  return { imported: uniqueNew.length, skippedDuplicates };
}

export async function writeScanLog(
  organizerUid: string,
  eventId: string,
  payload: {
    passCode: string;
    attendeeId: string;
    attendeeName: string;
    rollNumber: string;
    result: ScanResultType;
    gateName: string;
    scannerEmail: string;
  }
): Promise<void> {
  const logId = makeSafeId('log');
  const path = `events/${eventId}/scanLogs/${logId}`;
  try {
    await setDoc(doc(db, 'events', eventId, 'scanLogs', logId), {
      organizerUid,
      eventId,
      passCode: payload.passCode.slice(0, 128) || 'UNKNOWN',
      attendeeId: payload.attendeeId.slice(0, 128),
      attendeeName: payload.attendeeName.slice(0, FIELD_LIMITS.fullNameMax),
      rollNumber: payload.rollNumber.slice(0, FIELD_LIMITS.rollNumberMax),
      result: payload.result,
      gateName: payload.gateName.slice(0, FIELD_LIMITS.gateMax) || 'Main Gate',
      scannerEmail: payload.scannerEmail.slice(0, FIELD_LIMITS.emailMax),
      scannedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function extractPassCodeFromQrRaw(rawQr: string): string {
  const trimmed = rawQr.trim();
  // Support structured JSON QR payloads or CampusGate URI payloads if scanned from external QR generators
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { passCode?: string; code?: string; id?: string };
      if (parsed.passCode) return parsed.passCode.trim();
      if (parsed.code) return parsed.code.trim();
      if (parsed.id) return parsed.id.trim();
    } catch {
      // Fallback to raw string
    }
  }
  if (trimmed.includes('pass=')) {
    const match = trimmed.match(/pass=([a-zA-Z0-9_-]+)/);
    if (match?.[1]) return match[1];
  }
  return trimmed;
}

export async function processGateVerification(params: {
  organizerUid: string;
  eventId: string;
  rawInput: string;
  attendees: Attendee[];
  gateName: string;
  scannerEmail: string;
}): Promise<VerificationOutcome> {
  const { organizerUid, eventId, rawInput, attendees, gateName, scannerEmail } = params;
  const code = extractPassCodeFromQrRaw(rawInput);
  const nowIso = new Date().toISOString();

  // Match by passCode (exact case-insensitive) or rollNumber (case-insensitive)
  const matched = attendees.find(
    (a) =>
      a.passCode.toUpperCase() === code.toUpperCase() ||
      a.rollNumber.toUpperCase() === code.toUpperCase()
  );

  if (!matched) {
    await writeScanLog(organizerUid, eventId, {
      passCode: code || 'EMPTY',
      attendeeId: '',
      attendeeName: 'Unrecognized Pass',
      rollNumber: '',
      result: 'invalid',
      gateName,
      scannerEmail,
    });
    return {
      result: 'invalid',
      passCode: code,
      message: 'No registered attendee matches this QR code or roll number.',
      gateName,
      timestamp: nowIso,
    };
  }

  if (matched.status === 'checked_in') {
    await writeScanLog(organizerUid, eventId, {
      passCode: matched.passCode,
      attendeeId: matched.id,
      attendeeName: matched.fullName,
      rollNumber: matched.rollNumber,
      result: 'already_checked_in',
      gateName,
      scannerEmail,
    });
    return {
      result: 'already_checked_in',
      passCode: matched.passCode,
      message: `Already checked in at ${matched.checkedInGate || 'gate'} (${
        matched.checkedInAt ? new Date(matched.checkedInAt).toLocaleTimeString() : 'earlier'
      }).`,
      attendee: matched,
      gateName,
      timestamp: nowIso,
    };
  }

  const path = `events/${eventId}/attendees/${matched.id}`;
  try {
    await updateDoc(doc(db, 'events', eventId, 'attendees', matched.id), {
      status: 'checked_in',
      checkedInAt: nowIso,
      checkedInGate: gateName.slice(0, FIELD_LIMITS.gateMax),
      checkedInBy: scannerEmail.slice(0, FIELD_LIMITS.emailMax),
      sheetSynced: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  await writeScanLog(organizerUid, eventId, {
    passCode: matched.passCode,
    attendeeId: matched.id,
    attendeeName: matched.fullName,
    rollNumber: matched.rollNumber,
    result: 'checked_in',
    gateName,
    scannerEmail,
  });

  const updatedAttendee: Attendee = {
    ...matched,
    status: 'checked_in',
    checkedInAt: nowIso,
    checkedInGate: gateName,
    checkedInBy: scannerEmail,
    sheetSynced: false,
  };

  return {
    result: 'checked_in',
    passCode: matched.passCode,
    message: `Verified and checked in at ${gateName}.`,
    attendee: updatedAttendee,
    gateName,
    timestamp: nowIso,
  };
}

export async function markAttendeeSheetSynced(
  eventId: string,
  attendeeId: string,
  synced = true
): Promise<void> {
  const path = `events/${eventId}/attendees/${attendeeId}`;
  try {
    await updateDoc(doc(db, 'events', eventId, 'attendees', attendeeId), {
      sheetSynced: synced,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resetAttendeeCheckIn(eventId: string, attendeeId: string): Promise<void> {
  const path = `events/${eventId}/attendees/${attendeeId}`;
  try {
    await updateDoc(doc(db, 'events', eventId, 'attendees', attendeeId), {
      status: 'registered',
      checkedInAt: '',
      checkedInGate: '',
      checkedInBy: '',
      sheetSynced: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAttendeeRecord(eventId: string, attendeeId: string): Promise<void> {
  const path = `events/${eventId}/attendees/${attendeeId}`;
  try {
    await deleteDoc(doc(db, 'events', eventId, 'attendees', attendeeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteEventAndChildren(eventId: string, organizerUid: string): Promise<void> {
  const attPath = `events/${eventId}/attendees`;
  const logPath = `events/${eventId}/scanLogs`;
  try {
    const attSnap = await getDocs(
      query(collection(db, attPath), where('organizerUid', '==', organizerUid), limit(500))
    );
    const logSnap = await getDocs(
      query(collection(db, logPath), where('organizerUid', '==', organizerUid), limit(500))
    );
    const allRefs = [...attSnap.docs.map((d) => d.ref), ...logSnap.docs.map((d) => d.ref)];
    for (let i = 0; i < allRefs.length; i += 400) {
      const batch = writeBatch(db);
      for (const ref of allRefs.slice(i, i + 400)) {
        batch.delete(ref);
      }
      await batch.commit();
    }
    await deleteDoc(doc(db, 'events', eventId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `events/${eventId}`);
  }
}

export const SAMPLE_COLLEGE_ATTENDEES: AttendeeInput[] = [
  {
    passCode: 'CG-22CS101-A8K2',
    fullName: 'Aarav Sharma',
    rollNumber: '22CS101',
    email: 'aarav.sharma@campus.edu',
    phone: '+91 98765 43210',
    department: 'Computer Science',
    year: '3rd Year',
    ticketType: 'Participant',
  },
  {
    passCode: 'CG-22EC204-M4P9',
    fullName: 'Diya Patel',
    rollNumber: '22EC204',
    email: 'diya.patel@campus.edu',
    phone: '+91 98234 56789',
    department: 'Electronics & Comm',
    year: '3rd Year',
    ticketType: 'Participant',
  },
  {
    passCode: 'CG-21ME088-R7T1',
    fullName: 'Rohan Kulkarni',
    rollNumber: '21ME088',
    email: 'rohan.k@campus.edu',
    phone: '+91 97654 11223',
    department: 'Mechanical Engg',
    year: '4th Year',
    ticketType: 'Volunteer',
  },
  {
    passCode: 'CG-23IT045-K2N6',
    fullName: 'Sneha Nair',
    rollNumber: '23IT045',
    email: 'sneha.nair@campus.edu',
    phone: '+91 99112 33445',
    department: 'Information Tech',
    year: '2nd Year',
    ticketType: 'Participant',
  },
  {
    passCode: 'CG-22CS149-W5Q8',
    fullName: 'Kabir Verma',
    rollNumber: '22CS149',
    email: 'kabir.verma@campus.edu',
    phone: '+91 98110 77889',
    department: 'Computer Science',
    year: '3rd Year',
    ticketType: 'Speaker',
  },
  {
    passCode: 'CG-24AI019-Z9B3',
    fullName: 'Meera Iyer',
    rollNumber: '24AI019',
    email: 'meera.iyer@campus.edu',
    phone: '+91 98450 99001',
    department: 'AI & Data Science',
    year: '1st Year',
    ticketType: 'Participant',
  },
  {
    passCode: 'CG-21CE031-V3L7',
    fullName: 'Vikram Singh',
    rollNumber: '21CE031',
    email: 'vikram.singh@campus.edu',
    phone: '+91 97123 45601',
    department: 'Civil Engg',
    year: '4th Year',
    ticketType: 'VIP',
  },
  {
    passCode: 'CG-23CS078-H6J4',
    fullName: 'Ananya Deshmukh',
    rollNumber: '23CS078',
    email: 'ananya.d@campus.edu',
    phone: '+91 98901 23456',
    department: 'Computer Science',
    year: '2nd Year',
    ticketType: 'Participant',
  },
];
