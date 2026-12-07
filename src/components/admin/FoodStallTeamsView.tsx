import React, { useState } from 'react';
import { RegistrationRecord, RegistrationStatus } from '../../types/database';
import { registrationStore, FoodStallSlot } from '../../lib/registrationStore';
import { Users, Download, CheckCircle, Clock, AlertCircle, XCircle, ExternalLink, Shield, Utensils, Search } from 'lucide-react';

interface FoodStallTeamsViewProps {
  registrations: RegistrationRecord[];
  onSelectRegistration: (reg: RegistrationRecord) => void;
  onStatusUpdate: (regId: string, newStatus: RegistrationStatus) => void;
  onRefresh?: () => void;
}

export const FoodStallTeamsView: React.FC<FoodStallTeamsViewProps> = ({
  registrations,
  onSelectRegistration,
  onStatusUpdate,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeReceiptUrl, setActiveReceiptUrl] = useState<string | null>(null);

  const stallSlots: FoodStallSlot[] = registrationStore.getFoodStallTeams(registrations);
  const totalStalls = stallSlots.length;
  const totalMembers = stallSlots.reduce((acc, s) => acc + s.memberCount, 0);

  // Filter stall slots if search is active
  const filteredSlots = stallSlots.filter(slot => {
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    if (slot.departmentName?.toLowerCase().includes(term)) return true;
    if (slot.stallConcept?.toLowerCase().includes(term)) return true;
    const termUtr = term.replace(/^utr\s*:?\s*/i, '').replace(/\s+/g, '');
    return slot.members.some((m) => {
      const cleanUtr = (m.utr || '').toLowerCase().replace(/\s+/g, '');
      return (
        m.name.toLowerCase().includes(term) ||
        m.studentId.toLowerCase().includes(term) ||
        (m.department && m.department.toLowerCase().includes(term)) ||
        (m.utr && m.utr.toLowerCase().includes(term)) ||
        (Boolean(termUtr) && cleanUtr.includes(termUtr)) ||
        m.phone.includes(term)
      );
    });
  });

  const handleExportAllStalls = () => {
    const allStallMembers = stallSlots.flatMap(s => s.members);
    const matchedRecords = registrations.filter(r => 
      allStallMembers.some(m => m.id === r.id || m.code === r.registration_code)
    );
    const csvContent = registrationStore.exportRegistrationsToCSV(matchedRecords);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `yunifest-2026-department-food-stalls-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleExportSingleStall = (slot: FoodStallSlot) => {
    const matchedRecords = registrations.filter(r => 
      slot.members.some(m => m.id === r.id || m.code === r.registration_code)
    );
    const csvContent = registrationStore.exportRegistrationsToCSV(matchedRecords);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const cleanName = slot.departmentName.replace(/[^a-zA-Z0-9_-]/g, '_');
    link.setAttribute('download', `food-stall-${cleanName}-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="p-6 sm:p-7 rounded-3xl bg-white border-[1.5px] border-slate-900 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FEF08A] border border-slate-900 text-slate-950 font-mono text-xs font-bold uppercase mb-2">
            <Utensils className="w-3.5 h-3.5 text-amber-700" />
            <span>DAY 1 // DEPARTMENTAL FOOD STALLS</span>
          </div>
          <h2 className="font-headline font-black text-2xl sm:text-3xl text-slate-950 uppercase tracking-tight">
            Food Fest Department Stalls (5 Members • ₹399/person)
          </h2>
          <p className="font-display text-xs sm:text-sm text-slate-600 mt-1 max-w-2xl leading-relaxed">
            Strictly 1 food stall per university department. Every member pays their individual ₹399 pass fee and registers under their official Department Name.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportAllStalls}
          className="btn-voltage inline-flex items-center gap-2 text-xs py-2.5 px-5 shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>EXPORT ALL STALLS (CSV)</span>
        </button>
      </div>

      {/* KPI Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white border-[1.5px] border-slate-900 font-mono shadow-sm">
          <span className="text-slate-500 text-[10px] uppercase font-bold block">ACTIVE DEPT STALLS:</span>
          <span className="font-headline font-black text-2xl text-slate-950 block mt-0.5">{totalStalls} Stalls</span>
          <span className="text-[10px] text-slate-500">1 stall per department</span>
        </div>

        <div className="p-4 rounded-2xl bg-white border-[1.5px] border-slate-900 font-mono shadow-sm">
          <span className="text-slate-500 text-[10px] uppercase font-bold block">REGISTERED MEMBERS:</span>
          <span className="font-headline font-black text-2xl text-[#2B59FF] block mt-0.5">{totalMembers} Members</span>
          <span className="text-[10px] text-slate-500">5 members per stall team</span>
        </div>

        <div className="p-4 rounded-2xl bg-white border-[1.5px] border-slate-900 font-mono shadow-sm">
          <span className="text-slate-500 text-[10px] uppercase font-bold block">PER MEMBER FEE:</span>
          <span className="font-headline font-black text-2xl text-emerald-700 block mt-0.5">₹399</span>
          <span className="text-[10px] text-slate-500">Regular college pass fee</span>
        </div>

        <div className="p-4 rounded-2xl bg-white border-[1.5px] border-slate-900 font-mono shadow-sm">
          <span className="text-slate-500 text-[10px] uppercase font-bold block">COMPLETED (5/5):</span>
          <span className="font-headline font-black text-2xl text-slate-950 block mt-0.5">
            {stallSlots.filter(s => s.isFull).length} Stalls
          </span>
          <span className="text-[10px] text-slate-500">Full 5-member rosters</span>
        </div>
      </div>

      {/* Search Input Bar */}
      <div className="relative">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search by department name, stall concept, member name, roll number, or UTR..."
          className="w-full pl-11 pr-4 py-3 rounded-2xl bg-white border-[1.5px] border-slate-900 focus:border-[#2B59FF] text-xs sm:text-sm font-bold text-slate-950 focus:outline-none shadow-sm"
        />
      </div>

      {/* Department Stall Cards */}
      {filteredSlots.length === 0 ? (
        <div className="p-12 text-center rounded-3xl bg-white border-[1.5px] border-slate-900 text-slate-500 font-mono text-xs">
          No food stalls registered yet. Registrations will appear here when students register with Day 1 Food Fest under their Department Name.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {filteredSlots.map((slot) => {
            const openSpots = Math.max(0, 5 - slot.memberCount);

            return (
              <div
                key={slot.slot}
                className="rounded-3xl border-[1.5px] border-slate-900 bg-white p-6 shadow-sm flex flex-col justify-between space-y-4"
              >
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-900 text-white">
                        STALL #{slot.slot}
                      </span>
                      <span className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded border ${
                        slot.isFull
                          ? 'bg-red-50 text-red-700 border-red-300'
                          : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      }`}>
                        {slot.isFull ? 'FULL (5/5)' : `${slot.memberCount}/5 (${openSpots} spots open)`}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleExportSingleStall(slot)}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 font-mono text-[10px] font-bold transition-colors"
                      title="Export this department stall"
                    >
                      <Download className="w-3 h-3" />
                      <span>Export CSV</span>
                    </button>
                  </div>

                  <div className="mt-3">
                    <h3 className="font-headline font-bold text-lg text-slate-950 truncate" title={slot.departmentName}>
                      {slot.departmentName}
                    </h3>
                    {slot.stallConcept && (
                      <p className="font-mono text-xs text-amber-900 bg-amber-50 p-2 rounded-lg border border-amber-200 mt-1.5">
                        <strong>Concept / Theme:</strong> {slot.stallConcept}
                      </p>
                    )}
                  </div>

                  {/* 5 Member Roster */}
                  <div className="mt-4 space-y-2">
                    <span className="font-mono text-[10px] text-slate-500 uppercase font-bold block">
                      STALL TEAM ROSTER ({slot.memberCount}/5):
                    </span>

                    {slot.members.map((m, idx) => {
                      const parentReg = registrations.find(r => r.id === m.id || r.registration_code === m.code);
                      const isConfirmed = m.status === 'confirmed';

                      return (
                        <div
                          key={m.id}
                          className="p-3 rounded-xl bg-[#F6F7F9] border border-slate-300 font-mono text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-bold text-slate-500">#{idx + 1}</span>
                              <strong className="text-slate-950 font-bold truncate">{m.name}</strong>
                              {m.isLead && (
                                <span className="px-1.5 py-0.2 rounded bg-amber-200 text-amber-950 text-[9px] font-bold">
                                  LEAD
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-600 truncate">
                              Roll: <span className="text-slate-900 font-bold">{m.studentId}</span> • Phone: {m.phone}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">
                              UTR: <span className="text-[#2B59FF] font-bold">{m.utr || 'Pending'}</span> • Fee: ₹{m.amount}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                            {m.receiptUrl && (
                              <button
                                type="button"
                                onClick={() => setActiveReceiptUrl(m.receiptUrl!)}
                                className="p-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 hover:text-slate-950"
                                title="View payment receipt"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {parentReg && (
                              <button
                                type="button"
                                onClick={() => onSelectRegistration(parentReg)}
                                className="px-2.5 py-1 rounded-lg bg-slate-950 text-white font-bold text-[10px] hover:bg-[#2B59FF] transition-colors"
                              >
                                Review
                              </button>
                            )}

                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              isConfirmed ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                            }`}>
                              {isConfirmed ? 'Paid' : 'Pending'}
                            </span>
                          </div>
                        </div>
                      );
                    })}

                    {/* Open slots place-holders */}
                    {Array.from({ length: openSpots }).map((_, emptyIdx) => (
                      <div
                        key={emptyIdx}
                        className="p-2.5 rounded-xl border border-dashed border-slate-300 bg-white/60 font-mono text-[11px] text-slate-400 flex items-center justify-between"
                      >
                        <span>Spot #{slot.memberCount + emptyIdx + 1} Open (Waiting for Department Teammate)</span>
                        <span className="text-[10px] font-bold text-amber-700">₹399 Pass</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Payment Receipt Modal Preview */}
      {activeReceiptUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn"
          onClick={() => setActiveReceiptUrl(null)}
        >
          <div
            className="relative max-w-xl w-full bg-white rounded-3xl p-6 border-[1.5px] border-slate-900 shadow-solid-pop space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="font-headline font-bold text-base text-slate-950 uppercase">
                Payment Receipt Proof
              </h3>
              <button
                type="button"
                onClick={() => setActiveReceiptUrl(null)}
                className="p-1 rounded-full text-slate-500 hover:text-slate-950"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>
            <div className="rounded-2xl overflow-hidden border border-slate-300 bg-slate-50 max-h-[70vh] flex items-center justify-center">
              <img
                src={activeReceiptUrl}
                alt="Payment proof screenshot"
                className="max-h-[65vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
