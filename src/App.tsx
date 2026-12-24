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
  getAccessToken,
  googleSignIn,
  logout,
  subscribeAuth,
} from './lib/firebase';
import {
  addAttendee,
  bulkImportAttendees,
  createEvent,
  deleteAttendeeRecord,
  markAttendeeSheetSynced,
  processGateVerification,
  resetAttendeeCheckIn,
  SAMPLE_COLLEGE_ATTENDEES,
  subscribeAttendees,
  subscribeEvents,
  subscribeScanLogs,
  updateEventMeta,
  updateEventSheetLink,
} from './lib/eventService';
import { appendCheckInToSheet, exportAttendeesToExcel } from './lib/sheetsAndExcel';
import { AuthGate } from './components/AuthGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { EventModal } from './components/EventModal';
import { GateScannerView } from './components/GateScannerView';
import { AttendeeRosterView } from './components/AttendeeRosterView';
import { QrPassStudioView } from './components/QrPassStudioView';
import { SheetsExcelSyncView } from './components/SheetsExcelSyncView';

type ActiveTab = 'scanner' | 'roster' | 'passes' | 'export';

function CampusGateApp() {
  const [authReady, setAuthReady] = useState(false);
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

  useEffect(() => {
    const unsubscribe = subscribeAuth((nextUser, token) => {
      setUser(nextUser);
      setAccessToken(token);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const handleSignIn = async () => {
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

  // Subscribe to organizer's events
  useEffect(() => {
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
  }, [authReady, user?.uid]);

  const currentEvent = events.find((e) => e.id === selectedEventId) || null;

  // Keep active gate synced with selected event
  useEffect(() => {
    if (currentEvent && currentEvent.gates.length > 0) {
      setActiveGate((prev) => (currentEvent.gates.includes(prev) ? prev : currentEvent.gates[0]));
    }
  }, [currentEvent]);

  // Subscribe to attendees and scan logs for selected event
  useEffect(() => {
    if (!authReady || !user?.uid || !selectedEventId) {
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
  }, [authReady, user?.uid, selectedEventId]);

  const handleCreateOrEditEvent = async (data: {
    title: string;
    venue: string;
    eventDate: string;
    gates: string[];
    googleFormUrl: string;
  }) => {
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
      if (!user || !currentEvent) {
        return {
          result: 'invalid',
          passCode: rawCode,
          message: 'No active event selected.',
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

      // Live append to Google Sheets if connected and enabled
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
    [accessToken, activeGate, attendees, autoSyncSheets, currentEvent, user]
  );

  const handleSeedSampleRoster = async () => {
    if (!user || !currentEvent) return;
    await bulkImportAttendees(user.uid, currentEvent.id, SAMPLE_COLLEGE_ATTENDEES, attendees);
  };

  const handleSeedDefaultEvent = async () => {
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

  if (!user) {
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
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar (256px) */}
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

        {/* Event Selector */}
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

        {/* Navigation Links */}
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

        {/* User Footer */}
        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-900 truncate">
              {user.displayName || 'Event Organizer'}
            </p>
            <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract */}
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
                  autoSyncSheets={autoSyncSheets}
                />
              )}

              {activeTab === 'roster' && (
                <AttendeeRosterView
                  event={currentEvent}
                  attendees={attendees}
                  onAddAttendee={async (input: AttendeeInput) => {
                    await addAttendee(user.uid, currentEvent.id, input);
                  }}
                  onBulkImport={(inputs) =>
                    bulkImportAttendees(user.uid, currentEvent.id, inputs, attendees)
                  }
                  onCheckIn={async (att) => {
                    await handleVerifyCode(att.passCode);
                  }}
                  onResetCheckIn={async (att) => {
                    await resetAttendeeCheckIn(currentEvent.id, att.id);
                  }}
                  onDeleteAttendee={async (att) => {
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
                  onToggleAutoSync={setAutoSyncSheets}
                  onReconnectGoogle={handleSignIn}
                  onSaveSheetLink={async (sheetId, sheetUrl) => {
                    await updateEventSheetLink(currentEvent.id, sheetId, sheetUrl);
                  }}
                  onBulkImport={(inputs) =>
                    bulkImportAttendees(user.uid, currentEvent.id, inputs, attendees)
                  }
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
