import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, Printer, ScanLine, Search } from 'lucide-react';
import { type Attendee, type CollegeEvent } from '../../types/event';
import { downloadPassBadgePng, generateQrDataUrl } from '../../utils/qrPass';

interface QrPassStudioViewProps {
  event: CollegeEvent;
  attendees: Attendee[];
  onSimulateGateScan: (passCode: string) => void;
}

export function QrPassStudioView({
  event,
  attendees,
  onSimulateGateScan,
}: QrPassStudioViewProps) {
  const [search, setSearch] = useState('');
  const [qrMap, setQrMap] = useState<Record<string, string>>({});

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return attendees;
    return attendees.filter(
      (a) =>
        a.fullName.toLowerCase().includes(q) ||
        a.rollNumber.toLowerCase().includes(q) ||
        a.passCode.toLowerCase().includes(q) ||
        a.department.toLowerCase().includes(q)
    );
  }, [attendees, search]);

  useEffect(() => {
    let cancelled = false;
    const generateAll = async () => {
      const entries: [string, string][] = [];
      for (const att of filtered.slice(0, 60)) {
        if (qrMap[att.passCode]) continue;
        const url = await generateQrDataUrl(att.passCode, 180);
        entries.push([att.passCode, url]);
      }
      if (!cancelled && entries.length > 0) {
        setQrMap((prev) => {
          const next = { ...prev };
          for (const [k, v] of entries) next[k] = v;
          return next;
        });
      }
    };
    void generateAll();
    return () => {
      cancelled = true;
    };
  }, [filtered, qrMap]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <h2 className="text-base font-semibold text-slate-900">QR Entry Pass Studio</h2>
          <p className="text-xs text-slate-500">
            Download individual PNG badges for students or print pass sheets for distribution.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter passes..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
            />
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" />
            Print All Passes
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
          No attendee passes available. Add attendees or import a roster first.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((att) => (
            <article
              key={att.id}
              className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-4 break-inside-avoid"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-medium text-blue-700 truncate">{event.title}</p>
                  <h3 className="text-sm font-bold text-slate-900 truncate">{att.fullName}</h3>
                  <p className="text-xs text-slate-600">
                    {att.rollNumber} · {att.department}
                  </p>
                  <p className="text-xs text-slate-500">
                    {att.year} · {att.ticketType}
                  </p>
                </div>

                <div className="w-24 h-24 border border-slate-200 rounded-lg p-1.5 bg-white shrink-0 flex items-center justify-center">
                  {qrMap[att.passCode] ? (
                    <img
                      src={qrMap[att.passCode]}
                      alt={`QR code for ${att.fullName}`}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="text-[10px] text-slate-400">Loading</span>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-mono text-xs font-semibold text-slate-900 block truncate">
                    {att.passCode}
                  </span>
                  {att.status === 'checked_in' ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                      <CheckCircle2 className="w-3 h-3" />
                      Checked In
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500">Ready for gate scan</span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0 print:hidden">
                  <button
                    type="button"
                    onClick={() => void downloadPassBadgePng(event, att)}
                    title="Download PNG Badge"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PNG
                  </button>

                  <button
                    type="button"
                    onClick={() => onSimulateGateScan(att.passCode)}
                    title="Test scan this pass at the gate"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                  >
                    <ScanLine className="w-3.5 h-3.5" />
                    Test Scan
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
