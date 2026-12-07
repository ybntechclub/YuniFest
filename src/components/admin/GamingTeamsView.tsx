import React, { useState } from 'react';
import { RegistrationRecord, RegistrationStatus } from '../../types/database';
import { registrationStore, GamingTeamSlot } from '../../lib/registrationStore';
import { Gamepad2, Download, CheckCircle, Clock, AlertCircle, XCircle, ExternalLink, Search } from 'lucide-react';

interface GamingTeamsViewProps {
  registrations: RegistrationRecord[];
  onSelectRegistration: (reg: RegistrationRecord) => void;
  onStatusUpdate: (regId: string, newStatus: RegistrationStatus) => void;
  onRefresh?: () => void;
}

export const GamingTeamsView: React.FC<GamingTeamsViewProps> = ({
  registrations,
  onSelectRegistration,
  onStatusUpdate,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeReceiptUrl, setActiveReceiptUrl] = useState<string | null>(null);

  const teamSlots: GamingTeamSlot[] = registrationStore.getGamingTeams(registrations);
  const totalMembers = teamSlots.reduce((acc, s) => acc + s.memberCount, 0);
  const fullSquads = teamSlots.filter(s => s.isFull);
  const openSquads = teamSlots.filter(s => !s.isFull);

  // Filter team slots if search is active
  const filteredSlots = teamSlots.filter(slot => {
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    if (slot.teamName?.toLowerCase().includes(term)) return true;
    if (slot.gameChoice?.toLowerCase().includes(term)) return true;
    const termUtr = term.replace(/^utr\s*:?\s*/i, '').replace(/\s+/g, '');
    return slot.members.some((m) => {
      const regDept = registrations.find(r => r.id === m.id || r.registration_code === m.code)?.department || '';
      const cleanUtr = (m.utr || '').toLowerCase().replace(/\s+/g, '');
      return (
        m.name.toLowerCase().includes(term) ||
        m.studentId.toLowerCase().includes(term) ||
        regDept.toLowerCase().includes(term) ||
        (m.utr && m.utr.toLowerCase().includes(term)) ||
        (Boolean(termUtr) && cleanUtr.includes(termUtr)) ||
        (m.gameIgn && m.gameIgn.toLowerCase().includes(term)) ||
        (m.gameId && m.gameId.toLowerCase().includes(term)) ||
        m.phone.includes(term)
      );
    });
  });

  const handleExportAllGaming = () => {
    const allGamingMembers = teamSlots.flatMap(s => s.members);
    const matchedRecords = registrations.filter(r => 
      allGamingMembers.some(m => m.id === r.id || m.code === r.registration_code)
    );
    const csvContent = registrationStore.exportRegistrationsToCSV(matchedRecords);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `yunifest-2026-esports-gaming-squads-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleExportSingleTeam = (slot: GamingTeamSlot) => {
    const matchedRecords = registrations.filter(r => 
      slot.members.some(m => m.id === r.id || m.code === r.registration_code)
    );
    const csvContent = registrationStore.exportRegistrationsToCSV(matchedRecords);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `yunifest-2026-squad-${slot.teamName.toLowerCase().replace(/\s+/g, '-')}-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const statusBadges: Record<RegistrationStatus, { bg: string; text: string; icon: React.ElementType }> = {
    confirmed: { bg: 'bg-emerald-50 border-emerald-300', text: 'text-emerald-800', icon: CheckCircle },
    pending: { bg: 'bg-amber-50 border-amber-300', text: 'text-amber-800', icon: Clock },
    waitlisted: { bg: 'bg-blue-50 border-blue-300', text: 'text-blue-800', icon: AlertCircle },
    rejected: { bg: 'bg-red-50 border-red-300', text: 'text-red-800', icon: XCircle },
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Top Banner & Overview */}
      <div className="p-6 sm:p-8 rounded-[32px] bg-[#E0E7FF] border-[1.5px] border-slate-900 shadow-solid-pop">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-slate-900 text-xs font-mono font-bold text-slate-900">
              <Gamepad2 className="w-3.5 h-3.5 text-[#2B59FF]" />
              <span>ESPORTS BATTLE ROYALE — SQUADS ROSTER (4 PLAYERS PER SQUAD)</span>
            </div>
            <h2 className="font-headline font-black text-2xl sm:text-3xl text-slate-950 uppercase tracking-tight">
              Gaming Esports Squads Segregated by Team Name
            </h2>
            <p className="font-display text-xs sm:text-sm text-slate-800 max-w-2xl leading-relaxed">
              Open squad tournament (BGMI &amp; Free Fire Max) with 4 members per team.{' '}
              <strong>Visiting college squads register all 4 players together (₹1,499 team pass)</strong>, while internal YBN students register individually (₹399 each) under their squad name.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleExportAllGaming}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-950 text-white font-display font-bold text-xs hover:bg-slate-800 transition-colors shadow-sm"
              title="Download all Gaming teams and members with IGN, UID, and UTR numbers"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export All Gaming Squads (CSV)</span>
            </button>
          </div>
        </div>

        {/* 4 Metric Summary Badges */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-6 border-t border-slate-900/15">
          <div className="p-4 rounded-2xl bg-white border border-slate-900/40">
            <span className="font-mono text-[10px] text-slate-600 uppercase font-bold block">Squads Formed</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="font-headline font-black text-2xl text-slate-950">{teamSlots.length}</span>
              <span className="font-mono text-xs font-bold text-slate-500">Squads</span>
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-white border border-slate-900/40">
            <span className="font-mono text-[10px] text-slate-600 uppercase font-bold block">Paid &amp; Registered Players</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="font-headline font-black text-2xl text-slate-950">{totalMembers}</span>
              <span className="font-mono text-xs font-bold text-slate-500">Players</span>
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-white border border-slate-900/40">
            <span className="font-mono text-[10px] text-slate-600 uppercase font-bold block">Full Squads (4/4)</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="font-headline font-black text-2xl text-emerald-600">{fullSquads.length}</span>
              <span className="font-mono text-xs font-bold text-slate-500">Ready</span>
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-white border border-slate-900/40">
            <span className="font-mono text-[10px] text-slate-600 uppercase font-bold block">Open Squads</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="font-headline font-black text-2xl text-[#2B59FF]">{openSquads.length}</span>
              <span className="font-mono text-xs font-bold text-slate-500">Recruiting</span>
            </div>
          </div>
        </div>
      </div>

      {/* Search Bar for Squads / Members */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Filter by squad name, player name, IGN, UID, student roll, or UTR number..."
          className="w-full pl-11 pr-4 py-3 rounded-2xl bg-white border-[1.5px] border-slate-900 text-xs sm:text-sm font-medium focus:outline-none focus:border-[#2B59FF] shadow-sm"
        />
      </div>

      {/* No squads notice */}
      {filteredSlots.length === 0 && (
        <div className="p-12 text-center bg-white rounded-3xl border border-slate-300">
          <Gamepad2 className="w-8 h-8 text-slate-400 mx-auto mb-2" />
          <h4 className="font-headline font-bold text-slate-800 text-base">No Esports Squads Match Search</h4>
          <p className="font-display text-xs text-slate-500 mt-1">
            Try adjusting your search query or refresh registrations.
          </p>
        </div>
      )}

      {/* Squads Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {filteredSlots.map((slot) => {
          const openSpots = Math.max(0, 4 - slot.memberCount);

          return (
            <div
              key={slot.slot}
              className="rounded-[28px] border-[1.5px] border-slate-900 bg-white p-6 sm:p-7 shadow-solid-pop flex flex-col justify-between transition-all ring-2 ring-slate-900/5"
            >
              <div>
                {/* Header */}
                <div className="flex items-center justify-between pb-4 border-b border-slate-200 mb-4">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-900 text-white">
                      SQUAD #{slot.slot}
                    </span>
                    <span className={`font-mono text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                      slot.isFull 
                        ? 'bg-red-50 text-red-700 border-red-300' 
                        : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                    }`}>
                      {slot.isFull ? 'SQUAD FULL (4/4)' : `${slot.memberCount}/4 PLAYERS`}
                    </span>
                    {slot.gameChoice && (
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200">
                        {slot.gameChoice}
                      </span>
                    )}
                    {slot.isVisitorBundle && (
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FEF08A] text-slate-950 border border-slate-900">
                        VISITOR TEAM (₹1,499)
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleExportSingleTeam(slot)}
                    className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-slate-700 hover:text-slate-950 underline"
                    title="Export this squad roster with UTRs and player credentials"
                  >
                    <Download className="w-3 h-3" />
                    <span>Export Squad</span>
                  </button>
                </div>

                {/* Team Name */}
                <div className="mb-4">
                  <span className="font-mono text-[10px] text-slate-500 uppercase font-bold block">Official Squad Name:</span>
                  <h3 className="font-headline font-black text-2xl text-slate-950 tracking-tight">
                    {slot.teamName}
                  </h3>
                </div>

                {/* Member Progress Bar / Visual Pips (4 Pips) */}
                <div className="mb-5 p-3 rounded-2xl bg-[#F6F7F9] border border-slate-200">
                  <div className="flex items-center justify-between text-[11px] font-mono font-bold text-slate-700 mb-2">
                    <span>Squad Lineup ({slot.memberCount} of 4 Spots)</span>
                    <span className="text-slate-500">{openSpots > 0 ? `${openSpots} spots open` : 'Squad roster full'}</span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {[0, 1, 2, 3].map((idx) => {
                      const member = slot.members[idx];
                      return (
                        <div
                          key={idx}
                          className={`h-2.5 rounded-full border border-slate-900 transition-colors ${
                            member ? 'bg-[#2B59FF]' : 'bg-white'
                          }`}
                          title={member ? `Player ${idx + 1}: ${member.name} (IGN: ${member.gameIgn})` : `Spot ${idx + 1}: Open`}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* Member Rows */}
                <div className="space-y-2 mb-4">
                  <span className="font-mono text-[10px] font-bold text-slate-500 uppercase block mb-1">
                    Registered Players ({slot.members.length}):
                  </span>
                  {slot.members.map((member, mIdx) => {
                    const badge = statusBadges[member.status] || statusBadges.pending;
                    const originalReg = registrations.find(r => r.id === member.id || r.registration_code === member.code);

                    return (
                      <div
                        key={`${member.id}-${mIdx}`}
                        className="p-3 rounded-xl bg-white border border-slate-200 hover:border-slate-900 transition-colors flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-[10px] font-bold px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 border border-slate-300">
                              {member.isCaptain ? '👑 CAPTAIN' : `#${mIdx + 1}`}
                            </span>
                            <span className="font-bold text-slate-950 font-display text-sm">
                              {member.name}
                            </span>
                            <span className="font-mono text-[10px] text-slate-500">
                              ({member.studentId || 'Verified'})
                            </span>
                          </div>

                          {/* Gamer Credentials */}
                          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-blue-900 bg-blue-50/80 px-2 py-0.5 rounded border border-blue-200">
                            <span>IGN: <strong className="text-[#2B59FF]">{member.gameIgn || 'N/A'}</strong></span>
                            <span>•</span>
                            <span>UID: <strong className="text-slate-950">{member.gameId || 'N/A'}</strong></span>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-600">
                            <span>
                              {member.isVisitorBundle && !member.isCaptain
                                ? 'Fee: Included in ₹1,499 Team Pass'
                                : `Fee: ₹${member.amount}`}
                            </span>
                            <span className="text-slate-900 font-bold bg-[#FEF08A] px-1.5 py-0.2 rounded border border-slate-900/30">
                              UTR: {member.utr || 'Pending'}
                            </span>
                            {member.phone && <span>Ph: {member.phone}</span>}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                          {member.isVisitorBundle && !member.isCaptain ? (
                            <span className={`text-[10px] font-mono font-bold px-2 py-1 rounded-lg border ${badge.bg} ${badge.text}`}>
                              Team Bundle ({member.status === 'confirmed' ? 'Verified' : member.status})
                            </span>
                          ) : (
                            <>
                              {/* Receipt button if uploaded */}
                              {member.receiptUrl && (
                                <button
                                  type="button"
                                  onClick={() => setActiveReceiptUrl(member.receiptUrl!)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 text-[#2B59FF] border border-blue-200 text-[10px] font-mono font-bold hover:bg-blue-100 transition-colors"
                                  title="View payment receipt screenshot"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  <span>Receipt</span>
                                </button>
                              )}

                              {/* Status selector */}
                              <select
                                value={member.status}
                                onChange={(e) => onStatusUpdate(member.id, e.target.value as RegistrationStatus)}
                                className={`text-[10px] font-mono font-bold px-2 py-1 rounded-lg border focus:outline-none cursor-pointer ${badge.bg} ${badge.text}`}
                              >
                                <option value="confirmed">Verified</option>
                                <option value="pending">Pending</option>
                                <option value="rejected">Rejected</option>
                              </select>

                              {/* View Full Profile */}
                              {originalReg && (
                                <button
                                  type="button"
                                  onClick={() => onSelectRegistration(originalReg)}
                                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[10px] font-mono font-bold border border-slate-300 transition-colors"
                                  title="View complete registration modal"
                                >
                                  View
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {/* Empty Member Placeholders in this squad */}
                  {Array.from({ length: openSpots }).map((_, emptyIdx) => (
                    <div
                      key={`empty-${emptyIdx}`}
                      className="p-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 text-slate-400 font-mono text-[11px] flex items-center justify-between"
                    >
                      <span>Spot #{slot.memberCount + emptyIdx + 1}: Open for teammate</span>
                      <span className="text-[10px] italic">Teammate must register with squad name "{slot.teamName}" &amp; pay</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Card Footer */}
              <div className="pt-3 border-t border-slate-200 font-mono text-[11px] text-slate-500 flex items-center justify-between">
                <span>Pass Access: Dec 10 (Day 1)</span>
                <span className="font-bold text-slate-950">
                  {slot.memberCount} / 4 Registered &amp; Paid
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Receipt Modal */}
      {activeReceiptUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="relative bg-white rounded-3xl border-[2px] border-slate-900 p-6 max-w-lg w-full shadow-solid-pop text-center space-y-4">
            <h3 className="font-headline font-bold text-lg text-slate-950 uppercase">
              Payment Receipt Screenshot
            </h3>
            <div className="max-h-[60vh] overflow-y-auto rounded-xl border border-slate-200 p-2 bg-slate-50 flex justify-center">
              <img
                src={activeReceiptUrl}
                alt="Payment Receipt"
                className="max-w-full h-auto object-contain rounded-lg"
              />
            </div>
            <button
              type="button"
              onClick={() => setActiveReceiptUrl(null)}
              className="btn-voltage text-xs py-2.5 px-6 w-full"
            >
              Close Receipt
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
