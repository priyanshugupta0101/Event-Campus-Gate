import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  ImageUp,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  DOMAIN_OPTIONS,
  type CheckInRecord,
  type EmailStatus,
  type EventSettings,
  type MemberDomain,
  type Registration,
  type RegistrationInput,
  type TeamMember,
} from '../../types/esummit';
import {
  exportFullWorkbookExcel,
  exportTeamReportExcel,
} from '../../utils/sheetParser';
import { generateUniqueFourDigitPin, isValidFourDigitPin } from '../../utils/pinAuth';
import { compressLogoFile } from '../../utils/qrStamp';
import { FileImportModal } from './FileImportModal';
import { RegistrationModal } from './RegistrationModal';
import { StampQrStudioTab } from './StampQrStudioTab';
import { SheetSyncTab } from './SheetSyncTab';
import { EmailQrTab } from './EmailQrTab';

type AdminTab =
  | 'overview'
  | 'users'
  | 'qr_studio'
  | 'team'
  | 'sheets'
  | 'email'
  | 'settings';

interface SuperAdminPanelProps {
  settings: EventSettings;
  registrations: Registration[];
  members: TeamMember[];
  checkIns: CheckInRecord[];
  isCloudMode?: boolean;
  googleEmail: string | null;
  googleToken: string | null;
  isConnectingGoogle: boolean;
  googleError: string | null;
  onClearGoogleError: () => void;
  onConnectGoogle: () => Promise<void>;
  onDisconnectGoogle: () => Promise<void>;
  onAuthExpired: () => void;
  onSignOut: () => void;
  onSaveSettings: (next: EventSettings) => Promise<void>;
  onUpdateSuperAdminPin: (newPin: string) => Promise<void>;
  onAddRegistration: (input: RegistrationInput) => Promise<Registration>;
  onUpdateRegistration: (id: string, input: RegistrationInput, currentPassId: string) => Promise<void>;
  onBulkImport: (inputs: RegistrationInput[]) => Promise<{ added: number; skippedDuplicates: number }>;
  onDeleteRegistration: (id: string) => Promise<void>;
  onResetCheckIn: (id: string) => Promise<void>;
  onRegenerateQr: (reg: Registration, customQrValue?: string) => Promise<string>;
  onUpdateEmailStatus: (id: string, status: EmailStatus) => Promise<void>;
  onCreateMember: (params: { name: string; domain: MemberDomain }) => Promise<TeamMember>;
  onUpdateMember: (
    id: string,
    updates: { name: string; domain: MemberDomain; pinCode: string; isActive: boolean }
  ) => Promise<void>;
  onDeleteMember: (id: string) => Promise<void>;
}

const NAV_ITEMS: { id: AdminTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview & Report', icon: LayoutDashboard },
  { id: 'users', label: 'Registered Users', icon: FileSpreadsheet },
  { id: 'qr_studio', label: 'QR Codes', icon: QrCode },
  { id: 'team', label: 'Team Members', icon: Users },
  { id: 'sheets', label: 'Sheets & Export', icon: Download },
  { id: 'email', label: 'Email QR Passes', icon: Mail },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function SuperAdminPanel({
  settings,
  registrations,
  members,
  checkIns,
  googleEmail,
  googleToken,
  isConnectingGoogle,
  googleError,
  onClearGoogleError,
  onConnectGoogle,
  onDisconnectGoogle,
  onAuthExpired,
  onSignOut,
  onSaveSettings,
  onUpdateSuperAdminPin,
  onAddRegistration,
  onUpdateRegistration,
  onBulkImport,
  onDeleteRegistration,
  onResetCheckIn,
  onRegenerateQr,
  onUpdateEmailStatus,
  onCreateMember,
  onUpdateMember,
  onDeleteMember,
}: SuperAdminPanelProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>(() => {
    try {
      const saved = sessionStorage.getItem('esummit_admin_tab') as AdminTab | null;
      if (saved && NAV_ITEMS.some((item) => item.id === saved)) return saved;
    } catch {
      // Ignore storage error
    }
    return 'overview';
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'checked_in' | 'remaining'>('all');
  const [passFilter, setPassFilter] = useState('all');
  const [importOpen, setImportOpen] = useState(false);
  const [regModalTarget, setRegModalTarget] = useState<Registration | null | undefined>(undefined);
  const [selectedQrRegId, setSelectedQrRegId] = useState<string>('');
  const [notice, setNotice] = useState<string | null>(null);

  const [memberName, setMemberName] = useState('');
  const [memberDomain, setMemberDomain] = useState<MemberDomain>('Web Dev');
  const [creatingMember, setCreatingMember] = useState(false);
  const [memberError, setMemberError] = useState<string | null>(null);
  const [revealedPins, setRevealedPins] = useState<Set<string>>(new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [eventNameDraft, setEventNameDraft] = useState(settings.eventName);
  const [eventDateDraft, setEventDateDraft] = useState(settings.eventDate);
  const [venueDraft, setVenueDraft] = useState(settings.venue);
  const [newPinDraft, setNewPinDraft] = useState('');
  const [confirmPinDraft, setConfirmPinDraft] = useState('');
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);
  const [settingsErr, setSettingsErr] = useState<string | null>(null);

  useEffect(() => {
    setEventNameDraft(settings.eventName);
    setEventDateDraft(settings.eventDate);
    setVenueDraft(settings.venue);
  }, [settings.eventName, settings.eventDate, settings.venue]);

  const showNotice = (text: string) => {
    setNotice(text);
    setTimeout(() => {
      setNotice((curr) => (curr === text ? null : curr));
    }, 4500);
  };

  const totalRegistered = registrations.length;
  const totalCheckedIn = registrations.filter((r) => r.checkedIn).length;
  const remaining = Math.max(0, totalRegistered - totalCheckedIn);
  const activeMembersCount = members.filter((m) => m.isActive).length;

  const passTypes = useMemo(() => {
    const set = new Set<string>();
    for (const r of registrations) {
      if (r.passType) set.add(r.passType);
    }
    return Array.from(set).sort();
  }, [registrations]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return registrations.filter((r) => {
      if (statusFilter === 'checked_in' && !r.checkedIn) return false;
      if (statusFilter === 'remaining' && r.checkedIn) return false;
      if (passFilter !== 'all' && r.passType !== passFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        r.passId.toLowerCase().includes(q) ||
        r.purpose.toLowerCase().includes(q) ||
        r.organization.toLowerCase().includes(q)
      );
    });
  }, [passFilter, registrations, searchQuery, statusFilter]);

  const memberStats = useMemo(() => {
    return members
      .map((m) => {
        const liveCount = registrations.filter(
          (r) => r.checkedIn && r.checkedInByMemberId === m.id
        ).length;
        const count = Math.max(m.checkInCount, liveCount);
        return { ...m, effectiveCount: count };
      })
      .sort((a, b) => b.effectiveCount - a.effectiveCount);
  }, [members, registrations]);

  const toggleRevealPin = (id: string) => {
    setRevealedPins((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleCreateMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!memberName.trim()) return;
    setCreatingMember(true);
    setMemberError(null);
    try {
      const created = await onCreateMember({ name: memberName.trim(), domain: memberDomain });
      setMemberName('');
      setRevealedPins((prev) => new Set(prev).add(created.id));
      showNotice(`Added ${created.name} (${created.domain}) · PIN ${created.pinCode}`);
    } catch (err) {
      setMemberError(err instanceof Error ? err.message : 'Could not add team member.');
    } finally {
      setCreatingMember(false);
    }
  };

  const handleRegenerateMemberPin = async (member: TeamMember) => {
    const existingPins = new Set(members.map((m) => m.pinCode));
    const nextPin = generateUniqueFourDigitPin(existingPins);
    await onUpdateMember(member.id, {
      name: member.name,
      domain: member.domain,
      pinCode: nextPin,
      isActive: member.isActive,
    });
    setRevealedPins((prev) => new Set(prev).add(member.id));
    showNotice(`New PIN generated for ${member.name}: ${nextPin}`);
  };

  const handleToggleMemberActive = async (member: TeamMember) => {
    await onUpdateMember(member.id, {
      name: member.name,
      domain: member.domain,
      pinCode: member.pinCode,
      isActive: !member.isActive,
    });
  };

  const handleSaveEventInfo = async (e: FormEvent) => {
    e.preventDefault();
    setSettingsErr(null);
    setSettingsMsg(null);
    try {
      await onSaveSettings({
        ...settings,
        eventName: eventNameDraft.trim() || 'e-Summit 2026',
        eventDate: eventDateDraft.trim(),
        venue: venueDraft.trim(),
      });
      setSettingsMsg('Event details saved.');
    } catch (err) {
      setSettingsErr(err instanceof Error ? err.message : 'Failed to save settings.');
    }
  };

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSettingsErr(null);
    try {
      const compressed = await compressLogoFile(file);
      await onSaveSettings({ ...settings, logoDataUrl: compressed });
      setSettingsMsg('Event logo updated.');
    } catch (err) {
      setSettingsErr(err instanceof Error ? err.message : 'Logo upload failed.');
    }
  };

  const handleChangeAdminPin = async (e: FormEvent) => {
    e.preventDefault();
    setSettingsErr(null);
    setSettingsMsg(null);
    if (!isValidFourDigitPin(newPinDraft)) {
      setSettingsErr('PIN must be 4 numeric digits.');
      return;
    }
    if (newPinDraft !== confirmPinDraft) {
      setSettingsErr('PINs do not match.');
      return;
    }
    if (members.some((m) => m.pinCode === newPinDraft)) {
      setSettingsErr('Choose a PIN not assigned to any team member.');
      return;
    }
    await onUpdateSuperAdminPin(newPinDraft);
    setNewPinDraft('');
    setConfirmPinDraft('');
    setSettingsMsg('Super Admin PIN updated.');
  };

  const selectTab = (tab: AdminTab) => {
    setActiveTab(tab);
    try {
      sessionStorage.setItem('esummit_admin_tab', tab);
    } catch {
      // Ignore storage error
    }
    setMobileMenuOpen(false);
  };

  const SidebarContent = (
    <div className="flex flex-col h-full">
      <div className="h-14 px-5 border-b border-zinc-200 flex items-center gap-2.5">
        {settings.logoDataUrl ? (
          <img
            src={settings.logoDataUrl}
            alt={settings.eventName}
            referrerPolicy="no-referrer"
            className="w-7 h-7 rounded object-cover border border-zinc-200 shrink-0"
          />
        ) : (
          <div className="w-7 h-7 rounded bg-zinc-900 text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
            eS
          </div>
        )}
        <span className="font-display font-bold text-sm text-zinc-900 truncate">
          {settings.eventName}
        </span>
      </div>

      <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto" aria-label="Admin sections">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectTab(item.id)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-zinc-200 space-y-2">
        {googleEmail && googleToken ? (
          <div className="px-2.5 py-1.5 text-xs text-zinc-600 truncate" title={googleEmail}>
            <p className="text-[11px] font-medium text-emerald-700 truncate">Google Connected</p>
            <p className="text-[11px] text-zinc-500 truncate">{googleEmail}</p>
          </div>
        ) : (
          <button
            type="button"
            disabled={isConnectingGoogle}
            onClick={() => void onConnectGoogle()}
            className="w-full px-3 py-2 text-xs font-medium text-zinc-800 bg-zinc-100 rounded-md hover:bg-zinc-200 cursor-pointer text-left truncate disabled:opacity-60"
          >
            {isConnectingGoogle ? 'Connecting...' : 'Connect Google'}
          </button>
        )}
        <button
          type="button"
          onClick={onSignOut}
          className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-zinc-700 bg-white border border-zinc-200 rounded-md hover:bg-zinc-50 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-transparent flex">
      <aside className="hidden lg:block w-56 shrink-0 bg-white border-r border-zinc-200 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-zinc-950/40" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-60 max-w-[85vw] bg-white h-full border-r border-zinc-200 shadow-xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation"
              className="absolute top-3 right-3 p-1.5 text-zinc-500 hover:text-zinc-900 rounded-md"
            >
              <X className="w-4 h-4" />
            </button>
            {SidebarContent}
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white border-b border-zinc-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-2 text-zinc-600 hover:text-zinc-900 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-xs text-zinc-500 whitespace-nowrap truncate">
              Super Admin /{' '}
              <span className="font-medium text-zinc-900">
                {NAV_ITEMS.find((i) => i.id === activeTab)?.label}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-md hover:bg-zinc-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Import Users</span>
              <span className="sm:hidden">Import</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportFullWorkbookExcel({ settings, registrations, members, checkIns, format: 'xlsx' })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Download Excel</span>
              <span className="sm:hidden">Excel</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          {googleError && (
            <div className="px-4 py-3 bg-red-50 border border-red-200 rounded-md text-xs font-medium text-red-800 flex items-center justify-between gap-3">
              <span>{googleError}</span>
              <button
                type="button"
                onClick={onClearGoogleError}
                aria-label="Dismiss error"
                className="text-red-700 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {notice && (
            <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-md text-xs font-medium text-emerald-800 flex items-center justify-between gap-3">
              <span>{notice}</span>
              <button type="button" onClick={() => setNotice(null)} className="text-emerald-700 cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h1 className="text-xl font-bold tracking-tight text-zinc-900">
                  Overview &amp; Report
                </h1>
                <button
                  type="button"
                  disabled={members.length === 0}
                  onClick={() => exportTeamReportExcel(members, totalCheckedIn, settings.eventName)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-md hover:bg-zinc-50 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Team Report
                </button>
              </div>

              <div className="bg-white border border-zinc-200 rounded-lg grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-zinc-200">
                <div className="p-5">
                  <p className="text-xs font-medium text-zinc-500">Total Registered</p>
                  <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-zinc-900">
                    {totalRegistered}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs font-medium text-zinc-500">Checked In</p>
                  <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-emerald-700">
                    {totalCheckedIn}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs font-medium text-zinc-500">Remaining</p>
                  <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-zinc-900">
                    {remaining}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs font-medium text-zinc-500">Active Team</p>
                  <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-zinc-900">
                    {activeMembersCount}
                  </p>
                </div>
              </div>

              <section className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
                <div className="px-5 py-3.5 border-b border-zinc-200 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-zinc-900">Team Member Report</h2>
                  <button
                    type="button"
                    onClick={() => selectTab('team')}
                    className="text-xs font-medium text-zinc-700 hover:text-zinc-900 underline cursor-pointer"
                  >
                    Manage Team
                  </button>
                </div>

                {memberStats.length === 0 ? (
                  <div className="p-10 text-center space-y-3">
                    <p className="text-sm font-medium text-zinc-900">No desk team members yet</p>
                    <button
                      type="button"
                      onClick={() => selectTab('team')}
                      className="px-4 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 cursor-pointer"
                    >
                      Add Team Member
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-600 font-medium">
                          <th className="py-2.5 px-4">Member</th>
                          <th className="py-2.5 px-4">Domain</th>
                          <th className="py-2.5 px-4">Status</th>
                          <th className="py-2.5 px-4 text-right">Check-Ins</th>
                          <th className="py-2.5 px-4 w-44">Share</th>
                          <th className="py-2.5 px-4 text-right">Last Scan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-200">
                        {memberStats.map((m) => {
                          const share =
                            totalCheckedIn > 0
                              ? Math.round((m.effectiveCount / totalCheckedIn) * 100)
                              : 0;
                          return (
                            <tr key={m.id} className="hover:bg-zinc-50/80">
                              <td className="py-3 px-4 font-semibold text-zinc-900">{m.name}</td>
                              <td className="py-3 px-4 text-zinc-600">{m.domain}</td>
                              <td className="py-3 px-4">
                                <span className={m.isActive ? 'text-emerald-700 font-medium' : 'text-zinc-400'}>
                                  {m.isActive ? 'Active' : 'Paused'}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-zinc-900">
                                {m.effectiveCount}
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-2">
                                  <div className="flex-1 h-1.5 bg-zinc-100 rounded-full overflow-hidden">
                                    <div
                                      className="h-full bg-zinc-900 rounded-full"
                                      style={{ width: `${share}%` }}
                                    />
                                  </div>
                                  <span className="font-mono tabular-nums text-zinc-600 w-9 text-right">
                                    {share}%
                                  </span>
                                </div>
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-500 whitespace-nowrap">
                                {m.lastCheckInAt
                                  ? new Date(m.lastCheckInAt).toLocaleTimeString()
                                  : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {activeTab === 'users' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-4">
                <div>
                  <h1 className="text-xl font-bold tracking-tight text-zinc-900">
                    Registered Users
                  </h1>
                  <p className="text-xs text-zinc-500 mt-0.5 tabular-nums">
                    {totalRegistered} total · {totalCheckedIn} checked in · {remaining} remaining
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setImportOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-md hover:bg-zinc-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Import File / Link
                  </button>
                  <button
                    type="button"
                    onClick={() => setRegModalTarget(null)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add User
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search name, phone, email, pass ID..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  />
                </div>

                <div className="flex items-center gap-1 p-1 bg-zinc-200/70 rounded-md">
                  {(['all', 'checked_in', 'remaining'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setStatusFilter(s)}
                      className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap shrink-0 ${
                        statusFilter === s ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600'
                      }`}
                    >
                      {s === 'all' ? 'All' : s === 'checked_in' ? 'Checked In' : 'Remaining'}
                    </button>
                  ))}
                </div>

                {passTypes.length > 0 && (
                  <select
                    aria-label="Filter by pass type"
                    value={passFilter}
                    onChange={(e) => setPassFilter(e.target.value)}
                    className="px-3 py-2 text-xs bg-white border border-zinc-300 rounded-md text-zinc-700"
                  >
                    <option value="all">All Pass Types</option>
                    {passTypes.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <section className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
                {filteredUsers.length === 0 ? (
                  <div className="p-12 text-center space-y-3">
                    <p className="text-sm font-medium text-zinc-900">
                      {registrations.length === 0
                        ? 'No registered users yet'
                        : 'No users match your filter'}
                    </p>
                    {registrations.length === 0 && (
                      <button
                        type="button"
                        onClick={() => setImportOpen(true)}
                        className="px-4 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 cursor-pointer"
                      >
                        Import Existing Users
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-600 font-medium">
                          <th className="py-2.5 px-4">Pass ID</th>
                          <th className="py-2.5 px-4">Name</th>
                          <th className="py-2.5 px-4">Contact</th>
                          <th className="py-2.5 px-4">Purpose / Pass</th>
                          <th className="py-2.5 px-4">Status</th>
                          <th className="py-2.5 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-200">
                        {filteredUsers.map((r) => (
                          <tr key={r.id} className="hover:bg-zinc-50/80">
                            <td className="py-3 px-4 font-mono text-zinc-700 whitespace-nowrap">
                              {r.passId}
                            </td>
                            <td className="py-3 px-4">
                              <p className="font-semibold text-zinc-900">{r.name}</p>
                              {r.organization && (
                                <p className="text-zinc-500 truncate max-w-[180px]">
                                  {r.organization}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <p className="font-mono text-zinc-800">{r.phone || '—'}</p>
                              <p className="text-zinc-500 truncate max-w-[190px]">
                                {r.email || '—'}
                              </p>
                            </td>
                            <td className="py-3 px-4">
                              <p className="text-zinc-900">{r.purpose || '—'}</p>
                              <p className="text-zinc-500">{r.passType || 'Standard'}</p>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              {r.checkedIn ? (
                                <div>
                                  <span className="font-semibold text-emerald-700">Checked In</span>
                                  <p className="text-zinc-500">{r.checkedInByName || 'Desk'}</p>
                                </div>
                              ) : (
                                <span className="text-zinc-500">Remaining</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  title="Open QR Code"
                                  onClick={() => {
                                    setSelectedQrRegId(r.id);
                                    selectTab('qr_studio');
                                  }}
                                  className="p-1.5 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 rounded cursor-pointer"
                                >
                                  <QrCode className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Edit user"
                                  onClick={() => setRegModalTarget(r)}
                                  className="p-1.5 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 rounded cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                {r.checkedIn && (
                                  <button
                                    type="button"
                                    title="Undo check-in"
                                    onClick={() => void onResetCheckIn(r.id)}
                                    className="p-1.5 text-amber-700 hover:bg-amber-50 rounded cursor-pointer"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  title="Delete user"
                                  onClick={() => void onDeleteRegistration(r.id)}
                                  className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {activeTab === 'qr_studio' && (
            <StampQrStudioTab
              settings={settings}
              registrations={registrations}
              initialSelectedId={selectedQrRegId}
              onSaveSettings={onSaveSettings}
              onRegenerateQr={onRegenerateQr}
            />
          )}

          {activeTab === 'team' && (
            <div className="space-y-6">
              <div className="border-b border-zinc-200 pb-4">
                <h1 className="text-xl font-bold tracking-tight text-zinc-900">Team Members</h1>
              </div>

              <form
                onSubmit={(e) => void handleCreateMember(e)}
                className="bg-white border border-zinc-200 rounded-lg p-5 flex flex-wrap items-end gap-3"
              >
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-xs font-medium text-zinc-700 mb-1" htmlFor="new-member-name">
                    Member Name
                  </label>
                  <input
                    id="new-member-name"
                    type="text"
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    placeholder="Full name"
                    required
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  />
                </div>
                <div className="w-48">
                  <label className="block text-xs font-medium text-zinc-700 mb-1" htmlFor="new-member-domain">
                    Technical Domain
                  </label>
                  <select
                    id="new-member-domain"
                    value={memberDomain}
                    onChange={(e) => setMemberDomain(e.target.value as MemberDomain)}
                    className="w-full px-3 py-2 text-sm bg-white border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-zinc-900"
                  >
                    {DOMAIN_OPTIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={creatingMember}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {creatingMember ? 'Adding...' : 'Add & Generate PIN'}
                </button>
                {memberError && <p className="w-full text-xs text-red-700">{memberError}</p>}
              </form>

              <section className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
                {memberStats.length === 0 ? (
                  <p className="p-10 text-center text-xs text-zinc-500">
                    No team members added yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-600 font-medium">
                          <th className="py-2.5 px-4">Name</th>
                          <th className="py-2.5 px-4">Domain</th>
                          <th className="py-2.5 px-4">4-Digit PIN</th>
                          <th className="py-2.5 px-4 text-right">Check-Ins</th>
                          <th className="py-2.5 px-4">Access</th>
                          <th className="py-2.5 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-200">
                        {memberStats.map((m) => {
                          const shown = revealedPins.has(m.id);
                          return (
                            <tr key={m.id} className="hover:bg-zinc-50/80">
                              <td className="py-3 px-4 font-semibold text-zinc-900">{m.name}</td>
                              <td className="py-3 px-4 text-zinc-600">{m.domain}</td>
                              <td className="py-3 px-4">
                                <div className="inline-flex items-center gap-2 font-mono font-semibold text-zinc-900">
                                  <span className="tabular-nums tracking-widest">
                                    {shown ? m.pinCode : '••••'}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={shown ? 'Hide PIN' : 'Show PIN'}
                                    onClick={() => toggleRevealPin(m.id)}
                                    className="text-zinc-500 hover:text-zinc-900 cursor-pointer"
                                  >
                                    {shown ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                  </button>
                                  <button
                                    type="button"
                                    aria-label="Copy PIN"
                                    onClick={() => void copyText(m.id, m.pinCode)}
                                    className="text-zinc-500 hover:text-zinc-900 cursor-pointer"
                                  >
                                    {copiedId === m.id ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-zinc-900">
                                {m.effectiveCount}
                              </td>
                              <td className="py-3 px-4">
                                <button
                                  type="button"
                                  onClick={() => void handleToggleMemberActive(m)}
                                  className={`font-medium cursor-pointer hover:underline ${
                                    m.isActive ? 'text-emerald-700' : 'text-zinc-400'
                                  }`}
                                >
                                  {m.isActive ? 'Active' : 'Disabled'}
                                </button>
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    title="Generate new 4-digit PIN"
                                    onClick={() => void handleRegenerateMemberPin(m)}
                                    className="p-1.5 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 rounded cursor-pointer"
                                  >
                                    <RefreshCw className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Remove team member"
                                    onClick={() => void onDeleteMember(m.id)}
                                    className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {activeTab === 'sheets' && (
            <SheetSyncTab
              settings={settings}
              registrations={registrations}
              members={members}
              checkIns={checkIns}
              googleEmail={googleEmail}
              googleToken={googleToken}
              isConnectingGoogle={isConnectingGoogle}
              googleError={googleError}
              onConnectGoogle={onConnectGoogle}
              onDisconnectGoogle={onDisconnectGoogle}
              onAuthExpired={onAuthExpired}
              onSaveSettings={onSaveSettings}
            />
          )}

          {activeTab === 'email' && (
            <EmailQrTab
              settings={settings}
              registrations={registrations}
              googleEmail={googleEmail}
              googleToken={googleToken}
              isConnectingGoogle={isConnectingGoogle}
              googleError={googleError}
              onConnectGoogle={onConnectGoogle}
              onDisconnectGoogle={onDisconnectGoogle}
              onAuthExpired={onAuthExpired}
              onSaveSettings={onSaveSettings}
              onUpdateEmailStatus={onUpdateEmailStatus}
            />
          )}

          {activeTab === 'settings' && (
            <div className="space-y-6 max-w-2xl">
              <div className="border-b border-zinc-200 pb-4">
                <h1 className="text-xl font-bold tracking-tight text-zinc-900">Settings</h1>
              </div>

              {settingsMsg && (
                <p className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-4 py-2.5">
                  {settingsMsg}
                </p>
              )}
              {settingsErr && (
                <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-4 py-2.5">
                  {settingsErr}
                </p>
              )}

              <form
                onSubmit={(e) => void handleSaveEventInfo(e)}
                className="bg-white border border-zinc-200 rounded-lg p-6 space-y-4"
              >
                <h2 className="text-sm font-semibold text-zinc-900">Event Details</h2>

                <div className="flex items-center gap-3">
                  {settings.logoDataUrl ? (
                    <img
                      src={settings.logoDataUrl}
                      alt={settings.eventName}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded object-cover border border-zinc-200"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded bg-zinc-100 border border-zinc-200 flex items-center justify-center font-display font-bold text-zinc-500">
                      eS
                    </div>
                  )}
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-md hover:bg-zinc-50 cursor-pointer">
                    <ImageUp className="w-3.5 h-3.5" />
                    Upload Logo
                    <input type="file" accept="image/*" onChange={(e) => void handleLogoUpload(e)} className="sr-only" />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-zinc-700 mb-1">Event Name</label>
                    <input
                      type="text"
                      value={eventNameDraft}
                      onChange={(e) => setEventNameDraft(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-zinc-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">Event Date</label>
                    <input
                      type="date"
                      value={eventDateDraft}
                      onChange={(e) => setEventDateDraft(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-zinc-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">Venue</label>
                    <input
                      type="text"
                      value={venueDraft}
                      onChange={(e) => setVenueDraft(e.target.value)}
                      placeholder="Main Auditorium"
                      className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-zinc-900"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 cursor-pointer"
                >
                  Save Event Details
                </button>
              </form>

              <form
                onSubmit={(e) => void handleChangeAdminPin(e)}
                className="bg-white border border-zinc-200 rounded-lg p-6 space-y-4"
              >
                <div>
                  <h2 className="text-sm font-semibold text-zinc-900">Super Admin PIN</h2>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Shared 4-digit PIN for CTO and DTO access.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">New 4-Digit PIN</label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      pattern="[0-9]{4}"
                      value={newPinDraft}
                      onChange={(e) => setNewPinDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="••••"
                      className="w-full px-3 py-2 text-sm font-mono tracking-widest border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-zinc-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">Confirm PIN</label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      pattern="[0-9]{4}"
                      value={confirmPinDraft}
                      onChange={(e) => setConfirmPinDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="••••"
                      className="w-full px-3 py-2 text-sm font-mono tracking-widest border border-zinc-300 rounded-md focus:outline-none focus:ring-2 focus:ring-zinc-900"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-zinc-900 rounded-md hover:bg-zinc-800 cursor-pointer"
                >
                  Update Admin PIN
                </button>
              </form>
            </div>
          )}
        </main>
      </div>

      {importOpen && (
        <FileImportModal
          googleToken={googleToken}
          onClose={() => setImportOpen(false)}
          onImport={async (inputs) => {
            const res = await onBulkImport(inputs);
            showNotice(
              `Imported ${res.added} user${res.added === 1 ? '' : 's'}${
                res.skippedDuplicates > 0 ? ` · ${res.skippedDuplicates} duplicates skipped` : ''
              }.`
            );
            return res;
          }}
        />
      )}

      {regModalTarget !== undefined && (
        <RegistrationModal
          existing={regModalTarget}
          onClose={() => setRegModalTarget(undefined)}
          onSave={async (input) => {
            if (regModalTarget) {
              await onUpdateRegistration(regModalTarget.id, input, regModalTarget.passId);
              showNotice(`Updated ${input.name}.`);
            } else {
              const created = await onAddRegistration(input);
              showNotice(`Added ${created.name} · ${created.passId}`);
            }
          }}
        />
      )}
    </div>
  );
}
