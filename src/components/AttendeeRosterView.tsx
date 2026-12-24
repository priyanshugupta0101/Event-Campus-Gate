import { useMemo, useState, type ChangeEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  QrCode,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import { type Attendee, type AttendeeInput, type CollegeEvent } from '../types/event';
import { exportAttendeesToExcel, parseAttendeesFromFile } from '../lib/sheetsAndExcel';
import { downloadPassBadgePng, generateQrDataUrl } from '../lib/qrPass';
import { AddAttendeeModal } from './AddAttendeeModal';
import { ConfirmDialog } from './ConfirmDialog';

interface AttendeeRosterViewProps {
  event: CollegeEvent;
  attendees: Attendee[];
  onAddAttendee: (input: AttendeeInput) => Promise<void>;
  onBulkImport: (inputs: AttendeeInput[]) => Promise<{ imported: number; skippedDuplicates: number }>;
  onCheckIn: (attendee: Attendee) => Promise<void>;
  onResetCheckIn: (attendee: Attendee) => Promise<void>;
  onDeleteAttendee: (attendee: Attendee) => Promise<void>;
  onSeedSampleRoster: () => Promise<void>;
}

export function AttendeeRosterView({
  event,
  attendees,
  onAddAttendee,
  onBulkImport,
  onCheckIn,
  onResetCheckIn,
  onDeleteAttendee,
  onSeedSampleRoster,
}: AttendeeRosterViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'checked_in' | 'registered'>('all');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importNotice, setImportNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [qrPreview, setQrPreview] = useState<{ attendee: Attendee; dataUrl: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Attendee | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const departments = useMemo(() => {
    const set = new Set(attendees.map((a) => a.department).filter(Boolean));
    return Array.from(set).sort();
  }, [attendees]);

  const filteredAttendees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return attendees.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (deptFilter !== 'all' && a.department !== deptFilter) return false;
      if (!q) return true;
      return (
        a.fullName.toLowerCase().includes(q) ||
        a.rollNumber.toLowerCase().includes(q) ||
        a.passCode.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.department.toLowerCase().includes(q)
      );
    });
  }, [attendees, deptFilter, searchQuery, statusFilter]);

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImporting(true);
    setImportNotice(null);
    try {
      const parsed = await parseAttendeesFromFile(file);
      if (parsed.length === 0) {
        setImportNotice({
          type: 'err',
          text: 'No valid rows found. Ensure columns include Full Name and Roll Number.',
        });
        return;
      }
      const res = await onBulkImport(parsed);
      setImportNotice({
        type: 'ok',
        text: `Imported ${res.imported} attendees with unique QR pass codes${
          res.skippedDuplicates > 0 ? ` (${res.skippedDuplicates} duplicates skipped)` : ''
        }.`,
      });
    } catch (err) {
      setImportNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to parse spreadsheet file.',
      });
    } finally {
      setImporting(false);
    }
  };

  const openQrPreview = async (attendee: Attendee) => {
    const dataUrl = await generateQrDataUrl(attendee.passCode, 260);
    setQrPreview({ attendee, dataUrl });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeleteAttendee(deleteTarget);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedSampleRoster();
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Registered Attendee Roster</h2>
            <p className="text-xs text-slate-500">
              {attendees.length} total registered ·{' '}
              {attendees.filter((a) => a.status === 'checked_in').length} checked in
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Add Attendee
            </button>

            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0">
              <Upload className="w-3.5 h-3.5" />
              <span>{importing ? 'Importing...' : 'Import Excel / CSV'}</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                disabled={importing}
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              onClick={() => exportAttendeesToExcel(event, attendees, 'all')}
              disabled={attendees.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Excel (.xlsx)
            </button>
          </div>
        </div>

        {importNotice && (
          <div
            className={`text-xs rounded-lg px-3.5 py-2.5 border ${
              importNotice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {importNotice.text}
          </div>
        )}

        {/* Search & Filters */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, roll number, pass code, email..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { key: 'all', label: 'All' },
                { key: 'checked_in', label: 'Checked In' },
                { key: 'registered', label: 'Pending' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  statusFilter === tab.key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by department"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
          >
            <option value="all">All Departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {attendees.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-medium text-slate-800">No attendees registered yet</p>
            <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
              Add attendees manually, upload an Excel or Google Form CSV file, or load a sample college roster to generate QR passes.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setAddOpen(true)}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
              >
                Add First Attendee
              </button>
              <button
                type="button"
                onClick={handleSeed}
                disabled={seeding}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60"
              >
                {seeding ? 'Loading...' : 'Load Sample Roster (8 Students)'}
              </button>
            </div>
          </div>
        ) : filteredAttendees.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No attendees match your current search or filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-medium">
                  <th className="py-2.5 px-4">Student</th>
                  <th className="py-2.5 px-4">Roll No</th>
                  <th className="py-2.5 px-4">Department & Year</th>
                  <th className="py-2.5 px-4">Pass Code</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Check-In Details</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredAttendees.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900">{a.fullName}</div>
                      <div className="text-slate-500">
                        {a.ticketType}
                        {a.email ? ` · ${a.email}` : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-800 whitespace-nowrap">
                      {a.rollNumber}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">
                      {a.department} · {a.year}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-800 whitespace-nowrap">
                      {a.passCode}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {a.status === 'checked_in' ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Checked In
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-medium text-slate-500">
                          <Clock className="w-3.5 h-3.5" />
                          Registered
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                      {a.status === 'checked_in' ? (
                        <span className="font-mono tabular-nums">
                          {a.checkedInAt ? new Date(a.checkedInAt).toLocaleTimeString() : '—'} ·{' '}
                          {a.checkedInGate || 'Gate'}
                        </span>
                      ) : (
                        <span className="text-slate-400">Pending scan</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void openQrPreview(a)}
                          title="View QR Pass"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          QR
                        </button>

                        {a.status === 'registered' ? (
                          <button
                            type="button"
                            onClick={() => void onCheckIn(a)}
                            className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors cursor-pointer"
                          >
                            Check In
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void onResetCheckIn(a)}
                            title="Undo Check-In"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-md transition-colors cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Undo
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setDeleteTarget(a)}
                          title="Remove attendee"
                          aria-label={`Remove ${a.fullName}`}
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded-md transition-colors cursor-pointer"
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
      </div>

      {/* Add Attendee Modal */}
      <AddAttendeeModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onAdd={onAddAttendee}
      />

      {/* QR Pass Quick Preview Modal */}
      {qrPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-center">
            <div>
              <p className="text-xs font-medium text-blue-700">{event.title}</p>
              <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                {qrPreview.attendee.fullName}
              </h3>
              <p className="text-xs text-slate-500">
                {qrPreview.attendee.rollNumber} · {qrPreview.attendee.department} ·{' '}
                {qrPreview.attendee.ticketType}
              </p>
            </div>

            <div className="mx-auto w-56 h-56 border border-slate-200 rounded-xl p-3 bg-white flex items-center justify-center">
              <img
                src={qrPreview.dataUrl}
                alt={`QR pass for ${qrPreview.attendee.fullName}`}
                className="w-full h-full object-contain"
              />
            </div>

            <p className="font-mono text-sm font-semibold text-slate-900 bg-slate-100 py-1.5 px-3 rounded-lg inline-block">
              {qrPreview.attendee.passCode}
            </p>

            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setQrPreview(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => void downloadPassBadgePng(event, qrPreview.attendee)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download PNG Pass
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Registered Attendee"
        description={
          deleteTarget
            ? `Remove ${deleteTarget.fullName} (${deleteTarget.rollNumber}) from ${event.title}? Their QR pass code ${deleteTarget.passCode} will no longer be valid at the gate.`
            : ''
        }
        confirmLabel="Remove Attendee"
        variant="danger"
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
