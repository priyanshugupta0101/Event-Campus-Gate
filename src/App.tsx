import { useEffect, useRef, useState } from 'react';
import {
  clearWorkspaceToken,
  connectGoogleWorkspace,
  disconnectGoogleWorkspace,
  isFirebaseConfigured,
  subscribeWorkspaceAuth,
} from './config/firebase';
import {
  DEFAULT_EVENT_SETTINGS,
  type AuthSession,
  type CheckInRecord,
  type EventSettings,
  type Registration,
  type TeamMember,
} from './types/esummit';
import {
  addRegistration,
  bulkImportRegistrations,
  createTeamMember,
  deleteRegistration,
  deleteTeamMember,
  ensureSecuritySettings,
  migrateLocalDataToCloud,
  processDeskQrScan,
  regenerateRegistrationQr,
  resetRegistrationCheckIn,
  saveEventSettings,
  subscribeCheckIns,
  subscribeEventSettings,
  subscribeMembers,
  subscribeRegistrations,
  updateEmailStatus,
  updateRegistrationDetails,
  updateSuperAdminPin,
  updateTeamMember,
  verifySuperAdminPin,
} from './services/esummitDb';
import { PinLoginScreen, type LoginRoleTab } from './components/auth/PinLoginScreen';
import { SuperAdminPanel } from './components/admin/SuperAdminPanel';
import { TeamMemberPanel } from './components/desk/TeamMemberPanel';

const AUTH_SESSION_STORAGE_KEY = 'esummit_auth_session_v1';
const SETTINGS_CACHE_STORAGE_KEY = 'esummit_event_settings_cache_v1';

function loadCachedSettings(): EventSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_CACHE_STORAGE_KEY);
    if (!raw) return DEFAULT_EVENT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<EventSettings> | null;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_EVENT_SETTINGS;
    return {
      ...DEFAULT_EVENT_SETTINGS,
      ...parsed,
      eventName:
        typeof parsed.eventName === 'string' && parsed.eventName.trim()
          ? parsed.eventName
          : DEFAULT_EVENT_SETTINGS.eventName,
      logoDataUrl: typeof parsed.logoDataUrl === 'string' ? parsed.logoDataUrl : '',
    };
  } catch {
    return DEFAULT_EVENT_SETTINGS;
  }
}

function saveCachedSettings(next: EventSettings): void {
  try {
    localStorage.setItem(SETTINGS_CACHE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage quota or unavailable
  }
}

function loadSavedSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(AUTH_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.role === 'super_admin' && typeof parsed.label === 'string') {
      return { role: 'super_admin', label: parsed.label };
    }
    if (parsed.role === 'member' && parsed.member && typeof parsed.member.id === 'string') {
      return { role: 'member', member: parsed.member };
    }
    return null;
  } catch {
    return null;
  }
}

function savePersistedSession(next: AuthSession | null): void {
  try {
    if (next) {
      localStorage.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(next));
    } else {
      localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    }
  } catch {
    // Storage unavailable
  }
}

export default function App() {
  const [session, setSessionState] = useState<AuthSession | null>(() => loadSavedSession());
  const [settings, setSettings] = useState<EventSettings>(() => loadCachedSettings());
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [checkIns, setCheckIns] = useState<CheckInRecord[]>([]);
  const [dataError, setDataError] = useState<string | null>(null);

  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [registrationsLoaded, setRegistrationsLoaded] = useState(false);
  const [membersLoaded, setMembersLoaded] = useState(false);
  const migrationStartedRef = useRef(false);

  // Connected Google Workspace state (strictly in memory — never persisted in localStorage)
  const [googleEmail, setGoogleEmail] = useState<string | null>(null);
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

  const setSession = (next: AuthSession | null) => {
    savePersistedSession(next);
    setSessionState(next);
  };

  useEffect(() => {
    void ensureSecuritySettings().catch((err) => {
      console.error('Security bootstrap error:', err);
    });

    const unsubs: (() => void)[] = [];
    try {
      unsubs.push(
        subscribeEventSettings((next) => {
          saveCachedSettings(next);
          setSettings(next);
          setSettingsLoaded(true);
        })
      );
      unsubs.push(
        subscribeRegistrations((next) => {
          setRegistrations(next);
          setRegistrationsLoaded(true);
        })
      );
      unsubs.push(
        subscribeMembers((next) => {
          setMembers(next);
          setMembersLoaded(true);
        })
      );
      unsubs.push(subscribeCheckIns(setCheckIns));
      unsubs.push(
        subscribeWorkspaceAuth((user, token) => {
          setGoogleEmail(user?.email || null);
          setGoogleToken(token);
        })
      );
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to connect to database.');
    }

    return () => {
      for (const fn of unsubs) fn();
    };
  }, []);

  // Automatically recover any pre-Firebase browser records once cloud data loads
  useEffect(() => {
    if (
      !isFirebaseConfigured ||
      migrationStartedRef.current ||
      !settingsLoaded ||
      !registrationsLoaded ||
      !membersLoaded
    ) {
      return;
    }
    migrationStartedRef.current = true;
    void migrateLocalDataToCloud({
      cloudRegistrations: registrations,
      cloudMembers: members,
      cloudSettings: settings,
    });
  }, [members, membersLoaded, registrations, registrationsLoaded, settings, settingsLoaded]);

  // Keep persisted team member session valid once cloud members load
  useEffect(() => {
    if (!membersLoaded || session?.role !== 'member') return;
    const live = members.find((m) => m.id === session.member.id);
    if (!live || !live.isActive) {
      setSession(null);
    }
  }, [members, membersLoaded, session]);

  const handleConnectGoogle = async () => {
    setIsConnectingGoogle(true);
    setGoogleError(null);
    try {
      const res = await connectGoogleWorkspace();
      setGoogleEmail(res.user.email || null);
      setGoogleToken(res.accessToken);
      setGoogleError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google connection failed. Please try again.';
      console.error('Google connection error:', err);
      setGoogleError(msg);
    } finally {
      setIsConnectingGoogle(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    await disconnectGoogleWorkspace();
    setGoogleEmail(null);
    setGoogleToken(null);
    setGoogleError(null);
  };

  const handleAuthExpired = () => {
    clearWorkspaceToken();
    setGoogleToken(null);
  };

  const handlePinLogin = async (role: LoginRoleTab, pin: string): Promise<string | null> => {
    if (role === 'super_admin') {
      const ok = await verifySuperAdminPin(pin);
      if (!ok) {
        return 'Incorrect Super Admin PIN.';
      }
      setSession({ role: 'super_admin', label: 'CTO / DTO' });
      return null;
    }

    const found = members.find((m) => m.pinCode === pin);
    if (!found) {
      return 'No team member matches this 4-digit PIN.';
    }
    if (!found.isActive) {
      return 'This team member account is currently paused.';
    }
    setSession({ role: 'member', member: found });
    return null;
  };

  const activeMember =
    session?.role === 'member'
      ? members.find((m) => m.id === session.member.id) || session.member
      : null;

  if (dataError) {
    return (
      <>
        <div className="min-h-screen bg-transparent flex items-center justify-center p-6">
          <div className="max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-3 text-center">
            <h1 className="text-lg font-bold text-slate-900">Database Connection Error</h1>
            <p className="text-xs text-slate-600 leading-relaxed">{dataError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
            >
              Reload App
            </button>
          </div>
        </div>
      </>
    );
  }

  if (!session) {
    return (
      <PinLoginScreen
        settings={settings}
        isCloudMode={isFirebaseConfigured}
        onSubmitPin={handlePinLogin}
      />
    );
  }

  if (session.role === 'member' && activeMember) {
    return (
      <TeamMemberPanel
        member={activeMember}
        settings={settings}
        registrations={registrations}
        checkIns={checkIns}
        onScanQr={(rawQr) =>
          processDeskQrScan({
            rawQr,
            member: activeMember,
            registrations,
            settings,
          })
        }
        onSignOut={() => setSession(null)}
      />
    );
  }

  return (
    <SuperAdminPanel
      settings={settings}
      registrations={registrations}
      members={members}
      checkIns={checkIns}
      isCloudMode={isFirebaseConfigured}
      googleEmail={googleEmail}
      googleToken={googleToken}
      isConnectingGoogle={isConnectingGoogle}
      googleError={googleError}
      onClearGoogleError={() => setGoogleError(null)}
      onConnectGoogle={handleConnectGoogle}
      onDisconnectGoogle={handleDisconnectGoogle}
      onAuthExpired={handleAuthExpired}
      onSignOut={() => setSession(null)}
      onSaveSettings={saveEventSettings}
      onUpdateSuperAdminPin={updateSuperAdminPin}
      onAddRegistration={addRegistration}
      onUpdateRegistration={updateRegistrationDetails}
      onBulkImport={(inputs) => bulkImportRegistrations(inputs, registrations)}
      onDeleteRegistration={deleteRegistration}
      onResetCheckIn={resetRegistrationCheckIn}
      onRegenerateQr={regenerateRegistrationQr}
      onUpdateEmailStatus={updateEmailStatus}
      onCreateMember={(params) =>
        createTeamMember({
          name: params.name,
          domain: params.domain,
          existingMembers: members,
        })
      }
      onUpdateMember={updateTeamMember}
      onDeleteMember={deleteTeamMember}
    />
  );
}
