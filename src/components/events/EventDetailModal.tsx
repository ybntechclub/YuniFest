import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EventItem } from '../../types/database';
import { OFFICIAL_COORDINATORS } from '../../data/coordinators';
import { X, Calendar, Clock, MapPin, Users, ArrowRight, CheckCircle2, Phone, Compass, Gamepad2, HelpCircle } from 'lucide-react';
import { registrationStore, TreasureTeamSlot, GamingTeamSlot, QuizTeamSlot } from '../../lib/registrationStore';

interface EventDetailModalProps {
  event: EventItem | null;
  onClose: () => void;
}

export const EventDetailModal: React.FC<EventDetailModalProps> = ({ event, onClose }) => {
  const [treasureSlots, setTreasureSlots] = useState<TreasureTeamSlot[]>([]);
  const [gamingSlots, setGamingSlots] = useState<GamingTeamSlot[]>([]);
  const [quizSlots, setQuizSlots] = useState<QuizTeamSlot[]>([]);

  useEffect(() => {
    if (event?.slug === 'treasure-hunting') {
      setTreasureSlots(registrationStore.getTreasureHuntingTeams());
      registrationStore.getRegistrations().then(regs => {
        setTreasureSlots(registrationStore.getTreasureHuntingTeams(regs));
      });
    } else if (event?.slug === 'gaming-tournament') {
      setGamingSlots(registrationStore.getGamingTeams());
      registrationStore.getRegistrations().then(regs => {
        setGamingSlots(registrationStore.getGamingTeams(regs));
      });
    } else if (event?.slug === 'quiz-competition') {
      setQuizSlots(registrationStore.getQuizTeams());
      registrationStore.getRegistrations().then(regs => {
        setQuizSlots(registrationStore.getQuizTeams(regs));
      });
    }
  }, [event]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (event) {
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [event, onClose]);

  if (!event) return null;

  return (
    <div
      data-lenis-prevent="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-sm animate-fadeIn overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-event-title"
      onClick={onClose}
    >
      <div 
        data-lenis-prevent="true"
        onClick={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        className="relative w-full max-w-2xl max-h-[90vh] bg-white border-[1.5px] border-slate-900 rounded-[32px] shadow-solid-pop-lg overflow-hidden animate-scaleUp text-slate-950 flex flex-col"
      >
        
        {/* Modal Top Header (Fixed at top) */}
        <div className="p-6 sm:p-8 bg-[#F6F7F9] border-b-[1.5px] border-slate-900/10 relative shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-6 right-6 p-2 rounded-full bg-white text-slate-700 hover:text-slate-950 border-[1.5px] border-slate-900 shadow-sm focus:outline-none hover:bg-slate-100 transition-colors"
            aria-label="Close event details modal"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white text-[#2B59FF] border border-blue-200">
              {event.category.toUpperCase()}
            </span>
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white text-slate-700 border border-slate-300">
              {event.event_day === 'tbd' ? 'Day To Be Announced' : event.event_day.replace('_', ' ').toUpperCase()}
            </span>
            {event.eligible_participant_types === 'all' ? (
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#E0E7FF] text-[#2B59FF] border border-blue-300">
                Open to All Colleges
              </span>
            ) : (
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#FEF08A] text-slate-950 border border-slate-900">
                YBN Students Only
              </span>
            )}
          </div>

          <h2 id="modal-event-title" className="font-headline font-black text-2xl sm:text-3xl text-slate-950 uppercase tracking-tight">
            {event.name}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-2 leading-relaxed font-display">
            {event.description}
          </p>
        </div>

        {/* Content Body (Smooth, Isolated Inner Scroll) */}
        <div 
          data-lenis-prevent="true"
          className="p-6 sm:p-8 space-y-6 flex-1 overflow-y-auto overscroll-contain"
        >
          
          {/* Key Quick Facts */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-[#F6F7F9] border border-slate-300 text-xs font-mono">
            <div>
              <span className="text-slate-500 block mb-0.5">Timing:</span>
              <span className="font-bold text-slate-950">{event.timing_display}</span>
            </div>
            <div>
              <span className="text-slate-500 block mb-0.5">Venue:</span>
              <span className="font-bold text-slate-950">{event.venue}</span>
            </div>
            <div>
              <span className="text-slate-500 block mb-0.5">Capacity:</span>
              <span className="font-bold text-[#2B59FF]">
                {event.slug === 'treasure-hunting' 
                  ? '6 Teams (5 members each)' 
                  : event.slug === 'quiz-competition'
                  ? '10 Teams (5 members each)'
                  : event.slug === 'gaming-tournament'
                  ? '4 Players/Squad (Visitor Team: ₹1,499)'
                  : event.slug === 'food-fest-flea-market'
                  ? '1 Stall / Dept (5 members)'
                  : event.capacity 
                  ? `${event.capacity} ${event.capacity_unit}` 
                  : 'Open Admission'}
              </span>
            </div>
          </div>

          {/* Coordinators Contact Details */}
          {(() => {
            const matchedCoord = OFFICIAL_COORDINATORS.find(
              (c) =>
                c.studentCoordinator.toLowerCase().includes(event.student_coordinator.toLowerCase()) ||
                event.student_coordinator.toLowerCase().includes(c.studentCoordinator.toLowerCase())
            );

            return (
              <div className="p-5 rounded-2xl bg-white border-[1.5px] border-slate-900 shadow-sm space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <h3 className="font-headline font-bold text-xs uppercase tracking-wider text-slate-900">
                    Event Coordinators &amp; Leadership
                  </h3>
                  <span className="font-mono text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-300">
                    VERIFIED DESK
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono">
                  {/* Student Coordinator */}
                  <div className="p-3 rounded-xl bg-[#F6F7F9] border border-slate-200 space-y-1.5">
                    <span className="text-slate-500 text-[10px] block font-bold uppercase tracking-wider">
                      Student Coordinator:
                    </span>
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-bold text-slate-950 text-sm">{event.student_coordinator}</span>
                      {matchedCoord?.studentPhone && (
                        <a
                          href={`tel:${matchedCoord.studentPhone.replace(/\s+/g, '')}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#E0E7FF] border border-blue-300 text-[11px] font-bold text-[#2B59FF] hover:bg-[#2B59FF] hover:text-white transition-all shadow-sm"
                          title={`Call ${event.student_coordinator}`}
                        >
                          <Phone className="w-2.5 h-2.5 text-[#2B59FF] group-hover:text-white" />
                          <span>{matchedCoord.studentPhone}</span>
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Faculty Coordinator */}
                  <div className="p-3 rounded-xl bg-[#F6F7F9] border border-slate-200 space-y-1.5">
                    <span className="text-slate-500 text-[10px] block font-bold uppercase tracking-wider">
                      Faculty In-Charge:
                    </span>
                    <span className="font-bold text-slate-950 text-sm block">
                      {event.faculty_coordinator || matchedCoord?.facultyCoordinator || 'Department Faculty'}
                    </span>
                  </div>
                </div>

                {/* Team Members / Crew */}
                {matchedCoord?.crewMembers && matchedCoord.crewMembers.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-2 text-xs font-mono">
                    <span className="text-slate-600 font-bold text-[11px]">Event Members / Crew:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {matchedCoord.crewMembers.map((m, mIdx) => (
                        <span
                          key={mIdx}
                          className="px-2.5 py-0.5 rounded-md bg-[#FEF08A] border border-slate-900 text-slate-950 text-[11px] font-bold"
                        >
                          {m}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Departmental Food Stall Special Guidelines Box */}
          {event.slug === 'food-fest-flea-market' && (
            <div className="p-5 rounded-2xl bg-[#FEF08A]/40 border-[1.5px] border-slate-900 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-base">🍴</span>
                  <span className="font-headline font-bold text-xs uppercase tracking-wider text-slate-950">
                    Food Stall Departmental Guidelines
                  </span>
                </div>
                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-white border border-slate-900 text-slate-950">
                  ₹399 / MEMBER PASS
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs font-mono">
                <div className="p-3 rounded-xl bg-white border border-slate-300">
                  <span className="text-slate-500 block text-[10px] font-bold">TOTAL STALLS:</span>
                  <strong className="text-slate-950 block mt-0.5">1 per Department</strong>
                  <span className="text-[10px] text-slate-500">Strictly 1 stall quota</span>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-300">
                  <span className="text-slate-500 block text-[10px] font-bold">TEAM SIZE:</span>
                  <strong className="text-slate-950 block mt-0.5">Only 5 Members</strong>
                  <span className="text-[10px] text-slate-500">Per food stall team</span>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-300">
                  <span className="text-slate-500 block text-[10px] font-bold">ENTRY PASS FEE:</span>
                  <strong className="text-[#2B59FF] block mt-0.5">₹399 / Member</strong>
                  <span className="text-[10px] text-slate-500">All 5 pay ₹399 pass fee</span>
                </div>
              </div>
            </div>
          )}

          {/* Live 6 Team Slots (For Treasure Hunting) */}
          {event.slug === 'treasure-hunting' && (
            <div className="p-5 rounded-2xl bg-[#FEF08A]/40 border-[1.5px] border-slate-900 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Compass className="w-4 h-4 text-[#2B59FF]" />
                  <span className="font-headline font-bold text-xs uppercase tracking-wider text-slate-950">
                    Live 6 Team Slots (5 Members Each)
                  </span>
                </div>
                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-white border border-slate-900">
                  {treasureSlots.filter(s => s.teamName !== null).length} / 6 TEAMS FORMED
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {treasureSlots.map(slot => (
                  <div
                    key={slot.slot}
                    className={`p-3 rounded-xl border text-xs font-mono flex items-center justify-between ${
                      slot.teamName ? 'bg-white border-slate-900 shadow-sm' : 'bg-white/60 border-dashed border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="px-1.5 py-0.2 rounded bg-slate-900 text-white text-[10px] font-bold">
                          #{slot.slot}
                        </span>
                        <strong className="text-slate-950 font-bold">
                          {slot.teamName ? slot.teamName : `Open Slot #${slot.slot}`}
                        </strong>
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                        {slot.isFull ? '0 spots left' : `${5 - slot.memberCount} spots open`}
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      slot.isFull
                        ? 'bg-red-100 text-red-700'
                        : slot.teamName
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}>
                      {slot.isFull ? 'FULL' : slot.teamName ? `${slot.memberCount}/5` : 'AVAILABLE'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Live Gaming Squads (For Gaming Tournament) */}
          {event.slug === 'gaming-tournament' && (
            <div className="p-5 rounded-2xl bg-[#E0E7FF]/40 border-[1.5px] border-slate-900 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Gamepad2 className="w-4 h-4 text-[#2B59FF]" />
                  <span className="font-headline font-bold text-xs uppercase tracking-wider text-slate-950">
                    Live Esports Squads (4 Players Each)
                  </span>
                </div>
                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-white border border-slate-900">
                  {gamingSlots.length} SQUADS FORMED
                </span>
              </div>

              {gamingSlots.length === 0 ? (
                <p className="text-xs font-mono text-slate-500 italic p-3 bg-white/60 rounded-xl border border-dashed border-slate-300">
                  No squads formed yet. Register your pass and found the first squad!
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto">
                  {gamingSlots.map(slot => (
                    <div
                      key={slot.slot}
                      className={`p-3 rounded-xl border text-xs font-mono flex items-center justify-between bg-white border-slate-900 shadow-sm`}
                    >
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="px-1.5 py-0.2 rounded bg-slate-900 text-white text-[10px] font-bold">
                            #{slot.slot}
                          </span>
                          <strong className="text-slate-950 font-bold truncate max-w-[120px]">
                            {slot.teamName}
                          </strong>
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                          {slot.gameChoice || 'Battle Royale'} • {slot.members[0]?.name ? `Captain: ${slot.members[0].name} • ` : ''}{slot.isFull ? '0 spots left' : `${4 - slot.memberCount} spots open`}
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        slot.isFull
                          ? 'bg-red-100 text-red-700'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}>
                        {slot.isFull ? 'FULL (4/4)' : `${slot.memberCount}/4`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Live 10 Team Slots (For Buzzer Round Quiz) */}
          {event.slug === 'quiz-competition' && (
            <div className="p-5 rounded-2xl bg-[#FEF08A]/40 border-[1.5px] border-slate-900 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <HelpCircle className="w-4 h-4 text-[#2B59FF]" />
                  <span className="font-headline font-bold text-xs uppercase tracking-wider text-slate-950">
                    Current Affairs Quiz • 10 Team Slots (5 Members Each)
                  </span>
                </div>
                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-white border border-slate-900">
                  {quizSlots.filter(s => s.teamName !== null).length} / 10 TEAMS FORMED
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-white border border-slate-300 font-mono text-[11px] flex flex-wrap items-center justify-between gap-2">
                <span><strong>Topic:</strong> <span className="text-[#2B59FF] font-bold">Current Affairs</span></span>
                <span><strong>Eligibility:</strong> YBN Students &amp; Visitors</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto p-0.5">
                {quizSlots.map(slot => (
                  <div
                    key={slot.slot}
                    className={`p-3 rounded-xl border text-xs font-mono flex items-center justify-between ${
                      slot.teamName ? 'bg-white border-slate-900 shadow-sm' : 'bg-white/60 border-dashed border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="px-1.5 py-0.2 rounded bg-slate-900 text-white text-[10px] font-bold">
                          #{slot.slot}
                        </span>
                        <strong className="text-slate-950 font-bold">
                          {slot.teamName ? slot.teamName : `Open Slot #${slot.slot}`}
                        </strong>
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                        {slot.isFull ? '0 spots left' : `${5 - slot.memberCount} spots open`}
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      slot.isFull
                        ? 'bg-red-100 text-red-700'
                        : slot.teamName
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}>
                      {slot.isFull ? 'FULL' : slot.teamName ? `${slot.memberCount}/5` : 'AVAILABLE'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Rules & Guidelines */}
          {event.rules && event.rules.length > 0 && (
            <div className="space-y-3">
              <h3 className="font-headline font-bold text-sm uppercase tracking-wider text-slate-950">
                Official Rules &amp; Evaluation Criteria
              </h3>
              <ul className="space-y-2 text-xs sm:text-sm text-slate-700 font-display">
                {event.rules.map((rule, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#2B59FF] shrink-0 mt-0.5" />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

        </div>

        {/* Modal Footer (Fixed at bottom) */}
        <div className="p-6 bg-[#F6F7F9] border-t-[1.5px] border-slate-900/10 flex items-center justify-between gap-4 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-display font-bold uppercase tracking-wider text-slate-600 hover:text-slate-950"
          >
            Close
          </button>

          <Link
            to={`/register?event=${event.slug}`}
            onClick={onClose}
            className="btn-voltage inline-flex items-center gap-2 text-xs py-2.5 px-6"
          >
            <span>REGISTER FOR THIS EVENT</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

      </div>
    </div>
  );
};
