import { useCallback, useEffect, useState } from 'react';
import { type User } from 'firebase/auth';
import {
  Calendar,
  FileSpreadsheet,
  LogOut,
  Menu,
  Plus,
  QrCode,
  ScanLine,
  Settings,
  Users,
  X,
} from 'lucide-react';
import {
  type Attendee,
  type AttendeeInput,
  type CollegeEvent,
  type ScanLog,
  type VerificationOutcome,
} from './types/event';
import {
  firebaseConfigError,
  getAccessToken,
  googleSignIn,
  isFirebaseConfigured,
  logout,
  missingFirebaseEnvVars,
  subscribeAuth,
} from './config/firebase';
import { SAMPLE_COLLEGE_ATTENDEES } from './constants/sampleData';
import {
  addAttendee,
  bulkImportAttendees,
  createEvent,
  deleteAttendeeRecord,
  markAttendeeSheetSynced,
  processGateVerification,
  resetAttendeeCheckIn,
  subscribeAttendees,
  subscribeEvents,
  subscribeScanLogs,
  updateEventMeta,
  updateEventSheetLink,
} from './services/eventService';
import {
  addLocalAttendee,
  bulkImportLocalAttendees,
  createLocalEvent,
  deleteLocalAttendee,
  loadLocalAttendees,
  loadLocalEvents,
  loadLocalScanLogs,
  processLocalGateVerification,
  resetLocalAttendeeCheckIn,
  updateLocalEventMeta,
  updateLocalEventSheetLink,
} from './services/localStore';
import { exportAttendeesToExcel } from './services/excelService';
import { appendCheckInToSheet } from './services/sheetsService';
import { AuthGate } from './components/auth/AuthGate';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { SetupRequiredView } from './components/common/SetupRequiredView';
import { EventModal } from './components/modals/EventModal';
import { GateScannerView } from './features/scanner/GateScannerView';
import { AttendeeRosterView } from './features/roster/AttendeeRosterView';
import { QrPassStudioView } from './features/passes/QrPassStudioView';
import { SheetsExcelSyncView } from './features/sync/SheetsExcelSyncView';

type ActiveTab = 'scanner' | 'roster' | 'passes' | 'export';

function CampusGateApp() {
  const isLocalMode = !isFirebaseConfigured;

  const [authReady, setAuthReady] = useState(isLocalMode);
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [events, setEvents] = useState<CollegeEvent[]>([]);
  const [eventsLoaded, setEventsLoaded] = useState(false);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [attendees, setAttendees] = useState<Attendee[]>([]);
  const [scanLogs, setScanLogs] = useState<ScanLog[]>([]);

  const [activeTab, setActiveTab] = useState<ActiveTab>('scanner');
  const [activeGate, setActiveGate] = useState<string>('Main Gate A');
  const [autoSyncSheets, setAutoSyncSheets] = useState<boolean>(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [lastOutcome, setLastOutcome] = useState<VerificationOutcome | null>(null);

  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CollegeEvent | null>(null);
  const [cloudGuideOpen, setCloudGuideOpen] = useState(false);

  // Firebase Auth subscription (only when Firebase is configured)
  useEffect(() => {
    if (isLocalMode) {
      setAuthReady(true);
      return;
    }
    const unsubscribe = subscribeAuth((nextUser, token) => {
      setUser(nextUser);
      setAccessToken(token);
      setAuthReady(true);
    });
    return unsubscribe;
  }, [isLocalMode]);

  const handleSignIn = async () => {
    if (isLocalMode) {
      setCloudGuideOpen(true);
      return;
    }
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const res = await googleSignIn();
      setUser(res.user);
      setAccessToken(res.accessToken);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Google sign-in was cancelled or failed. Please try again.'
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  // Load events from localStorage (zero-setup Vercel mode) or Firestore
  useEffect(() => {
    if (isLocalMode) {
      const localEvents = loadLocalEvents();
      setEvents(localEvents);
      setEventsLoaded(true);
      setSelectedEventId((prev) => {
        if (prev && localEvents.some((e) => e.id === prev)) return prev;
        return localEvents[0]?.id || '';
      });
      return;
    }
    if (!authReady || !user?.uid) {
      setEvents([]);
      setEventsLoaded(false);
      return;
    }
    const unsub = subscribeEvents(user.uid, (list) => {
      setEvents(list);
      setEventsLoaded(true);
      setSelectedEventId((prev) => {
        if (prev && list.some((e) => e.id === prev)) return prev;
        return list[0]?.id || '';
      });
    });
    return unsub;
  }, [authReady, isLocalMode, user?.uid]);

  const currentEvent = events.find((e) => e.id === selectedEventId) || null;

  useEffect(() => {
    if (currentEvent && currentEvent.gates.length > 0) {
      setActiveGate((prev) => (currentEvent.gates.includes(prev) ? prev : currentEvent.gates[0]));
    }
  }, [currentEvent]);

  // Load attendees and scan logs from localStorage or Firestore
  useEffect(() => {
    if (!selectedEventId) {
      setAttendees([]);
      setScanLogs([]);
      return;
    }
    if (isLocalMode) {
      setAttendees(loadLocalAttendees(selectedEventId));
      setScanLogs(loadLocalScanLogs(selectedEventId));
      return;
    }
    if (!authReady || !user?.uid) {
      setAttendees([]);
      setScanLogs([]);
      return;
    }
    const unsubAtt = subscribeAttendees(selectedEventId, user.uid, setAttendees);
    const unsubLogs = subscribeScanLogs(selectedEventId, user.uid, setScanLogs);
    return () => {
      unsubAtt();
      unsubLogs();
    };
  }, [authReady, isLocalMode, user?.uid, selectedEventId]);

  const handleCreateOrEditEvent = async (data: {
    title: string;
    venue: string;
    eventDate: string;
    gates: string[];
    googleFormUrl: string;
  }) => {
    if (isLocalMode) {
      if (editingEvent) {
        setEvents(updateLocalEventMeta(editingEvent.id, data));
      } else {
        const created = createLocalEvent(data);
        setEvents(loadLocalEvents());
        setSelectedEventId(created.id);
      }
      return;
    }
    if (!user) return;
    if (editingEvent) {
      await updateEventMeta(editingEvent.id, data);
    } else {
      const newId = await createEvent(user.uid, user.email || '', data);
      setSelectedEventId(newId);
    }
  };

  const handleVerifyCode = useCallback(
    async (rawCode: string): Promise<VerificationOutcome> => {
      if (!currentEvent) {
        return {
          result: 'invalid',
          passCode: rawCode,
          message: 'No active event selected.',
          gateName: activeGate,
          timestamp: new Date().toISOString(),
        };
      }

      if (isLocalMode) {
        const res = processLocalGateVerification({
          eventId: currentEvent.id,
          rawInput: rawCode,
          gateName: activeGate,
        });
        setAttendees(res.attendees);
        setScanLogs(res.scanLogs);
        setLastOutcome(res.outcome);
        return res.outcome;
      }

      if (!user) {
        return {
          result: 'invalid',
          passCode: rawCode,
          message: 'Sign in required to verify passes.',
          gateName: activeGate,
          timestamp: new Date().toISOString(),
        };
      }

      const outcome = await processGateVerification({
        organizerUid: user.uid,
        eventId: currentEvent.id,
        rawInput: rawCode,
        attendees,
        gateName: activeGate,
        scannerEmail: user.email || 'Gate Operator',
      });

      if (
        outcome.result === 'checked_in' &&
        outcome.attendee &&
        currentEvent.sheetId &&
        autoSyncSheets
      ) {
        const token = getAccessToken() || accessToken;
        if (token) {
          try {
            await appendCheckInToSheet(
              token,
              currentEvent.sheetId,
              outcome.attendee,
              outcome.timestamp,
              activeGate,
              user.email || 'Gate Operator'
            );
            await markAttendeeSheetSynced(currentEvent.id, outcome.attendee.id, true);
            outcome.sheetSynced = true;
          } catch (err) {
            outcome.sheetSynced = false;
            outcome.sheetError =
              err instanceof Error ? err.message : 'Google Sheet sync skipped (reconnect token)';
          }
        } else {
          outcome.sheetError = 'Connect Google Sheets in Sync tab for live appending';
        }
      }

      setLastOutcome(outcome);
      return outcome;
    },
    [accessToken, activeGate, attendees, autoSyncSheets, currentEvent, isLocalMode, user]
  );

  const handleSeedSampleRoster = async () => {
    if (!currentEvent) return;
    if (isLocalMode) {
      const res = bulkImportLocalAttendees(currentEvent.id, SAMPLE_COLLEGE_ATTENDEES);
      setAttendees(res.attendees);
      return;
    }
    if (!user) return;
    await bulkImportAttendees(user.uid, currentEvent.id, SAMPLE_COLLEGE_ATTENDEES, attendees);
  };

  const handleSeedDefaultEvent = async () => {
    if (isLocalMode) {
      const created = createLocalEvent({
        title: 'Annual Tech Symposium 2026',
        venue: 'Central Auditorium',
        eventDate: new Date().toISOString().slice(0, 10),
        gates: ['Main Gate A', 'Auditorium North', 'VIP Desk'],
      });
      const res = bulkImportLocalAttendees(created.id, SAMPLE_COLLEGE_ATTENDEES);
      setEvents(loadLocalEvents());
      setSelectedEventId(created.id);
      setAttendees(res.attendees);
      setScanLogs([]);
      return;
    }
    if (!user) return;
    const newEventId = await createEvent(user.uid, user.email || '', {
      title: 'Annual Tech Symposium 2026',
      venue: 'Central Auditorium',
      eventDate: new Date().toISOString().slice(0, 10),
      gates: ['Main Gate A', 'Auditorium North', 'VIP Desk'],
    });
    setSelectedEventId(newEventId);
    await bulkImportAttendees(user.uid, newEventId, SAMPLE_COLLEGE_ATTENDEES, []);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm text-slate-500">Loading workspace...</div>
      </div>
    );
  }

  if (!isLocalMode && !user) {
    return (
      <AuthGate
        onSignIn={() => void handleSignIn()}
        isSigningIn={isSigningIn}
        errorMessage={authError}
      />
    );
  }

  const navItems: { id: ActiveTab; label: string; icon: typeof ScanLine }[] = [
    { id: 'scanner', label: 'Gate Scanner', icon: ScanLine },
    { id: 'roster', label: 'Attendee Roster', icon: Users },
    { id: 'passes', label: 'QR Passes', icon: QrCode },
    { id: 'export', label: 'Sheets & Excel', icon: FileSpreadsheet },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-150 lg:static lg:translate-x-0 print:hidden ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            CampusGate
          </span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close menu"
            className="p-1.5 text-slate-500 hover:text-slate-900 lg:hidden cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Active Event</span>
            <button
              type="button"
              onClick={() => {
                setEditingEvent(null);
                setEventModalOpen(true);
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New
            </button>
          </div>

          {events.length > 0 ? (
            <div className="space-y-2">
              <select
                aria-label="Select college event"
                value={selectedEventId}
                onChange={(e) => setSelectedEventId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title}
                  </option>
                ))}
              </select>

              {currentEvent && (
                <div className="flex items-center justify-between text-[11px] text-slate-500 px-0.5">
                  <span className="truncate">{currentEvent.eventDate}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingEvent(currentEvent);
                      setEventModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 cursor-pointer shrink-0"
                  >
                    <Settings className="w-3 h-3" />
                    Edit
                  </button>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500">No events created yet.</p>
          )}
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          {isLocalMode ? (
            <>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-900 truncate">Local Device Mode</p>
                <p className="text-[11px] text-slate-500 truncate">Saved in this browser</p>
              </div>
              <button
                type="button"
                onClick={() => setCloudGuideOpen(true)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                Enable Cloud Sync
              </button>
            </>
          ) : (
            <>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-900 truncate">
                  {user?.displayName || 'Event Organizer'}
                </p>
                <p className="text-[11px] text-slate-500 truncate">{user?.email}</p>
              </div>
              <button
                type="button"
                onClick={() => void logout()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </>
          )}
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-8 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="p-2 -ml-2 text-slate-600 hover:text-slate-900 lg:hidden cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-semibold text-slate-900 truncate">
                {currentEvent ? currentEvent.title : 'College Event Check-In'}
              </h1>
            </div>
          </div>

          <div className="shrink-0">
            {currentEvent && (
              <button
                type="button"
                onClick={() => exportAttendeesToExcel(currentEvent, attendees, 'all')}
                disabled={attendees.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Export Excel (.xlsx)
              </button>
            )}
          </div>
        </header>

        {isLocalMode && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 print:hidden">
            <span>
              Running in Local Device Mode — QR scanning, pass generation, and Excel exports work right away. Data is stored in this browser until Firebase env vars are added in Vercel.
            </span>
            <button
              type="button"
              onClick={() => setCloudGuideOpen(true)}
              className="font-semibold underline whitespace-nowrap cursor-pointer"
            >
              Cloud Sync Guide
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {!eventsLoaded ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
              Loading your college events...
            </div>
          ) : !currentEvent ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 md:p-12 text-center max-w-xl mx-auto mt-8 space-y-4">
              <div className="mx-auto w-12 h-12 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
                <Calendar className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-bold text-slate-900">Create your first college event</h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Set up an event to import registered students, generate QR entry passes, scan attendees at the gate, and store check-ins in Google Sheets or Excel.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingEvent(null);
                    setEventModalOpen(true);
                  }}
                  className="px-4 py-2.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer"
                >
                  Create Custom Event
                </button>
                <button
                  type="button"
                  onClick={() => void handleSeedDefaultEvent()}
                  className="px-4 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Create Demo Event with 8 Passes
                </button>
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'scanner' && (
                <GateScannerView
                  event={currentEvent}
                  attendees={attendees}
                  scanLogs={scanLogs}
                  activeGate={activeGate}
                  lastOutcome={lastOutcome}
                  onChangeGate={setActiveGate}
                  onVerifyCode={handleVerifyCode}
                  onSeedSampleRoster={handleSeedSampleRoster}
                  hasSheetConnected={Boolean(currentEvent.sheetId)}
                  autoSyncSheets={!isLocalMode && autoSyncSheets}
                />
              )}

              {activeTab === 'roster' && (
                <AttendeeRosterView
                  event={currentEvent}
                  attendees={attendees}
                  onAddAttendee={async (input: AttendeeInput) => {
                    if (isLocalMode) {
                      setAttendees(addLocalAttendee(currentEvent.id, input));
                      return;
                    }
                    if (user) await addAttendee(user.uid, currentEvent.id, input);
                  }}
                  onBulkImport={async (inputs) => {
                    if (isLocalMode) {
                      const res = bulkImportLocalAttendees(currentEvent.id, inputs);
                      setAttendees(res.attendees);
                      return {
                        imported: res.imported,
                        skippedDuplicates: res.skippedDuplicates,
                      };
                    }
                    if (!user) return { imported: 0, skippedDuplicates: 0 };
                    return bulkImportAttendees(user.uid, currentEvent.id, inputs, attendees);
                  }}
                  onCheckIn={async (att) => {
                    await handleVerifyCode(att.passCode);
                  }}
                  onResetCheckIn={async (att) => {
                    if (isLocalMode) {
                      setAttendees(resetLocalAttendeeCheckIn(currentEvent.id, att.id));
                      return;
                    }
                    await resetAttendeeCheckIn(currentEvent.id, att.id);
                  }}
                  onDeleteAttendee={async (att) => {
                    if (isLocalMode) {
                      setAttendees(deleteLocalAttendee(currentEvent.id, att.id));
                      return;
                    }
                    await deleteAttendeeRecord(currentEvent.id, att.id);
                  }}
                  onSeedSampleRoster={handleSeedSampleRoster}
                />
              )}

              {activeTab === 'passes' && (
                <QrPassStudioView
                  event={currentEvent}
                  attendees={attendees}
                  onSimulateGateScan={(passCode) => {
                    setActiveTab('scanner');
                    void handleVerifyCode(passCode);
                  }}
                />
              )}

              {activeTab === 'export' && (
                <SheetsExcelSyncView
                  event={currentEvent}
                  attendees={attendees}
                  accessToken={accessToken}
                  autoSyncSheets={autoSyncSheets}
                  isLocalMode={isLocalMode}
                  onOpenCloudSetup={() => setCloudGuideOpen(true)}
                  onToggleAutoSync={setAutoSyncSheets}
                  onReconnectGoogle={handleSignIn}
                  onSaveSheetLink={async (sheetId, sheetUrl) => {
                    if (isLocalMode) {
                      setEvents(updateLocalEventSheetLink(currentEvent.id, sheetId, sheetUrl));
                      return;
                    }
                    await updateEventSheetLink(currentEvent.id, sheetId, sheetUrl);
                  }}
                  onBulkImport={async (inputs) => {
                    if (isLocalMode) {
                      const res = bulkImportLocalAttendees(currentEvent.id, inputs);
                      setAttendees(res.attendees);
                      return {
                        imported: res.imported,
                        skippedDuplicates: res.skippedDuplicates,
                      };
                    }
                    if (!user) return { imported: 0, skippedDuplicates: 0 };
                    return bulkImportAttendees(user.uid, currentEvent.id, inputs, attendees);
                  }}
                />
              )}
            </>
          )}
        </main>
      </div>

      <EventModal
        key={editingEvent ? editingEvent.id : 'new'}
        open={eventModalOpen}
        initialEvent={editingEvent}
        onClose={() => setEventModalOpen(false)}
        onSave={handleCreateOrEditEvent}
      />

      {cloudGuideOpen && (
        <SetupRequiredView
          errorMessage={firebaseConfigError}
          missingVars={missingFirebaseEnvVars}
          onClose={() => setCloudGuideOpen(false)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CampusGateApp />
    </ErrorBoundary>
  );
}
