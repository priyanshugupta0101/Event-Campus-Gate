import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { type CollegeEvent, FIELD_LIMITS } from '../../types/event';
import { isSafeExternalUrl } from '../../utils/security';

interface EventModalProps {
  open: boolean;
  initialEvent?: CollegeEvent | null;
  onClose: () => void;
  onSave: (data: {
    title: string;
    venue: string;
    eventDate: string;
    gates: string[];
    googleFormUrl: string;
  }) => Promise<void>;
}

export function EventModal({ open, initialEvent, onClose, onSave }: EventModalProps) {
  const [title, setTitle] = useState(initialEvent?.title || '');
  const [venue, setVenue] = useState(initialEvent?.venue || '');
  const [eventDate, setEventDate] = useState(
    initialEvent?.eventDate || new Date().toISOString().slice(0, 10)
  );
  const [gatesText, setGatesText] = useState(
    initialEvent?.gates?.join(', ') || 'Main Gate A, Auditorium North, VIP Desk'
  );
  const [googleFormUrl, setGoogleFormUrl] = useState(initialEvent?.googleFormUrl || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (title.trim().length < 2) {
      setError('Event name must be at least 2 characters.');
      return;
    }
    if (venue.trim().length < 2) {
      setError('Venue must be at least 2 characters.');
      return;
    }
    const gates = gatesText
      .split(',')
      .map((g) => g.trim().slice(0, FIELD_LIMITS.gateMax))
      .filter(Boolean)
      .slice(0, 15);

    if (gates.length === 0) {
      setError('Enter at least one gate name.');
      return;
    }

    const trimmedFormUrl = googleFormUrl.trim();
    if (trimmedFormUrl && !isSafeExternalUrl(trimmedFormUrl)) {
      setError('Google Form URL must start with https:// or http://.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        title: title.trim(),
        venue: venue.trim(),
        eventDate: eventDate.trim() || new Date().toISOString().slice(0, 10),
        gates,
        googleFormUrl: trimmedFormUrl,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save event.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">
            {initialEvent ? 'Edit Event Settings' : 'Create College Event'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Event Name
            </label>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.titleMax}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Annual Tech Symposium 2026"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Campus Venue
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.venueMax}
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                placeholder="e.g. Central Auditorium"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Event Date
              </label>
              <input
                type="date"
                required
                maxLength={FIELD_LIMITS.eventDateMax}
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Check-In Gates (comma-separated)
            </label>
            <input
              type="text"
              required
              value={gatesText}
              onChange={(e) => setGatesText(e.target.value)}
              placeholder="Main Gate A, Auditorium North, Registration Desk"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Registration Google Form URL (optional)
            </label>
            <input
              type="url"
              maxLength={FIELD_LIMITS.urlMax}
              value={googleFormUrl}
              onChange={(e) => setGoogleFormUrl(e.target.value)}
              placeholder="https://docs.google.com/forms/d/..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
            />
          </div>

          {error && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : initialEvent ? 'Save Changes' : 'Create Event'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
