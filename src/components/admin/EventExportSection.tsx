import React, { useState, useMemo, useEffect } from 'react';
import { EventItem, RegistrationRecord } from '../../types/database';
import {
  registrationStore,
  extractRegistrationEvents,
  matchesEventFilter,
} from '../../lib/registrationStore';
import {
  exportRegistrationsTableToPDF,
  buildExportExtraDetails,
} from '../../lib/pdfExport';
import { FileDown, Download, Eye, EyeOff, FileText, ChevronLeft, ChevronRight } from 'lucide-react';

interface EventExportSectionProps {
  registrations: RegistrationRecord[];
  events: EventItem[];
}

export const EventExportSection: React.FC<EventExportSectionProps> = ({
  registrations,
  events,
}) => {
  const [selectedEvent, setSelectedEvent] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');
  const [includeSignCol, setIncludeSignCol] = useState<boolean>(true);
  const [showPreview, setShowPreview] = useState<boolean>(false);
  const [previewPage, setPreviewPage] = useState<number>(1);
  const PREVIEW_PAGE_SIZE = 20;

  useEffect(() => {
    setPreviewPage(1);
  }, [selectedEvent, statusFilter, departmentFilter]);

  const groupedEvents = useMemo(() => {
    const day1 = events.filter((e) => e.event_day === 'day_1');
    const day2 = events.filter((e) => e.event_day === 'day_2');
    const day3 = events.filter((e) => e.event_day === 'day_3');
    const other = events.filter(
      (e) => e.event_day !== 'day_1' && e.event_day !== 'day_2' && e.event_day !== 'day_3'
    );
    return { day1, day2, day3, other };
  }, [events]);

  const eventCountMap = useMemo(() => {
    const counts = new Map<string, number>();
    let passOnlyCount = 0;
    let multiEventCount = 0;

    for (const r of registrations) {
      const summary = extractRegistrationEvents(r, events);
      if (summary.isPassOnly) passOnlyCount++;
      if (summary.isMultiEvent) multiEventCount++;
    }

    for (const ev of events) {
      counts.set(
        ev.id,
        registrations.filter((r) => matchesEventFilter(r, ev.id, events)).length
      );
    }

    return { counts, passOnlyCount, multiEventCount };
  }, [registrations, events]);

  const availableDepartments = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    for (const r of registrations) {
      const raw = (r.department || '').trim();
      if (!raw) continue;
      const key = raw.toLowerCase();
      const existing = map.get(key);
      if (existing) existing.count += 1;
      else map.set(key, { label: raw, count: 1 });
    }
    return Array.from(map.entries())
      .map(([key, val]) => ({ key, label: val.label, count: val.count }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [registrations]);

  const matchedRecords = useMemo(() => {
    return registrations.filter((r) => {
      const matchEvent = matchesEventFilter(r, selectedEvent, events);
      const matchStatus = statusFilter === 'all' || r.registration_status === statusFilter;
      const deptNorm = (r.department || '').trim().toLowerCase();
      const matchDept =
        departmentFilter === 'all' ||
        (departmentFilter === '__none__' ? deptNorm === '' : deptNorm === departmentFilter);
      return matchEvent && matchStatus && matchDept;
    });
  }, [registrations, events, selectedEvent, statusFilter, departmentFilter]);

  const selectedEventLabel = useMemo(() => {
    if (selectedEvent === 'all') return 'All Events (Full Roster)';
    if (selectedEvent === '__pass_only__') return 'Pass Only — No Event';
    if (selectedEvent === '__multi_event__') return 'Multi-Event (2+ Days)';
    const ev = events.find(
      (e) => e.id === selectedEvent || e.slug === selectedEvent || `evt-${e.slug}` === selectedEvent
    );
    return ev ? ev.name : selectedEvent;
  }, [selectedEvent, events]);

  const selectedEventSlug = useMemo(() => {
    if (selectedEvent === 'all') return 'all-events';
    if (selectedEvent === '__pass_only__') return 'pass-only';
    if (selectedEvent === '__multi_event__') return 'multi-event';
    const ev = events.find(
      (e) => e.id === selectedEvent || e.slug === selectedEvent || `evt-${e.slug}` === selectedEvent
    );
    return ev ? ev.slug : 'event';
  }, [selectedEvent, events]);

  const confirmedCount = matchedRecords.filter((r) => r.registration_status === 'confirmed').length;
  const pendingCount = matchedRecords.filter((r) => r.registration_status === 'pending').length;

  const handleDownloadPDF = () => {
    if (matchedRecords.length === 0) return;
    const parts: string[] = [`Event: ${selectedEventLabel}`];
    if (statusFilter !== 'all') parts.push(`Status: ${statusFilter.toUpperCase()}`);
    if (departmentFilter !== 'all') {
      const dLabel =
        departmentFilter === '__none__'
          ? 'No Department'
          : availableDepartments.find((d) => d.key === departmentFilter)?.label || departmentFilter;
      parts.push(`Dept: ${dLabel}`);
    }

    exportRegistrationsTableToPDF({
      records: matchedRecords,
      events,
      title: `Event Data Sheet — ${selectedEventLabel}`,
      subtitle: parts.join('  |  '),
      filename: `yunifest-2026-${selectedEventSlug}-table-${new Date().toISOString().slice(0, 10)}.pdf`,
      includeAttendanceColumn: includeSignCol,
    });
  };

  const handleDownloadCSV = () => {
    if (matchedRecords.length === 0) return;
    const csvContent = registrationStore.exportRegistrationsToCSV(matchedRecords);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      `yunifest-2026-${selectedEventSlug}-${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="p-6 sm:p-8 rounded-[32px] bg-white border-[1.5px] border-slate-900 shadow-solid-pop space-y-5 text-slate-950">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#E0E7FF] border border-blue-300 text-[10px] font-mono font-black uppercase tracking-wider text-[#2B59FF] mb-2">
            <FileText className="w-3.5 h-3.5" />
            <span>Event-Wise Data Export</span>
          </div>
          <h3 className="font-headline font-black text-xl sm:text-2xl text-slate-950 uppercase">
            Export Event Participant Table (PDF &amp; CSV)
          </h3>
          <p className="text-xs text-slate-600 mt-1 font-display">
            Pick any competition across Day 1, Day 2, or Day 3 to generate an A4 Landscape PDF table for coordinators or download CSV.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowPreview((p) => !p)}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-mono text-xs font-bold border border-slate-300 transition-colors"
          >
            {showPreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showPreview ? 'Hide Table Preview' : `Preview Table (${matchedRecords.length})`}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadCSV}
            disabled={matchedRecords.length === 0}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-[#FEF08A] hover:bg-yellow-300 disabled:opacity-50 text-slate-950 font-display font-bold text-xs border border-slate-900 transition-colors shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV ({matchedRecords.length})</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPDF}
            disabled={matchedRecords.length === 0}
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-slate-950 hover:bg-slate-800 disabled:opacity-50 text-[#CCFF00] font-display font-bold text-xs border border-slate-900 transition-colors shadow-sm"
          >
            <FileDown className="w-4 h-4" />
            <span>Export Table PDF ({matchedRecords.length})</span>
          </button>
        </div>
      </div>

      {/* Filters Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
        <div className="sm:col-span-2 lg:col-span-2">
          <label className="block text-[10px] font-mono font-bold uppercase text-slate-600 mb-1">
            Select Event to Export
          </label>
          <select
            value={selectedEvent}
            onChange={(e) => setSelectedEvent(e.target.value)}
            className="w-full h-10 px-3 rounded-xl border-[1.5px] border-slate-900 bg-[#F6F7F9] text-xs font-bold text-slate-950 focus:outline-none focus:border-[#2B59FF]"
          >
            <option value="all">All Events — Complete Roster ({registrations.length})</option>
            <optgroup label="Special Groups">
              <option value="__pass_only__">
                Pass Only — No Event ({eventCountMap.passOnlyCount})
              </option>
              <option value="__multi_event__">
                Multi-Event Participants 2+ Days ({eventCountMap.multiEventCount})
              </option>
            </optgroup>
            {groupedEvents.day1.length > 0 && (
              <optgroup label="Day 1 — Technical & Innovation Day">
                {groupedEvents.day1.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name} ({eventCountMap.counts.get(ev.id) ?? 0})
                  </option>
                ))}
              </optgroup>
            )}
            {groupedEvents.day2.length > 0 && (
              <optgroup label="Day 2 — Cultural & Creative Competitions">
                {groupedEvents.day2.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name} ({eventCountMap.counts.get(ev.id) ?? 0})
                  </option>
                ))}
              </optgroup>
            )}
            {groupedEvents.day3.length > 0 && (
              <optgroup label="Day 3 — Grand Runway & Finale">
                {groupedEvents.day3.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name} ({eventCountMap.counts.get(ev.id) ?? 0})
                  </option>
                ))}
              </optgroup>
            )}
            {groupedEvents.other.length > 0 && (
              <optgroup label="Other / Special Events">
                {groupedEvents.other.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name} ({eventCountMap.counts.get(ev.id) ?? 0})
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-mono font-bold uppercase text-slate-600 mb-1">
            Verification Status
          </label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:border-[#2B59FF]"
          >
            <option value="all">All Statuses</option>
            <option value="confirmed">Confirmed Only</option>
            <option value="pending">Pending Only</option>
            <option value="waitlisted">Waitlisted</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-mono font-bold uppercase text-slate-600 mb-1">
            Department Filter
          </label>
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:border-[#2B59FF]"
          >
            <option value="all">All Departments</option>
            {availableDepartments.map((d) => (
              <option key={d.key} value={d.key}>
                {d.label} ({d.count})
              </option>
            ))}
            <option value="__none__">No Department (Visitors)</option>
          </select>
        </div>
      </div>

      {/* Options + Live Counts Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 font-mono text-xs">
        <label className="inline-flex items-center gap-2 cursor-pointer select-none text-slate-700 font-bold">
          <input
            type="checkbox"
            checked={includeSignCol}
            onChange={(e) => setIncludeSignCol(e.target.checked)}
            className="w-4 h-4 rounded border-slate-900 text-[#2B59FF] focus:ring-[#2B59FF]"
          />
          <span>Include Coordinator Check / Sign column in PDF table</span>
        </label>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="px-2.5 py-1 rounded-full bg-slate-100 border border-slate-300 font-bold">
            Matched: <strong>{matchedRecords.length}</strong>
          </span>
          <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
            Confirmed: <strong>{confirmedCount}</strong>
          </span>
          <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-bold">
            Pending: <strong>{pendingCount}</strong>
          </span>
        </div>
      </div>

      {/* Optional Live Preview Table (Matches PDF Export Columns, 20 Rows/Page) */}
      {showPreview && (() => {
        const previewTotalPages = Math.max(1, Math.ceil(matchedRecords.length / PREVIEW_PAGE_SIZE));
        const safePreviewPage = Math.min(Math.max(1, previewPage), previewTotalPages);
        const previewStart = (safePreviewPage - 1) * PREVIEW_PAGE_SIZE;
        const previewEnd = Math.min(previewStart + PREVIEW_PAGE_SIZE, matchedRecords.length);
        const extraSummary = buildExportExtraDetails(matchedRecords, events);
        const pageRecords = matchedRecords.slice(previewStart, previewEnd);
        const pageExtraRows = extraSummary.rows.slice(previewStart, previewEnd);
        return (
          <div className="space-y-3">
            <div className="overflow-x-auto max-h-96 rounded-2xl border border-slate-300">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-950 text-white font-mono text-[10px] uppercase tracking-wider z-10">
                  <tr>
                    <th className="py-2.5 px-3">#</th>
                    <th className="py-2.5 px-3">Reg Code</th>
                    <th className="py-2.5 px-3">Student Name</th>
                    <th className="py-2.5 px-3">Roll / ID</th>
                    <th className="py-2.5 px-3">Department / Course</th>
                    <th className="py-2.5 px-3">Mobile</th>
                    <th className="py-2.5 px-3">Team / Category</th>
                    {extraSummary.hasExtraColumn && (
                      <th className="py-2.5 px-3">{extraSummary.columnHeader}</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {pageRecords.length === 0 ? (
                    <tr>
                      <td colSpan={extraSummary.hasExtraColumn ? 8 : 7} className="py-8 text-center text-slate-500 font-mono text-xs">
                        No participants matched for this event and filter combination.
                      </td>
                    </tr>
                  ) : (
                    pageRecords.map((r, idx) => {
                      const extraRow = pageExtraRows[idx];
                      const teamLabel = [extraRow.resolvedTeamName, r.participation_category]
                        .filter(Boolean)
                        .join(' | ') || 'Individual';
                      return (
                        <tr key={r.id} className="hover:bg-slate-50 align-top">
                          <td className="py-2 px-3 font-mono text-slate-500">{previewStart + idx + 1}</td>
                          <td className="py-2 px-3 font-mono font-bold text-[#2B59FF] whitespace-nowrap">
                            {r.registration_code}
                          </td>
                          <td className="py-2 px-3 font-bold text-slate-950">{r.full_name}</td>
                          <td className="py-2 px-3 font-mono text-slate-700">{r.student_id_number}</td>
                          <td className="py-2 px-3 text-slate-700">
                            {[r.department, r.course].filter(Boolean).join(' / ') || 'N/A'}
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-700">{r.mobile}</td>
                          <td className="py-2 px-3 text-slate-700 font-medium">{teamLabel}</td>
                          {extraSummary.hasExtraColumn && (
                            <td className="py-2 px-3 font-mono text-[11px] text-slate-800 whitespace-pre-line">
                              {extraRow.extraCellText}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {matchedRecords.length > PREVIEW_PAGE_SIZE && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 font-mono text-xs text-slate-600 px-1">
                <span>
                  Previewing <strong>{previewStart + 1}–{previewEnd}</strong> of{' '}
                  <strong>{matchedRecords.length}</strong> (20 rows/page • full list exports to PDF/CSV)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPreviewPage((p) => Math.max(1, p - 1))}
                    disabled={safePreviewPage <= 1}
                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 font-bold text-slate-800"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>
                  <span className="px-2 font-bold text-slate-900">
                    Page {safePreviewPage} / {previewTotalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewPage((p) => Math.min(previewTotalPages, p + 1))}
                    disabled={safePreviewPage >= previewTotalPages}
                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 font-bold text-slate-800"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
};
