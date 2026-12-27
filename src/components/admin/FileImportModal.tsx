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
      className="fixed inset-0 z-50 bg-[#1B1814]/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Upload existing registered users"
    >
      <div className="bg-[#FAF6EF] border border-[#D8CEBB] rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-6 py-4 bg-[#FAF6EF] border-b border-zinc-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-zinc-900">Import Existing Users</h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Upload Excel, CSV, TSV, JSON, or paste a Google Sheets / Drive link.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import dialog"
            className="p-2 text-zinc-500 hover:text-zinc-900 rounded-lg hover:bg-[#ECE5D8] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {!preview ? (
            <>
              <div className="flex items-center gap-1 p-1 bg-[#ECE5D8] border border-[#D8CEBB] rounded-lg w-fit">
                <button
                  type="button"
                  onClick={() => {
                    setTab('file');
                    setError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    tab === 'file'
                      ? 'bg-[#FAF6EF] text-[#2E4A3F] font-semibold shadow-xs border border-[#D8CEBB]/70'
                      : 'text-zinc-600 hover:text-zinc-900'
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
                    tab === 'link'
                      ? 'bg-[#FAF6EF] text-[#2E4A3F] font-semibold shadow-xs border border-[#D8CEBB]/70'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Paste Sheet Link
                </button>
              </div>

              {tab === 'file' ? (
                <label className="block border border-dashed border-[#BFB39C] rounded-xl p-10 text-center bg-[#F3EEE4]/65 hover:bg-[#F3EEE4] hover:border-[#2E4A3F] transition-colors cursor-pointer">
                  <FileSpreadsheet className="w-8 h-8 mx-auto text-[#2E4A3F] mb-3" />
                  <p className="text-sm font-medium text-zinc-900">
                    {loading ? 'Reading file...' : 'Click to choose a file'}
                  </p>
                  <p className="text-xs text-zinc-500 mt-1">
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
                  <label className="block text-xs font-medium text-zinc-700" htmlFor="import-sheet-url">
                    Google Sheet or Drive Link
                  </label>
                  <input
                    id="import-sheet-url"
                    type="url"
                    value={sheetUrl}
                    onChange={(e) => setSheetUrl(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="w-full h-10 px-3 text-sm bg-[#FCF9F4] border border-zinc-300 rounded-lg"
                    required
                  />
                  <p className="text-xs text-zinc-500">
                    Set link access to &ldquo;Anyone with the link can view&rdquo;. No Google sign-in required.
                  </p>
                  <button
                    type="submit"
                    disabled={loading || !sheetUrl.trim()}
                    className="tactile-forest px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {loading ? 'Reading Sheet...' : 'Read Users from Link'}
                  </button>
                </form>
              )}
            </>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
                <div>
                  <p className="text-sm font-semibold text-zinc-900">{preview.fileName}</p>
                  <p className="text-xs text-zinc-500 tabular-nums">
                    {preview.rows.length} rows detected · {preview.headers.length} columns
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="text-xs font-semibold text-[#2E4A3F] hover:underline cursor-pointer"
                >
                  Choose different source
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {mappingFields.map((field) => (
                  <div key={field.key}>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">
                      {field.label} {field.required ? '*' : ''}
                    </label>
                    <select
                      value={mapping[field.key]}
                      onChange={(e) =>
                        setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      className="w-full h-10 px-3 text-xs bg-[#FCF9F4] border border-zinc-300 rounded-lg cursor-pointer"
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

              <div className="border border-zinc-200 rounded-xl overflow-hidden">
                <div className="px-3.5 py-2 bg-[#F3EEE4] border-b border-zinc-200 text-xs font-medium text-zinc-600">
                  Preview (first {Math.min(4, preview.rows.length)} rows)
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-zinc-200 bg-[#FAF6EF] text-zinc-500">
                        <th className="py-2 px-3">Name</th>
                        <th className="py-2 px-3">Phone</th>
                        <th className="py-2 px-3">Email</th>
                        <th className="py-2 px-3">Pass Type</th>
                        <th className="py-2 px-3">Old QR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      {preview.rows.slice(0, 4).map((row, idx) => (
                        <tr key={idx} className="hover:bg-[#F3EEE4]/65">
                          <td className="py-2 px-3 font-medium text-zinc-900">
                            {(mapping.name && row[mapping.name]) || '—'}
                          </td>
                          <td className="py-2 px-3 font-mono text-zinc-700">
                            {(mapping.phone && row[mapping.phone]) || '—'}
                          </td>
                          <td className="py-2 px-3 text-zinc-700">
                            {(mapping.email && row[mapping.email]) || '—'}
                          </td>
                          <td className="py-2 px-3 text-zinc-700">
                            {(mapping.passType && row[mapping.passType]) || 'Standard'}
                          </td>
                          <td className="py-2 px-3 font-mono text-zinc-600 truncate max-w-[140px]">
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
            <p className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
              {error}
            </p>
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-zinc-200 bg-[#F3EEE4] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="tactile-key px-4 py-2 text-xs font-medium text-zinc-800 rounded-lg cursor-pointer"
          >
            Cancel
          </button>
          {preview && (
            <button
              type="button"
              disabled={importing}
              onClick={() => void handleConfirmImport()}
              className="tactile-forest px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60"
            >
              {importing ? 'Importing...' : `Import ${preview.rows.length} Users`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
