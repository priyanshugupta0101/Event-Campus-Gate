import { useState, type ChangeEvent, type FormEvent } from 'react';
import { FileSpreadsheet, Link2, Upload, X } from 'lucide-react';
import {
  detectColumnMapping,
  mapRowsToRegistrationInputs,
  parseAnyUploadedFile,
  parseCsvOrJsonText,
  type ColumnMapping,
  type ParsedSheetPreview,
} from '../../utils/sheetParser';
import { fetchSheetTextFromLink } from '../../services/sheetSyncService';
import {
  extractSpreadsheetId,
  readSpreadsheetRowsWithToken,
} from '../../services/googleWorkspaceService';
import type { RegistrationInput } from '../../types/esummit';

interface FileImportModalProps {
  googleToken?: string | null;
  onClose: () => void;
  onImport: (inputs: RegistrationInput[]) => Promise<{ added: number; skippedDuplicates: number }>;
}

export function FileImportModal({ googleToken, onClose, onImport }: FileImportModalProps) {
  const [tab, setTab] = useState<'file' | 'link'>('file');
  const [sheetUrl, setSheetUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ParsedSheetPreview | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({
    name: '',
    phone: '',
    email: '',
    purpose: '',
    passType: '',
    organization: '',
    passId: '',
    existingQr: '',
  });

  const applyPreview = (parsed: ParsedSheetPreview) => {
    setPreview(parsed);
    setMapping(detectColumnMapping(parsed.headers));
    setError(null);
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      const parsed = await parseAnyUploadedFile(file);
      applyPreview(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read this file.');
    } finally {
      setLoading(false);
    }
  };

  const handleFetchLink = async (e: FormEvent) => {
    e.preventDefault();
    if (!sheetUrl.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const sheetId = extractSpreadsheetId(sheetUrl.trim());
      if (sheetId && googleToken) {
        const result = await readSpreadsheetRowsWithToken(googleToken, sheetId);
        applyPreview({
          headers: result.headers,
          rows: result.rows,
          fileName: result.title,
        });
      } else {
        const text = await fetchSheetTextFromLink(sheetUrl.trim());
        const parsed = parseCsvOrJsonText(text, 'Linked Sheet');
        applyPreview(parsed);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load users from that link.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!preview) return;
    const inputs = mapRowsToRegistrationInputs(preview.rows, mapping);
    if (inputs.length === 0) {
      setError('Map at least the Name or Email column before importing.');
      return;
    }
    setImporting(true);
    setError(null);
    try {
      await onImport(inputs);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  const mappingFields: { key: keyof ColumnMapping; label: string; required?: boolean }[] = [
    { key: 'name', label: 'Full Name', required: true },
    { key: 'phone', label: 'Phone / Number' },
    { key: 'email', label: 'Email' },
    { key: 'purpose', label: 'Purpose / Track' },
    { key: 'passType', label: 'Pass Type' },
    { key: 'organization', label: 'College / Org' },
    { key: 'passId', label: 'Existing Pass ID' },
    { key: 'existingQr', label: 'Existing / Old QR Value' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Upload existing registered users"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Import Existing Users</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload Excel, CSV, TSV, JSON, or paste a Google Sheets / Drive link.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import dialog"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {!preview ? (
            <>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                <button
                  type="button"
                  onClick={() => {
                    setTab('file');
                    setError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    tab === 'file' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload File
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('link');
                    setError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    tab === 'link' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Paste Sheet Link
                </button>
              </div>

              {tab === 'file' ? (
                <label className="block border border-dashed border-slate-300 rounded-xl p-10 text-center bg-slate-50/70 hover:bg-slate-50 hover:border-blue-600 transition-colors cursor-pointer">
                  <FileSpreadsheet className="w-8 h-8 mx-auto text-slate-500 mb-3" />
                  <p className="text-sm font-medium text-slate-900">
                    {loading ? 'Reading file...' : 'Click to choose a file'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Supports .xlsx, .xls, .csv, .tsv, .json, and .txt
                  </p>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv,.tsv,.json,.txt"
                    onChange={(e) => void handleFileChange(e)}
                    disabled={loading}
                    className="sr-only"
                  />
                </label>
              ) : (
                <form onSubmit={(e) => void handleFetchLink(e)} className="space-y-3">
                  <label className="block text-xs font-medium text-slate-700" htmlFor="import-sheet-url">
                    Google Sheet or Drive Link
                  </label>
                  <input
                    id="import-sheet-url"
                    type="url"
                    value={sheetUrl}
                    onChange={(e) => setSheetUrl(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    required
                  />
                  <p className="text-xs text-slate-500">
                    Set link access to &ldquo;Anyone with the link can view&rdquo;. No Google sign-in required.
                  </p>
                  <button
                    type="submit"
                    disabled={loading || !sheetUrl.trim()}
                    className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer disabled:opacity-50"
                  >
                    {loading ? 'Reading Sheet...' : 'Read Users from Link'}
                  </button>
                </form>
              )}
            </>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{preview.fileName}</p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {preview.rows.length} rows detected · {preview.headers.length} columns
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
                >
                  Choose different source
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {mappingFields.map((field) => (
                  <div key={field.key}>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {field.label} {field.required ? '*' : ''}
                    </label>
                    <select
                      value={mapping[field.key]}
                      onChange={(e) =>
                        setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="">Not mapped</option>
                      {preview.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  Preview (first {Math.min(4, preview.rows.length)} rows)
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 px-3">Name</th>
                        <th className="py-2 px-3">Phone</th>
                        <th className="py-2 px-3">Email</th>
                        <th className="py-2 px-3">Pass Type</th>
                        <th className="py-2 px-3">Old QR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {preview.rows.slice(0, 4).map((row, idx) => (
                        <tr key={idx}>
                          <td className="py-2 px-3 font-medium text-slate-900">
                            {(mapping.name && row[mapping.name]) || '—'}
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-700">
                            {(mapping.phone && row[mapping.phone]) || '—'}
                          </td>
                          <td className="py-2 px-3 text-slate-700">
                            {(mapping.email && row[mapping.email]) || '—'}
                          </td>
                          <td className="py-2 px-3 text-slate-700">
                            {(mapping.passType && row[mapping.passType]) || 'Standard'}
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-600 truncate max-w-[140px]">
                            {(mapping.existingQr && row[mapping.existingQr]) || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
              {error}
            </p>
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          {preview && (
            <button
              type="button"
              disabled={importing}
              onClick={() => void handleConfirmImport()}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer disabled:opacity-60"
            >
              {importing ? 'Importing...' : `Import ${preview.rows.length} Users`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
