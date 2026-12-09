import React, { useState, useMemo, useEffect, useRef, useDeferredValue } from 'react';
import { RegistrationRecord, EventItem, RegistrationStatus } from '../../types/database';
import {
  registrationStore,
  extractRegistrationEvents,
  matchesEventFilter,
  matchesParticipationFilter,
  ParticipationFilterMode,
} from '../../lib/registrationStore';
import { 
  Search, Download, Eye, CheckCircle, Clock, 
  XCircle, AlertCircle, ExternalLink, RefreshCw, Trash2, Mail, X, Pencil, FileDown,
  ChevronLeft, ChevronRight
} from 'lucide-react';
import { isGoogleDriveUrl, getDriveViewUrl } from '../../lib/driveUpload';
import { isConfirmationEmailPending } from '../../lib/emailService';
import { exportRegistrationsTableToPDF } from '../../lib/pdfExport';

interface RegistrationTableProps {
  registrations: RegistrationRecord[];
  events: EventItem[];
  onSelectRegistration: (reg: RegistrationRecord) => void;
  onEditRegistration?: (reg: RegistrationRecord) => void;
  onStatusUpdate: (regId: string, status: RegistrationStatus) => void;
  onDeleteRegistration?: (regId: string) => void;
  onSendConfirmedEmails?: (records: RegistrationRecord[]) => void;
  onRefresh?: () => void;
}

export const RegistrationTable: React.FC<RegistrationTableProps> = ({
  registrations,
  events,
  onSelectRegistration,
  onEditRegistration,
  onStatusUpdate,
  onDeleteRegistration,
  onSendConfirmedEmails,
  onRefresh,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [eventFilter, setEventFilter] = useState('all');
  const [participationFilter, setParticipationFilter] = useState<ParticipationFilterMode>('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'cash' | 'upi'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const tableTopRef = useRef<HTMLDivElement | null>(null);
  const PAGE_SIZE = 20;

  const availableDepartments = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    for (const r of registrations) {
      const rawDept = (r.department || '').trim();
      if (!rawDept) continue;
      const key = rawDept.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, { label: rawDept, count: 1 });
      }
    }
    return Array.from(map.entries())
      .map(([key, val]) => ({ key, label: val.label, count: val.count }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [registrations]);

  // Precompute participation breakdown & grouped events for filter controls
  const participationCounts = useMemo(() => {
    let passOnly = 0;
    let singleEvent = 0;
    let multiEvent = 0;
    let twoEvents = 0;
    let threeEvents = 0;

    for (const r of registrations) {
      const summary = extractRegistrationEvents(r, events);
      if (summary.eventCount === 0) passOnly++;
      else if (summary.eventCount === 1) singleEvent++;
      else if (summary.eventCount >= 2) {
        multiEvent++;
        if (summary.eventCount === 2) twoEvents++;
        if (summary.eventCount >= 3) threeEvents++;
      }
    }
    return {
      total: registrations.length,
      passOnly,
      singleEvent,
      multiEvent,
      twoEvents,
      threeEvents,
    };
  }, [registrations, events]);

  const groupedEvents = useMemo(() => {
    const day1 = events.filter((e) => e.event_day === 'day_1');
    const day2 = events.filter((e) => e.event_day === 'day_2');
    const day3 = events.filter((e) => e.event_day === 'day_3');
    const other = events.filter(
      (e) => e.event_day !== 'day_1' && e.event_day !== 'day_2' && e.event_day !== 'day_3'
    );
    return { day1, day2, day3, other };
  }, [events]);

  const selectedEventObj = useMemo(
    () =>
      events.find(
        (e) =>
          e.id === eventFilter ||
          e.slug === eventFilter ||
          `evt-${e.slug}` === eventFilter
      ),
    [events, eventFilter]
  );

  // Sync handlers so choosing Pass Only never collides with a specific event filter
  const handleParticipationChange = (nextMode: ParticipationFilterMode) => {
    setParticipationFilter(nextMode);
    if (nextMode === 'pass_only' && eventFilter !== 'all') {
      setEventFilter('all');
    }
  };

  const handleEventChange = (nextEvent: string) => {
    if (nextEvent === '__pass_only__') {
      setEventFilter('all');
      setParticipationFilter('pass_only');
      return;
    }
    if (nextEvent === '__multi_event__') {
      setEventFilter('all');
      setParticipationFilter('multi_event');
      return;
    }
    setEventFilter(nextEvent);
    if (nextEvent !== 'all' && participationFilter === 'pass_only') {
      setParticipationFilter('all');
    }
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setEventFilter('all');
    setParticipationFilter('all');
    setDepartmentFilter('all');
    setTypeFilter('all');
    setStatusFilter('all');
    setPaymentFilter('all');
  };

  // Filtered registrations (defer search query so typing remains 60fps on large lists)
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const filteredRegistrations = useMemo(() => {
    return registrations.filter((r) => {
      // Search (includes name, UTR, code, email, institution, ID, department, course, mobile, team)
      const q = deferredSearchQuery.toLowerCase().trim();
      const qUtr = q.replace(/^utr\s*:?\s*/i, '').replace(/\s+/g, '');
      const cleanUtr = (r.transaction_id || '').toLowerCase().replace(/\s+/g, '');
      const matchSearch =
        !q ||
        r.full_name.toLowerCase().includes(q) ||
        r.registration_code.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.institution_name.toLowerCase().includes(q) ||
        r.student_id_number.toLowerCase().includes(q) ||
        (r.department || '').toLowerCase().includes(q) ||
        (r.course || '').toLowerCase().includes(q) ||
        (r.mobile || '').toLowerCase().includes(q) ||
        (r.transaction_id || '').toLowerCase().includes(q) ||
        (Boolean(qUtr) && cleanUtr.includes(qUtr)) ||
        (r.team_name || '').toLowerCase().includes(q);

      // Event (checks across Day 1, Day 2, Day 3 and primary event_id)
      const matchEvent = matchesEventFilter(r, eventFilter, events);

      // Participation Scope (Pass Only, Single Event, Multi-Event 2+, etc.)
      const matchParticipation = matchesParticipationFilter(r, participationFilter, events);

      // Department Filter
      const regDeptNorm = (r.department || '').trim().toLowerCase();
      const matchDepartment =
        departmentFilter === 'all' ||
        (departmentFilter === '__none__' ? regDeptNorm === '' : regDeptNorm === departmentFilter);

      // Type
      const matchType = typeFilter === 'all' || r.participant_type === typeFilter;

      // Status
      const matchStatus = statusFilter === 'all' || r.registration_status === statusFilter;

      // Payment Mode (Cash vs Online UPI)
      const regPaymentMethod = (r.payment_method || 'upi').toLowerCase();
      const matchPayment = paymentFilter === 'all' || regPaymentMethod === paymentFilter;

      return (
        matchSearch &&
        matchEvent &&
        matchParticipation &&
        matchDepartment &&
        matchType &&
        matchStatus &&
        matchPayment
      );
    });
  }, [
    registrations,
    events,
    deferredSearchQuery,
    eventFilter,
    participationFilter,
    departmentFilter,
    typeFilter,
    statusFilter,
    paymentFilter,
  ]);

  const isFiltered =
    statusFilter !== 'all' ||
    eventFilter !== 'all' ||
    participationFilter !== 'all' ||
    departmentFilter !== 'all' ||
    typeFilter !== 'all' ||
    paymentFilter !== 'all' ||
    searchQuery.trim() !== '';

  // Reset to page 1 whenever filters or search change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, eventFilter, participationFilter, departmentFilter, typeFilter, statusFilter, paymentFilter]);

  const totalFiltered = filteredRegistrations.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safePage - 1) * PAGE_SIZE;
  const endIndex = Math.min(startIndex + PAGE_SIZE, totalFiltered);

  const paginatedRegistrations = useMemo(
    () => filteredRegistrations.slice(startIndex, endIndex),
    [filteredRegistrations, startIndex, endIndex]
  );

  const visiblePageNumbers = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages: Array<number | 'ellipsis'> = [1];
    const left = Math.max(2, safePage - 1);
    const right = Math.min(totalPages - 1, safePage + 1);
    if (left > 2) pages.push('ellipsis');
    for (let p = left; p <= right; p++) pages.push(p);
    if (right < totalPages - 1) pages.push('ellipsis');
    pages.push(totalPages);
    return pages;
  }, [safePage, totalPages]);

  const handlePageChange = (nextPage: number) => {
    const target = Math.min(Math.max(1, nextPage), totalPages);
    setCurrentPage(target);
    tableTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const buildExportLabel = (exportAll = false) => {
    let label = 'all';
    if (!exportAll && isFiltered) {
      const parts: string[] = [];
      if (participationFilter !== 'all') {
        parts.push(participationFilter.replace(/_/g, '-'));
      }
      if (eventFilter !== 'all') {
        const ev = selectedEventObj;
        parts.push(ev ? ev.slug : 'event');
      }
      if (departmentFilter !== 'all') {
        parts.push(departmentFilter === '__none__' ? 'no-dept' : departmentFilter.replace(/[^a-z0-9]+/g, '-'));
      }
      if (paymentFilter !== 'all') {
        parts.push(paymentFilter === 'cash' ? 'cash' : 'upi');
      }
      if (statusFilter !== 'all') {
        parts.push(statusFilter);
      }
      if (typeFilter !== 'all') {
        parts.push(typeFilter);
      }
      label = parts.length > 0 ? parts.join('-') : 'filtered';
    }
    return label;
  };

  // Export CSV Handler (Exports filtered view or all records with full UTR/Cash & multi-day details)
  const handleExportCSV = (exportAll = false) => {
    const dataToExport = exportAll ? registrations : filteredRegistrations;
    const label = buildExportLabel(exportAll);
    const csvContent = registrationStore.exportRegistrationsToCSV(dataToExport);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `yunifest-2026-${label}-registrations-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Export filtered table directly as A4 Landscape PDF
  const handleExportPDF = (exportAll = false) => {
    const dataToExport = exportAll ? registrations : filteredRegistrations;
    const label = buildExportLabel(exportAll);
    const eventTitle = selectedEventObj ? selectedEventObj.name : 'Registrations Roster';
    const filterNotes: string[] = [];
    if (selectedEventObj) filterNotes.push(`Event: ${selectedEventObj.name}`);
    if (departmentFilter !== 'all') filterNotes.push(`Dept: ${departmentFilter}`);
    if (statusFilter !== 'all') filterNotes.push(`Status: ${statusFilter.toUpperCase()}`);
    if (paymentFilter !== 'all') filterNotes.push(`Payment: ${paymentFilter.toUpperCase()}`);
    if (searchQuery.trim()) filterNotes.push(`Search: "${searchQuery.trim()}"`);

    exportRegistrationsTableToPDF({
      records: dataToExport,
      events,
      title: `Admin Table — ${eventTitle}`,
      subtitle: filterNotes.length > 0 ? filterNotes.join('  |  ') : 'All Registrations',
      filename: `yunifest-2026-${label}-registrations-${new Date().toISOString().slice(0, 10)}.pdf`,
    });
  };

  const handlePurgeCache = () => {
    registrationStore.clearLocalCache();
    if (onRefresh) onRefresh();
  };

  const statusBadges: Record<RegistrationStatus, { bg: string; text: string; icon: React.ElementType }> = {
    confirmed: { bg: 'bg-emerald-50 border-emerald-300', text: 'text-emerald-800', icon: CheckCircle },
    pending: { bg: 'bg-amber-50 border-amber-300', text: 'text-amber-800', icon: Clock },
    waitlisted: { bg: 'bg-blue-50 border-blue-300', text: 'text-blue-800', icon: AlertCircle },
    rejected: { bg: 'bg-red-50 border-red-300', text: 'text-red-800', icon: XCircle },
  };

  return (
    <div className="bg-white border-[1.5px] border-slate-900 rounded-[32px] p-6 sm:p-8 shadow-solid-pop text-slate-950">
      
      {/* Top Controls Row 1: Search Input + Action Buttons */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-3">
        {/* Search */}
        <div className="relative w-full lg:max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, UTR, code, ID, department, team..."
            className="w-full h-10 pl-9 pr-8 rounded-xl bg-[#F6F7F9] border-[1.5px] border-slate-900 focus:border-[#2B59FF] text-xs text-slate-950 font-medium focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-900"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Right Action Buttons (never clipped or floating off-line) */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Purge Local Cache Button */}
          <button
            type="button"
            onClick={handlePurgeCache}
            className="inline-flex items-center justify-center gap-1 h-10 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono text-xs font-bold border border-slate-300 transition-colors whitespace-nowrap"
            title="Clear browser local cache and re-sync directly from Supabase"
          >
            <span>Purge Cache</span>
          </button>

          {/* Refresh Button */}
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-xl bg-white hover:bg-slate-100 text-slate-800 font-display font-bold text-xs border border-slate-300 transition-colors shadow-sm whitespace-nowrap"
              title="Sync records from Supabase"
            >
              <RefreshCw className="w-3.5 h-3.5 text-slate-600" />
              <span>Refresh</span>
            </button>
          )}

          {/* Send Confirmation Email to Confirmed + email_status IS NULL Users (30s Spaced Anti-Spam Queue) */}
          {onSendConfirmedEmails && (
            <button
              type="button"
              onClick={() => {
                const eligibleList = filteredRegistrations.filter(isConfirmationEmailPending);
                if (eligibleList.length === 0) {
                  window.alert('All confirmed registrations in the current view have already been emailed (email_status = sent).');
                  return;
                }
                if (
                  window.confirm(
                    `Send confirmation emails via EmailJS for ${eligibleList.length} confirmed user(s) with email_status = NULL?\n\n` +
                      `(Pending registrations are skipped.)`
                  )
                ) {
                  onSendConfirmedEmails(eligibleList);
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-display font-bold text-xs border border-slate-900 transition-colors shadow-sm whitespace-nowrap"
              title="Send EmailJS confirmation emails only to confirmed participants whose email_status is NULL"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>
                Email Unsent ({filteredRegistrations.filter(isConfirmationEmailPending).length})
              </span>
            </button>
          )}

          {/* Single Clean Export CSV Button */}
          <button
            type="button"
            onClick={() => handleExportCSV(false)}
            className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-xl bg-[#FEF08A] hover:bg-yellow-300 text-slate-950 font-display font-bold text-xs border border-slate-900 transition-colors shadow-sm whitespace-nowrap"
            title={isFiltered ? `Export only the ${filteredRegistrations.length} filtered records as CSV (with UTR numbers & Day 1-3 events)` : `Export all ${registrations.length} registrations as CSV (with UTR numbers & Day 1-3 events)`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV {isFiltered ? `(${filteredRegistrations.length})` : `(${registrations.length})`}</span>
          </button>

          {/* Direct PDF Table Export Button */}
          <button
            type="button"
            onClick={() => handleExportPDF(false)}
            disabled={filteredRegistrations.length === 0}
            className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-xl bg-slate-950 hover:bg-slate-800 disabled:opacity-50 text-[#CCFF00] font-display font-bold text-xs border border-slate-900 transition-colors shadow-sm whitespace-nowrap"
            title={isFiltered ? `Download PDF table for ${filteredRegistrations.length} filtered records` : `Download PDF table for all ${registrations.length} registrations`}
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Export PDF {isFiltered ? `(${filteredRegistrations.length})` : `(${registrations.length})`}</span>
          </button>
        </div>
      </div>

      {/* Top Controls Row 2: Equal-Width Symmetrical Filter Dropdowns */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 pb-3.5 mb-3 border-b border-slate-200">
        {/* Event Filter (matches across Day 1, Day 2 & Day 3) */}
        <select
          value={eventFilter}
          onChange={(e) => handleEventChange(e.target.value)}
          aria-label="Filter by event"
          className={`w-full h-10 px-3 rounded-xl border text-xs font-bold focus:outline-none truncate ${
            eventFilter !== 'all'
              ? 'bg-blue-50 border-[#2B59FF] text-[#2B59FF]'
              : 'bg-white border-slate-300 text-slate-800'
          }`}
        >
          <option value="all">All Events (All Days)</option>
          <optgroup label="Quick Event Groups">
            <option value="__pass_only__">Pass Only — No Event ({participationCounts.passOnly})</option>
            <option value="__multi_event__">Multi-Event — 2+ Days ({participationCounts.multiEvent})</option>
          </optgroup>
          {groupedEvents.day1.length > 0 && (
            <optgroup label="Day 1 Events">
              {groupedEvents.day1.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </optgroup>
          )}
          {groupedEvents.day2.length > 0 && (
            <optgroup label="Day 2 Events">
              {groupedEvents.day2.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </optgroup>
          )}
          {groupedEvents.day3.length > 0 && (
            <optgroup label="Day 3 Events">
              {groupedEvents.day3.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </optgroup>
          )}
          {groupedEvents.other.length > 0 && (
            <optgroup label="Other / General Events">
              {groupedEvents.other.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </optgroup>
          )}
        </select>

        {/* Participation Scope Filter (Pass Only vs Single vs Multi-Event) */}
        <select
          value={participationFilter}
          onChange={(e) => handleParticipationChange(e.target.value as ParticipationFilterMode)}
          aria-label="Filter by participation scope"
          className={`w-full h-10 px-3 rounded-xl border text-xs font-bold focus:outline-none truncate ${
            participationFilter !== 'all'
              ? 'bg-purple-50 border-purple-500 text-purple-900'
              : 'bg-white border-slate-300 text-slate-800'
          }`}
        >
          <option value="all">All Scopes ({participationCounts.total})</option>
          <option value="pass_only">Pass Only / No Event ({participationCounts.passOnly})</option>
          <option value="multi_event">Multi-Event / Multi-Day 2+ ({participationCounts.multiEvent})</option>
          <option value="2_events">2 Events / 2 Days ({participationCounts.twoEvents})</option>
          <option value="3_events">3 Events / All 3 Days ({participationCounts.threeEvents})</option>
          <option value="single_event">Single Event Only ({participationCounts.singleEvent})</option>
          <option value="any_event">Any Event Participant ({participationCounts.total - participationCounts.passOnly})</option>
        </select>

        {/* Type Filter */}
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          aria-label="Filter by participant type"
          className={`w-full h-10 px-3 rounded-xl border text-xs font-bold focus:outline-none truncate ${
            typeFilter !== 'all'
              ? 'bg-blue-50 border-[#2B59FF] text-[#2B59FF]'
              : 'bg-white border-slate-300 text-slate-800'
          }`}
        >
          <option value="all">All Types</option>
          <option value="ybn_student">YBN Students</option>
          <option value="outside_student">Visitors</option>
        </select>

        {/* Department Filter */}
        <select
          value={departmentFilter}
          onChange={(e) => setDepartmentFilter(e.target.value)}
          aria-label="Filter by department"
          className={`w-full h-10 px-3 rounded-xl border text-xs font-bold focus:outline-none truncate ${
            departmentFilter !== 'all'
              ? 'bg-blue-50 border-[#2B59FF] text-[#2B59FF]'
              : 'bg-white border-slate-300 text-slate-800'
          }`}
        >
          <option value="all">All Departments</option>
          {availableDepartments.map((dept) => (
            <option key={dept.key} value={dept.key}>
              {dept.label} ({dept.count})
            </option>
          ))}
          <option value="__none__">No Department (Visitors)</option>
        </select>

        {/* Status Filter */}
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by verification status"
          className={`w-full h-10 px-3 rounded-xl border text-xs font-bold focus:outline-none truncate ${
            statusFilter !== 'all'
              ? 'bg-blue-50 border-[#2B59FF] text-[#2B59FF]'
              : 'bg-white border-slate-300 text-slate-800'
          }`}
        >
          <option value="all">All Statuses</option>
          <option value="confirmed">Confirmed</option>
          <option value="pending">Pending</option>
          <option value="waitlisted">Waitlisted</option>
          <option value="rejected">Rejected</option>
        </select>

        {/* Payment Mode Filter (Online UPI vs Cash Payment) */}
        <select
          value={paymentFilter}
          onChange={(e) => setPaymentFilter(e.target.value as 'all' | 'cash' | 'upi')}
          aria-label="Filter by payment mode"
          className={`w-full h-10 px-3 rounded-xl border text-xs font-bold focus:outline-none truncate ${
            paymentFilter === 'cash'
              ? 'bg-emerald-50 border-emerald-500 text-emerald-900'
              : paymentFilter !== 'all'
              ? 'bg-blue-50 border-[#2B59FF] text-[#2B59FF]'
              : 'bg-white border-slate-300 text-slate-800'
          }`}
        >
          <option value="all">All Payments</option>
          <option value="cash">Cash Payment</option>
          <option value="upi">Online (UPI)</option>
        </select>
      </div>

      {/* Top Controls Row 3: One-Click Participation Preset Pills & Filter Reset */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 mr-1">
            Quick View:
          </span>
          <button
            type="button"
            onClick={() => handleParticipationChange('all')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border transition-colors ${
              participationFilter === 'all'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            All ({participationCounts.total})
          </button>
          <button
            type="button"
            onClick={() => handleParticipationChange('multi_event')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border transition-colors ${
              participationFilter === 'multi_event'
                ? 'bg-purple-700 text-white border-purple-900'
                : 'bg-purple-50 text-purple-800 border-purple-200 hover:bg-purple-100'
            }`}
          >
            Multi-Event 2+ ({participationCounts.multiEvent})
          </button>
          <button
            type="button"
            onClick={() => handleParticipationChange('single_event')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border transition-colors ${
              participationFilter === 'single_event'
                ? 'bg-[#2B59FF] text-white border-slate-900'
                : 'bg-blue-50 text-[#2B59FF] border-blue-200 hover:bg-blue-100'
            }`}
          >
            Single Event ({participationCounts.singleEvent})
          </button>
          <button
            type="button"
            onClick={() => handleParticipationChange('pass_only')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border transition-colors ${
              participationFilter === 'pass_only'
                ? 'bg-amber-500 text-slate-950 border-slate-900'
                : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
            }`}
          >
            Pass Only / No Event ({participationCounts.passOnly})
          </button>
        </div>

        {isFiltered && (
          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 transition-colors"
          >
            <X className="w-3 h-3" />
            <span>Reset Filters</span>
          </button>
        )}
      </div>

      {/* Counter bar & Event Alert */}
      <div
        ref={tableTopRef}
        className="flex flex-col sm:flex-row sm:items-center justify-between text-xs font-mono text-slate-500 mb-4 px-1 gap-2"
      >
        <span>
          Showing <strong>{totalFiltered === 0 ? 0 : startIndex + 1}–{endIndex}</strong> of{' '}
          <strong>{totalFiltered}</strong> matching ({registrations.length} total) • Page{' '}
          <strong>{safePage}</strong> of <strong>{totalPages}</strong> (20 rows/page)
        </span>
        <span>Click any row to view full participant profile</span>
      </div>

      {/* Quick Treasure Hunt Segregation Notice */}
      {(selectedEventObj?.slug === 'treasure-hunting' || eventFilter === 'evt-treasure-hunting') && (
        <div className="mb-4 p-3.5 rounded-2xl bg-[#FEF08A]/50 border border-slate-900 text-xs font-mono flex items-center justify-between">
          <span className="font-bold text-slate-900">
            TREASURE HUNTING: Filtered by 6 Teams Quota (5 members max per team). All records include UTR number in CSV export.
          </span>
          <span className="text-[11px] text-[#2B59FF] font-bold">
            Switch to "Treasure Hunt (6 Teams)" tab for visual team board →
          </span>
        </div>
      )}

      {/* Table Container */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[#F6F7F9] border-b border-slate-200 text-slate-600 font-mono text-[11px] uppercase tracking-wider">
              <th className="py-3 px-4">Ref Code</th>
              <th className="py-3 px-4">Participant</th>
              <th className="py-3 px-4">Event</th>
              <th className="py-3 px-4">Type</th>
              <th className="py-3 px-4">Fee &amp; Payment</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 font-sans">
            {paginatedRegistrations.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-slate-500 font-mono text-xs">
                  No registration records found in the database.
                </td>
              </tr>
            ) : (
              paginatedRegistrations.map((reg) => {
                const StatusIcon = statusBadges[reg.registration_status].icon;
                const evSummary = extractRegistrationEvents(reg, events);
                return (
                  <tr
                    key={reg.id}
                    onClick={() => onSelectRegistration(reg)}
                    className="hover:bg-slate-50 transition-colors cursor-pointer group"
                  >
                    {/* Code */}
                    <td className="py-3.5 px-4 font-mono font-bold text-[#2B59FF] whitespace-nowrap">
                      {reg.registration_code}
                    </td>

                    {/* Participant */}
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-950">{reg.full_name}</div>
                      <div className="font-mono text-[10px] text-slate-500">{reg.student_id_number}</div>
                      {reg.department && (
                        <div className="text-[10px] font-medium text-[#2B59FF] truncate max-w-[170px]" title={reg.department}>
                          {reg.department}
                        </div>
                      )}
                      <div className="text-[10px] text-slate-400 truncate max-w-[170px]">{reg.institution_name}</div>
                    </td>

                    {/* Event */}
                    <td className="py-3.5 px-4 max-w-[230px]" title={evSummary.summaryText}>
                      {evSummary.isPassOnly ? (
                        <div>
                          <span className="inline-block font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-300">
                            PASS ONLY • NO EVENT
                          </span>
                          <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                            YUNIFEST 3-Day Festival Pass
                          </div>
                        </div>
                      ) : evSummary.isMultiEvent ? (
                        <div className="space-y-1">
                          <span className="inline-block font-mono text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-300">
                            {evSummary.eventCount} Events • Multi-Day
                          </span>
                          <div className="space-y-0.5">
                            {evSummary.selectedEvents.map((ev) => (
                              <div key={`${reg.id}-${ev.day}`} className="text-[11px] leading-tight text-slate-900 font-semibold truncate">
                                <span className="font-mono text-[9px] text-slate-500 mr-1">{ev.dayLabel}:</span>
                                {ev.name}
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div>
                          <div className="font-bold text-slate-950 truncate">
                            {evSummary.selectedEvents[0]?.name || reg.event_name}
                          </div>
                          {evSummary.selectedEvents[0] && (
                            <span className="inline-block font-mono text-[9px] text-slate-500 uppercase mt-0.5">
                              {evSummary.selectedEvents[0].dayLabel} Event
                            </span>
                          )}
                        </div>
                      )}
                      {reg.team_name && (
                        <div className="text-[10px] text-[#2B59FF] font-mono truncate font-bold mt-1">
                          <span className="px-1.5 py-0.2 rounded bg-[#E0E7FF] border border-blue-200">
                            Team: {reg.team_name}
                          </span>
                        </div>
                      )}
                    </td>

                    {/* Participant Type */}
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {reg.participant_type === 'ybn_student' ? (
                        <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FEF08A] text-slate-950 border border-slate-900">
                          YBN
                        </span>
                      ) : (
                        <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E0E7FF] text-[#2B59FF] border border-blue-300">
                          VISITING
                        </span>
                      )}
                    </td>

                    {/* Fee & Payment */}
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-slate-950">
                          ₹{reg.amount_inr || (reg.participant_type === 'ybn_student' ? 399 : 499)}
                        </span>
                        {reg.payment_method === 'cash' ? (
                          <span className="font-mono text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-400">
                            CASH
                          </span>
                        ) : (
                          <span className="font-mono text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-300">
                            UPI
                          </span>
                        )}
                      </div>
                      <div
                        className="font-mono text-[10px] text-slate-500 truncate max-w-[140px]"
                        title={reg.payment_method === 'cash' ? 'Cash Counter (PIN Verified)' : (reg.transaction_id || 'Pending UTR')}
                      >
                        {reg.payment_method === 'cash'
                          ? (reg.payment_verified_by || 'Cash Counter Paid')
                          : (reg.transaction_id ? `UTR: ${reg.transaction_id}` : 'Pending UTR')}
                      </div>
                      <div className="font-mono text-[9px] text-slate-400">
                        {reg.payment_timestamp ? new Date(reg.payment_timestamp).toLocaleDateString('en-IN') : new Date(reg.created_at).toLocaleDateString('en-IN')}
                      </div>
                      {reg.payment_screenshot_url && (
                        <div className="mt-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const targetUrl = isGoogleDriveUrl(reg.payment_screenshot_url)
                                ? (getDriveViewUrl(reg.payment_screenshot_url) || reg.payment_screenshot_url)
                                : reg.payment_screenshot_url;
                              window.open(targetUrl, '_blank');
                            }}
                            className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-[#2B59FF] hover:text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2 py-0.5 rounded-md transition-colors"
                            title="View Payment Receipt in new tab"
                          >
                            <ExternalLink className="w-2.5 h-2.5" />
                            <span>Receipt ↗</span>
                          </button>
                        </div>
                      )}
                    </td>

                    {/* Status */}
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono font-bold border ${statusBadges[reg.registration_status].bg} ${statusBadges[reg.registration_status].text}`}>
                        <StatusIcon className="w-3 h-3" />
                        <span>{reg.registration_status.toUpperCase()}</span>
                      </span>
                      {reg.registration_status === 'confirmed' && (
                        <div className="mt-1">
                          {reg.email_status === 'sent' ? (
                            <span className="font-mono text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                              EMAIL: SENT
                            </span>
                          ) : (
                            <span className="font-mono text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                              EMAIL: PENDING
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Quick Actions */}
                    <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1.5">
                        <select
                          value={reg.registration_status}
                          onChange={(e) => onStatusUpdate(reg.id, e.target.value as RegistrationStatus)}
                          className="px-2 py-1 rounded-lg bg-white border border-slate-300 text-[10px] font-bold text-slate-800 focus:outline-none"
                        >
                          <option value="confirmed">Confirmed</option>
                          <option value="pending">Pending</option>
                          <option value="waitlisted">Waitlist</option>
                          <option value="rejected">Reject</option>
                        </select>

                        <button
                          type="button"
                          onClick={() => onSelectRegistration(reg)}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
                          title="Inspect Record"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        {onEditRegistration && (
                          <button
                            type="button"
                            onClick={() => onEditRegistration(reg)}
                            className="p-1.5 rounded-lg bg-[#FEF08A] hover:bg-yellow-300 text-slate-950 border border-slate-900/30 transition-colors"
                            title="Edit Registration Data / Events"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {onDeleteRegistration && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteRegistration(reg.id);
                            }}
                            className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 transition-colors"
                            title="Delete Record"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Bar (20 Rows Per Page) */}
      {totalFiltered > 0 && (
        <div className="mt-4 pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 font-mono text-xs">
          <div className="text-slate-600">
            Showing <strong className="text-slate-950">{startIndex + 1}–{endIndex}</strong> of{' '}
            <strong className="text-slate-950">{totalFiltered}</strong> rows{' '}
            <span className="ml-1 px-2 py-0.5 rounded-full bg-slate-100 border border-slate-300 text-[10px] font-bold text-slate-700">
              20 / page
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handlePageChange(safePage - 1)}
              disabled={safePage <= 1}
              className="inline-flex items-center gap-1 h-9 px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none font-bold text-slate-800 transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>

            <div className="flex items-center gap-1">
              {visiblePageNumbers.map((item, idx) =>
                item === 'ellipsis' ? (
                  <span key={`ellipsis-${idx}`} className="px-2 text-slate-400 select-none">
                    ...
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    onClick={() => handlePageChange(item)}
                    className={`min-w-[36px] h-9 px-2.5 rounded-xl border font-bold transition-colors ${
                      item === safePage
                        ? 'bg-slate-950 text-[#CCFF00] border-slate-950 shadow-sm'
                        : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {item}
                  </button>
                )
              )}
            </div>

            <button
              type="button"
              onClick={() => handlePageChange(safePage + 1)}
              disabled={safePage >= totalPages}
              className="inline-flex items-center gap-1 h-9 px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none font-bold text-slate-800 transition-colors"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

    </div>
  );
};
