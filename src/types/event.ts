export type TicketType = 'Participant' | 'Volunteer' | 'Speaker' | 'VIP';
export type AttendeeStatus = 'registered' | 'checked_in';
export type ScanResultType = 'checked_in' | 'already_checked_in' | 'invalid';

export const PASS_CODE_REGEX = /^[a-zA-Z0-9_-]+$/;

export const FIELD_LIMITS = {
  titleMax: 120,
  venueMax: 120,
  eventDateMax: 40,
  passCodeMin: 4,
  passCodeMax: 64,
  fullNameMax: 120,
  rollNumberMax: 40,
  emailMax: 160,
  phoneMax: 30,
  departmentMax: 80,
  yearMax: 30,
  gateMax: 60,
  urlMax: 400,
} as const;

export interface CollegeEvent {
  id: string;
  title: string;
  venue: string;
  eventDate: string;
  organizerUid: string;
  organizerEmail: string;
  sheetId: string;
  sheetUrl: string;
  googleFormUrl: string;
  gates: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Attendee {
  id: string;
  organizerUid: string;
  eventId: string;
  passCode: string;
  fullName: string;
  rollNumber: string;
  email: string;
  phone: string;
  department: string;
  year: string;
  ticketType: TicketType;
  status: AttendeeStatus;
  checkedInAt: string;
  checkedInGate: string;
  checkedInBy: string;
  sheetSynced: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendeeInput {
  passCode?: string;
  fullName: string;
  rollNumber: string;
  email: string;
  phone: string;
  department: string;
  year: string;
  ticketType: TicketType;
}

export interface ScanLog {
  id: string;
  organizerUid: string;
  eventId: string;
  passCode: string;
  attendeeId: string;
  attendeeName: string;
  rollNumber: string;
  result: ScanResultType;
  gateName: string;
  scannerEmail: string;
  scannedAt?: { toDate?: () => Date } | unknown;
}

export interface VerificationOutcome {
  result: ScanResultType;
  passCode: string;
  message: string;
  attendee?: Attendee;
  gateName: string;
  timestamp: string;
  sheetSynced?: boolean;
  sheetError?: string;
}
