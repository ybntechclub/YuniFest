import React, { useState, useMemo } from 'react';
import { RegistrationRecord, EventItem, RegistrationStatus, ParticipantType } from '../../types/database';
import { registrationStore } from '../../lib/registrationStore';
import { 
  Search, Download, Filter, Eye, CheckCircle, Clock, 
  XCircle, AlertCircle, ArrowUpDown, ChevronRight,
  ExternalLink, FileText, RefreshCw, Trash2, Mail
} from 'lucide-react';
import { isGoogleDriveUrl, getDriveViewUrl } from '../../lib/driveUpload';
import { isConfirmationEmailPending } from '../../lib/emailService';

interface RegistrationTableProps {
  registrations: RegistrationRecord[];
  events: EventItem[];
  onSelectRegistration: (reg: RegistrationRecord) => void;
  onStatusUpdate: (regId: string, status: RegistrationStatus) => void;
  onDeleteRegistration?: (regId: string) => void;
  onSendConfirmedEmails?: (records: RegistrationRecord[]) => void;
  onRefresh?: () => void;
}

export const RegistrationTable: React.FC<RegistrationTableProps> = ({
  registrations,
  events,
  onSelectRegistration,
  onStatusUpdate,
  onDeleteRegistration,
  onSendConfirmedEmails,
  onRefresh,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [eventFilter, setEventFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'cash' | 'upi'>('all');

  // Filtered registrations
  const filteredRegistrations = useMemo(() => {
    return registrations.filter((r) => {
      // Search
      const q = searchQuery.toLowerCase().trim();
      const matchSearch =
        !q ||
        r.full_name.toLowerCase().includes(q) ||
        r.registration_code.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.institution_name.toLowerCase().includes(q) ||
        r.student_id_number.toLowerCase().includes(q) ||
        (r.transaction_id || '').toLowerCase().includes(q);

      // Event
      const matchEvent = eventFilter === 'all' || r.event_id === eventFilter;

      // Type
      const matchType = typeFilter === 'all' || r.participant_type === typeFilter;

      // Status
      const matchStatus = statusFilter === 'all' || r.registration_status === statusFilter;

      // Payment Mode (Cash vs Online UPI)
      const regPaymentMethod = (r.payment_method || 'upi').toLowerCase();
      const matchPayment = paymentFilter === 'all' || regPaymentMethod === paymentFilter;

      return matchSearch && matchEvent && matchType && matchStatus && matchPayment;
    });
  }, [registrations, searchQuery, eventFilter, typeFilter, statusFilter, paymentFilter]);

  const isFiltered =
    statusFilter !== 'all' ||
    eventFilter !== 'all' ||
    typeFilter !== 'all' ||
    paymentFilter !== 'all' ||
    searchQuery.trim() !== '';

  // Export CSV Handler (Exports filtered view or all records with full UTR/Cash details)
  const handleExportCSV = (exportAll = false) => {
    const dataToExport = exportAll ? registrations : filteredRegistrations;
    let label = 'all';
    if (!exportAll && isFiltered) {
      if (paymentFilter !== 'all') {
        label = paymentFilter === 'cash' ? 'cash-payments' : 'online-upi';
      } else if (statusFilter !== 'all') {
        label = statusFilter;
      } else if (eventFilter !== 'all') {
        const ev = events.find(e => e.id === eventFilter);
        label = ev ? ev.slug : 'event';
      } else if (typeFilter !== 'all') {
        label = typeFilter;
      } else {
        label = 'filtered';
      }
    }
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
      
      {/* Top Controls: Search and All Action Buttons strictly in 1 single horizontal row */}
      <div className="flex items-center gap-2 overflow-x-auto pb-3 mb-6 border-b border-slate-200 flex-nowrap w-full">
        
        {/* Search */}
        <div className="relative min-w-[190px] sm:min-w-[220px] max-w-xs shrink-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search participant, code, email..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F6F7F9] border-[1.5px] border-slate-900 focus:border-[#2B59FF] text-xs text-slate-950 font-medium focus:outline-none"
          />
        </div>

        {/* Event Filter */}
        <select
          value={eventFilter}
          onChange={(e) => setEventFilter(e.target.value)}
          className="px-2.5 py-2 rounded-xl bg-white border border-slate-300 text-xs text-slate-800 font-bold focus:outline-none max-w-[130px] sm:max-w-[150px] truncate shrink-0"
        >
          <option value="all">All Events</option>
          {events.map((e) => (
            <option key={e.id} value={e.id}>{e.name}</option>
          ))}
        </select>

        {/* Type Filter */}
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-2.5 py-2 rounded-xl bg-white border border-slate-300 text-xs text-slate-800 font-bold focus:outline-none shrink-0"
        >
          <option value="all">All Participants</option>
          <option value="ybn_student">YBN Students</option>
          <option value="outside_student">Visitors</option>
        </select>

        {/* Status Filter */}
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-2.5 py-2 rounded-xl bg-white border border-slate-300 text-xs text-slate-800 font-bold focus:outline-none shrink-0"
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
          className={`px-2.5 py-2 rounded-xl border text-xs font-bold focus:outline-none shrink-0 ${
            paymentFilter === 'cash'
              ? 'bg-emerald-50 border-emerald-500 text-emerald-900'
              : 'bg-white border-slate-300 text-slate-800'
          }`}
        >
          <option value="all">All Payments</option>
          <option value="cash">Cash Payment</option>
          <option value="upi">Online (UPI)</option>
        </select>

        {/* Purge Local Cache Button */}
        <button
          type="button"
          onClick={handlePurgeCache}
          className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono text-xs font-bold border border-slate-300 transition-colors whitespace-nowrap shrink-0"
          title="Clear browser local cache and re-sync directly from Supabase"
        >
          <span>Purge Cache</span>
        </button>

        {/* Refresh Button */}
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-800 font-display font-bold text-xs border border-slate-300 transition-colors shadow-sm whitespace-nowrap shrink-0"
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
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-display font-bold text-xs border border-slate-900 transition-colors shadow-sm whitespace-nowrap shrink-0"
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
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FEF08A] hover:bg-yellow-300 text-slate-950 font-display font-bold text-xs border border-slate-900 transition-colors shadow-sm whitespace-nowrap shrink-0"
          title={isFiltered ? `Export only the ${filteredRegistrations.length} filtered records as CSV (with UTR numbers)` : `Export all ${registrations.length} registrations as CSV (with UTR numbers)`}
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export CSV {isFiltered ? `(${filteredRegistrations.length})` : `(${registrations.length})`}</span>
        </button>
      </div>

      {/* Counter bar & Event Alert */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between text-xs font-mono text-slate-500 mb-4 px-1 gap-2">
        <span>Showing <strong>{filteredRegistrations.length}</strong> of <strong>{registrations.length}</strong> records</span>
        <span>Click any row to view full participant profile</span>
      </div>

      {/* Quick Treasure Hunt Segregation Notice */}
      {eventFilter === 'evt-treasure-hunting' && (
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
            {filteredRegistrations.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-slate-500 font-mono text-xs">
                  No registration records found in the database.
                </td>
              </tr>
            ) : (
              filteredRegistrations.map((reg) => {
                const StatusIcon = statusBadges[reg.registration_status].icon;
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
                      <div className="text-[10px] text-slate-400 truncate max-w-[150px]">{reg.institution_name}</div>
                    </td>

                    {/* Event */}
                    <td className="py-3.5 px-4 max-w-[180px]">
                      <div className="font-bold text-slate-950 truncate">{reg.event_name}</div>
                      {reg.team_name && (
                        <div className="text-[10px] text-[#2B59FF] font-mono truncate font-bold mt-0.5">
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

    </div>
  );
};
