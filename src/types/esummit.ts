export const DOMAIN_OPTIONS = [
  'Web Dev',
  'Creative',
  'SMM',
  'Technical',
  'Operations',
  'Logistics',
] as const;

export type MemberDomain = (typeof DOMAIN_OPTIONS)[number];

export const STAMP_STICKERS = [
  { id: 'rocket', label: 'Rocket' },
  { id: 'bolt', label: 'Spark Bolt' },
  { id: 'crown', label: 'VIP Crown' },
  { id: 'coffee', label: 'Founder Coffee' },
  { id: 'bulb', label: 'Idea Bulb' },
  { id: 'star', label: 'Summit Star' },
  { id: 'cat', label: 'Pitch Cat' },
  { id: 'megaphone', label: 'Hype Mic' },
] as const;

export type StampStickerId = (typeof STAMP_STICKERS)[number]['id'];

export const STAMP_THEMES = [
  {
    id: 'cobalt',
    label: 'Cobalt Ink',
    primary: '#1D4ED8',
    accent: '#0F172A',
    paper: '#FFFFFF',
    tint: '#EFF6FF',
    border: '#1D4ED8',
  },
  {
    id: 'emerald',
    label: 'Emerald Press',
    primary: '#047857',
    accent: '#064E3B',
    paper: '#FFFFFF',
    tint: '#ECFDF5',
    border: '#047857',
  },
  {
    id: 'amber',
    label: 'Amber Stamp',
    primary: '#B45309',
    accent: '#451A03',
    paper: '#FFFBEB',
    tint: '#FEF3C7',
    border: '#B45309',
  },
  {
    id: 'slate',
    label: 'Midnight Slate',
    primary: '#0F172A',
    accent: '#334155',
    paper: '#FFFFFF',
    tint: '#F1F5F9',
    border: '#0F172A',
  },
] as const;

export type StampThemeId = (typeof STAMP_THEMES)[number]['id'];

export type RegistrationSource = 'manual' | 'import' | 'qr_scan';
export type EmailStatus = 'pending' | 'sent' | 'failed';
export type CheckInStatus = 'checked_in' | 'already_checked_in' | 'new_from_qr' | 'invalid';

export interface Registration {
  id: string;
  passId: string;
  name: string;
  phone: string;
  email: string;
  purpose: string;
  passType: string;
  organization: string;
  source: RegistrationSource;
  qrPayload: string;
  qrGeneratedAt: string;
  emailSentAt: string;
  emailStatus: EmailStatus;
  checkedIn: boolean;
  checkedInAt: string;
  checkedInByMemberId: string;
  checkedInByName: string;
  checkedInByDomain: string;
  sheetSynced: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RegistrationInput {
  passId?: string;
  name: string;
  phone: string;
  email: string;
  purpose: string;
  passType: string;
  organization?: string;
  qrPayload?: string;
  source?: RegistrationSource;
}

export interface TeamMember {
  id: string;
  name: string;
  domain: MemberDomain;
  pinCode: string;
  isActive: boolean;
  checkInCount: number;
  lastCheckInAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface CheckInRecord {
  id: string;
  registrationId: string;
  passId: string;
  attendeeName: string;
  attendeeEmail: string;
  attendeePhone: string;
  purpose: string;
  passType: string;
  memberId: string;
  memberName: string;
  memberDomain: string;
  status: CheckInStatus;
  sheetSynced: boolean;
  scannedAt: string;
}

export interface EventSettings {
  eventName: string;
  eventDate: string;
  venue: string;
  sheetLink: string;
  driveLink: string;
  webhookUrl: string;
  excelFileName: string;
  logoDataUrl: string;
  stampTagline: string;
  stampSticker: StampStickerId;
  stampTheme: StampThemeId;
  emailSubject: string;
  emailMessage: string;
  updatedAt: string;
}

export interface SecuritySettings {
  superAdminPinHash: string;
  superAdminSalt: string;
  updatedAt: string;
}

export type AuthSession =
  | { role: 'super_admin'; label: string }
  | { role: 'member'; member: TeamMember };

export interface ScanPopupOutcome {
  status: CheckInStatus;
  title: string;
  message: string;
  attendeeName: string;
  passId: string;
  passType: string;
  purpose: string;
  phone: string;
  email: string;
  organization: string;
  checkedInBy: string;
  checkedInAt: string;
  sheetSynced: boolean;
  sheetError?: string;
}

export const ESUMMIT_LIMITS = {
  passIdMax: 64,
  nameMax: 120,
  phoneMax: 40,
  emailMax: 160,
  purposeMax: 120,
  passTypeMax: 60,
  organizationMax: 120,
  memberNameMax: 100,
  qrPayloadMax: 1000,
  logoDataUrlMax: 240000,
} as const;

export const DEFAULT_EVENT_SETTINGS: EventSettings = {
  eventName: 'E-Summit 2027',
  eventDate: '',
  venue: '',
  sheetLink: '',
  driveLink: '',
  webhookUrl: '',
  excelFileName: 'esummit-attendance',
  logoDataUrl: '',
  stampTagline: "Official Gate Stamp · Let's Build!",
  stampSticker: 'rocket',
  stampTheme: 'cobalt',
  emailSubject: 'Your {eventName} QR Pass',
  emailMessage:
    'Hi {name},\n\nWelcome to {eventName}! Show the QR code below at the registration desk for instant check-in.\n\nSee you there!',
  updatedAt: '',
};
