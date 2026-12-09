import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { RegistrationRecord, EventItem, RegistrationStatus } from '../types/database';
import { registrationStore, RegistrationUpdateInput } from '../lib/registrationStore';
import { AdminNavbar } from '../components/admin/AdminNavbar';
import { StatsOverview } from '../components/admin/StatsOverview';
import { RegistrationTable } from '../components/admin/RegistrationTable';
import { RegistrationDetailModal } from '../components/admin/RegistrationDetailModal';
import { EventManagementTab } from '../components/admin/EventManagementTab';
import { LiveQRCodeModal } from '../components/admin/LiveQRCodeModal';
import { TreasureHuntTeamsView } from '../components/admin/TreasureHuntTeamsView';
import { GamingTeamsView } from '../components/admin/GamingTeamsView';
import { FoodStallTeamsView } from '../components/admin/FoodStallTeamsView';
import { EventExportSection } from '../components/admin/EventExportSection';
import { 
  sendRegistrationConfirmationEmail, 
  sendConfirmedRegistrationsBatch,
  isConfirmationEmailPending,
  clearFinishedEmailQueue,
  subscribeEmailQueue, 
  QueuedEmailItem 
} from '../lib/emailService';
import { Clock, CheckCircle, AlertCircle, Mail, Pencil, Search, RefreshCw } from 'lucide-react';

interface EmailQueueBannerProps {
  emailQueue: QueuedEmailItem[];
}

const EmailQueueBanner: React.FC<EmailQueueBannerProps> = ({ emailQueue }) => {
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const hasPending = emailQueue.some((item) => item.status === 'queued' || item.status === 'sending');
    if (!hasPending) return;
    const interval = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [emailQueue]);

  if (emailQueue.length === 0) return null;

  return (
    <div className="mb-6 p-4 rounded-2xl bg-slate-950 text-white border-[1.5px] border-slate-900 shadow-solid-pop space-y-2 font-mono text-xs">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 font-bold text-[#CCFF00]">
          <Mail className="w-4 h-4" />
          <span>EMAILJS CONFIRMATION STATUS</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[11px] text-slate-300">Live delivery progress</span>
          {emailQueue.some((i) => i.status === 'sent' || i.status === 'failed') && (
            <button
              type="button"
              onClick={clearFinishedEmailQueue}
              className="px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 text-white text-[10px] font-bold"
            >
              Clear Done
            </button>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
        <span>
          Sent:{' '}
          <strong className="text-emerald-300">
            {emailQueue.filter((i) => i.status === 'sent').length}
          </strong>
        </span>
        <span>
          Pending/Sending:{' '}
          <strong className="text-amber-300">
            {emailQueue.filter((i) => i.status !== 'sent' && i.status !== 'failed').length}
          </strong>
        </span>
        <span>
          Failed:{' '}
          <strong className="text-red-300">
            {emailQueue.filter((i) => i.status === 'failed').length}
          </strong>
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {emailQueue.map((item) => {
          const secsLeft = Math.max(0, Math.ceil((item.scheduledAt - nowTick) / 1000));
          return (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/10 border border-white/15"
            >
              <div className="min-w-0 flex-1">
                <div className="font-bold text-white truncate">{item.fullName}</div>
                <div className="text-[10px] text-slate-300 truncate">{item.email}</div>
              </div>
              {item.status === 'queued' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-black text-[10px] shrink-0">
                  <Clock className="w-3 h-3" />
                  <span>{secsLeft}s</span>
                </span>
              )}
              {item.status === 'sending' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-400 text-slate-950 font-black text-[10px] shrink-0">
                  Sending...
                </span>
              )}
              {item.status === 'sent' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-400 text-slate-950 font-black text-[10px] shrink-0">
                  <CheckCircle className="w-3 h-3" />
                  <span>Sent</span>
                </span>
              )}
              {item.status === 'failed' && (
                <>
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-400 text-slate-950 font-black text-[10px] shrink-0"
                    title={item.message}
                  >
                    <AlertCircle className="w-3 h-3" />
                    <span>Failed</span>
                  </span>
                  <div className="w-full text-[10px] text-red-200 bg-red-950/60 border border-red-400/30 rounded-lg px-2 py-1 break-words leading-snug">
                    {item.message || 'EmailJS request failed'}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const AdminDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'registrations' | 'treasure-hunting' | 'gaming-tournament' | 'food-stalls' | 'events'>('registrations');
  const [registrations, setRegistrations] = useState<RegistrationRecord[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncingRemaining, setIsSyncingRemaining] = useState(false);
  const [totalDbCount, setTotalDbCount] = useState<number | null>(null);
  const loadSeqRef = useRef(0);

  // Modals & Email Queue Status
  const [selectedReg, setSelectedReg] = useState<RegistrationRecord | null>(null);
  const [isModalEditMode, setIsModalEditMode] = useState(false);
  const [codeLookupInput, setCodeLookupInput] = useState('');
  const [codeLookupError, setCodeLookupError] = useState<string | null>(null);
  const [isLookingUpCode, setIsLookingUpCode] = useState(false);
  const [isLiveQROpen, setIsLiveQROpen] = useState(false);
  const [emailQueue, setEmailQueue] = useState<QueuedEmailItem[]>([]);

  useEffect(() => {
    return subscribeEmailQueue(setEmailQueue);
  }, []);

  // Refresh registration list automatically as queued confirmation emails finish sending
  useEffect(() => {
    const sentCodes = new Set(
      emailQueue.filter((item) => item.status === 'sent').map((item) => item.registrationCode)
    );
    if (sentCodes.size === 0) return;
    setRegistrations((prev) =>
      prev.map((reg) =>
        sentCodes.has(reg.registration_code) && reg.email_status !== 'sent'
          ? { ...reg, email_status: 'sent' }
          : reg
      )
    );
  }, [emailQueue]);

  const unsentConfirmedList = useMemo(
    () => registrations.filter(isConfirmationEmailPending),
    [registrations]
  );

  // Auth Guard
  useEffect(() => {
    const auth = sessionStorage.getItem('yunifest_admin_auth');
    if (!auth) {
      navigate('/admin/login');
      return;
    }
    loadData();
  }, [navigate]);

  const syncFromStore = () => {
    const cached = registrationStore.getCachedRegistrations();
    setRegistrations(cached);
    setTotalDbCount(cached.length);
  };

  const loadData = async () => {
    const seq = ++loadSeqRef.current;
    setIsLoading(true);
    setIsSyncingRemaining(false);
    // Explicitly purge any legacy sample data or stale local cache
    const raw = localStorage.getItem('yunifest_registrations_v1');
    if (raw && (raw.includes('reg-sample-') || raw.includes('Aman Kumar Verma') || raw.includes('Priya Sundaram'))) {
      localStorage.removeItem('yunifest_registrations_v1');
    }

    // Fetch events + first 20 rows immediately to keep initial load fast
    const [evts, firstPage] = await Promise.all([
      registrationStore.getEvents(),
      registrationStore.getRegistrationsPage(1, 20),
    ]);
    if (seq !== loadSeqRef.current) return;

    setEvents(evts);
    setRegistrations(firstPage.records);
    setTotalDbCount(firstPage.totalCount);
    setIsLoading(false);

    // Load remaining rows in the background so stats, search, exports, and pages 2+ work seamlessly
    if (firstPage.totalCount > firstPage.records.length) {
      setIsSyncingRemaining(true);
      try {
        const allRegs = await registrationStore.getRegistrations();
        if (seq !== loadSeqRef.current) return;
        setRegistrations(allRegs);
        setTotalDbCount(allRegs.length);
      } finally {
        if (seq === loadSeqRef.current) {
          setIsSyncingRemaining(false);
        }
      }
    }
  };

  const handleStatusUpdate = async (regId: string, newStatus: RegistrationStatus) => {
    await registrationStore.updateRegistrationStatus(regId, newStatus);
    const updated = registrationStore.getCachedRegistrations();
    setRegistrations(updated);
    if (!isSyncingRemaining) {
      setTotalDbCount(updated.length);
    }

    // Find the fully updated record (new code gets generated on 'confirmed')
    const updatedReg = updated.find(r => r.id === regId || r.registration_code === regId) ||
                       updated.find(r => r.id === selectedReg?.id);

    // Send confirmation email to participant when admin approves payment
    if (newStatus === 'confirmed' && updatedReg) {
      try {
        await sendRegistrationConfirmationEmail(updatedReg);
      } catch (mailErr) {
        console.warn('Post-approval email dispatch note:', mailErr);
      }
    }

    if (selectedReg && (selectedReg.id === regId || selectedReg.registration_code === regId)) {
      // Use the fully updated record so new registration_code is reflected in modal
      setSelectedReg(updatedReg || { ...selectedReg, registration_status: newStatus });
    }
  };


  const handleDeleteRegistration = async (regId: string) => {
    if (window.confirm("Are you sure you want to permanently delete this registration record?")) {
      // Optimistic UI update: instantly remove from state so the admin doesn't see a delay
      setRegistrations(prev => prev.filter(r => r.id !== regId && r.registration_code !== regId));
      if (selectedReg && (selectedReg.id === regId || selectedReg.registration_code === regId)) {
        setSelectedReg(null);
      }

      await registrationStore.deleteRegistration(regId);
      syncFromStore();
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem('yunifest_admin_auth');
    navigate('/admin/login');
  };

  const handleSaveRegistrationDetails = async (
    regIdOrCode: string,
    updates: RegistrationUpdateInput
  ): Promise<{ success: boolean; data?: RegistrationRecord; error?: string }> => {
    const res = await registrationStore.updateRegistrationDetails(regIdOrCode, updates);
    if (res.success) {
      const updatedList = registrationStore.getCachedRegistrations();
      setRegistrations(updatedList);
      if (!isSyncingRemaining) {
        setTotalDbCount(updatedList.length);
      }
      const refreshedMatch =
        updatedList.find(
          (r) => r.id === res.data?.id || r.registration_code === res.data?.registration_code
        ) || res.data;
      if (refreshedMatch) {
        setSelectedReg(refreshedMatch);
      }
    }
    return res;
  };

  const handleLookupAndEditByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawCode = codeLookupInput.trim();
    if (!rawCode) {
      setCodeLookupError('Please enter a Registration Code (e.g. YUNI-2026-XXXX).');
      return;
    }

    setIsLookingUpCode(true);
    setCodeLookupError(null);
    try {
      const norm = rawCode.toLowerCase();
      let match =
        registrations.find(
          (r) =>
            r.registration_code?.toLowerCase() === norm ||
            r.id.toLowerCase() === norm
        ) || null;

      if (!match) {
        match = await registrationStore.findRegistrationByCode(rawCode);
      }

      if (!match) {
        setCodeLookupError(`No registration found matching code "${rawCode}".`);
        return;
      }

      setIsModalEditMode(true);
      setSelectedReg(match);
    } finally {
      setIsLookingUpCode(false);
    }
  };


  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-950 flex flex-col">
      <AdminNavbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenLiveQR={() => setIsLiveQROpen(true)}
        onLogout={handleLogout}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <EmailQueueBanner emailQueue={emailQueue} />

        {isLoading ? (
          <div className="py-24 text-center">
            <div className="w-8 h-8 border-2 border-slate-900 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <p className="text-slate-600 text-sm font-mono">Loading organizer dashboard...</p>
          </div>
        ) : (
          <>
            {isSyncingRemaining && (
              <div className="mb-4 px-4 py-2.5 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-between gap-2 font-mono text-xs text-blue-900">
                <div className="flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#2B59FF]" />
                  <span>
                    Page 1 (20 rows) loaded. Syncing remaining {Math.max(0, (totalDbCount ?? 0) - registrations.length)} records in background...
                  </span>
                </div>
                <span className="font-bold">{registrations.length} / {totalDbCount ?? registrations.length}</span>
              </div>
            )}

            {unsentConfirmedList.length > 0 && (
              <div className="mb-6 p-4 rounded-2xl bg-[#FEF08A] border-[1.5px] border-slate-900 shadow-solid-pop flex flex-col sm:flex-row sm:items-center justify-between gap-3 font-mono text-xs text-slate-950">
                <div>
                  <span className="font-bold uppercase block">
                    {unsentConfirmedList.length} Confirmed Registration{unsentConfirmedList.length > 1 ? 's' : ''} Pending Confirmation Email
                  </span>
                  <span className="text-[11px] text-slate-700">
                    Matches records where <code>registration_status = confirmed</code> and <code>email_status IS NULL</code> (pending registrations are excluded).
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void sendConfirmedRegistrationsBatch(unsentConfirmedList);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-display font-bold text-xs border border-slate-900 transition-colors shadow-sm shrink-0"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Send All Unsent ({unsentConfirmedList.length})</span>
                </button>
              </div>
            )}

            {activeTab === 'registrations' && (
              <div className="space-y-8 animate-fadeIn">
                <StatsOverview registrations={registrations} events={events} />

                {/* Quick Lookup & Edit Registration by Code */}
                <div className="p-4 sm:p-5 rounded-[24px] bg-white border-[1.5px] border-slate-900 shadow-solid-pop space-y-2.5 font-mono text-xs text-slate-950">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="font-bold uppercase block flex items-center gap-1.5 text-[#2B59FF]">
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit Student Data &amp; Event Days by Registration Code</span>
                      </span>
                      <span className="text-[11px] text-slate-600 block mt-0.5">
                        Enter a student&apos;s Registration Code (e.g. YUNI-2026-XXXX) to update Day 1 / Day 2 / Day 3 events, team, department, or profile.
                      </span>
                    </div>

                    <form
                      onSubmit={handleLookupAndEditByCode}
                      className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto"
                    >
                      <div className="relative flex-1 sm:w-64">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={codeLookupInput}
                          onChange={(e) => {
                            setCodeLookupInput(e.target.value);
                            if (codeLookupError) setCodeLookupError(null);
                          }}
                          placeholder="e.g. YUNI-2026-ABCD"
                          aria-label="Registration Code to edit"
                          className="w-full h-10 pl-9 pr-3 rounded-xl border-[1.5px] border-slate-900 bg-[#F6F7F9] text-slate-950 text-xs font-mono font-bold uppercase focus:outline-none focus:border-[#2B59FF]"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={isLookingUpCode}
                        className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-slate-950 hover:bg-slate-800 disabled:opacity-60 text-[#CCFF00] font-display font-bold text-xs border border-slate-900 transition-colors shadow-sm shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>{isLookingUpCode ? 'Finding...' : 'Find & Edit'}</span>
                      </button>
                    </form>
                  </div>

                  {codeLookupError && (
                    <div className="flex items-center gap-1.5 text-[11px] text-red-700 bg-red-50 border border-red-300 rounded-xl px-3 py-2 font-bold">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{codeLookupError}</span>
                    </div>
                  )}
                </div>

                {/* Event-Wise Table Export (PDF & CSV) */}
                <EventExportSection
                  registrations={registrations}
                  events={events}
                />

                <RegistrationTable
                  registrations={registrations}
                  events={events}
                  onSelectRegistration={(reg) => {
                    setIsModalEditMode(false);
                    setSelectedReg(reg);
                  }}
                  onEditRegistration={(reg) => {
                    setIsModalEditMode(true);
                    setSelectedReg(reg);
                  }}
                  onStatusUpdate={handleStatusUpdate}
                  onDeleteRegistration={handleDeleteRegistration}
                  onSendConfirmedEmails={(records) => {
                    void sendConfirmedRegistrationsBatch(records);
                  }}
                  onRefresh={loadData}
                />
              </div>
            )}

            {activeTab === 'treasure-hunting' && (
              <div className="animate-fadeIn">
                <TreasureHuntTeamsView
                  registrations={registrations}
                  onSelectRegistration={(reg) => {
                    setIsModalEditMode(false);
                    setSelectedReg(reg);
                  }}
                  onStatusUpdate={handleStatusUpdate}
                  onRefresh={loadData}
                />
              </div>
            )}

            {activeTab === 'gaming-tournament' && (
              <div className="animate-fadeIn">
                <GamingTeamsView
                  registrations={registrations}
                  onSelectRegistration={(reg) => {
                    setIsModalEditMode(false);
                    setSelectedReg(reg);
                  }}
                  onStatusUpdate={handleStatusUpdate}
                  onRefresh={loadData}
                />
              </div>
            )}

            {activeTab === 'food-stalls' && (
              <div className="animate-fadeIn">
                <FoodStallTeamsView
                  registrations={registrations}
                  onSelectRegistration={(reg) => {
                    setIsModalEditMode(false);
                    setSelectedReg(reg);
                  }}
                  onStatusUpdate={handleStatusUpdate}
                  onRefresh={loadData}
                />
              </div>
            )}

            {activeTab === 'events' && (
              <div className="animate-fadeIn">
                <EventManagementTab
                  events={events}
                  onRefreshEvents={loadData}
                />
              </div>
            )}
          </>
        )}
      </main>

      {/* Detail Modal */}
      <RegistrationDetailModal
        registration={selectedReg}
        events={events}
        initialEditMode={isModalEditMode}
        onClose={() => {
          setSelectedReg(null);
          setIsModalEditMode(false);
        }}
        onStatusUpdate={handleStatusUpdate}
        onSaveDetails={handleSaveRegistrationDetails}
        onDelete={handleDeleteRegistration}
      />

      {/* Live QR Modal */}
      <LiveQRCodeModal
        isOpen={isLiveQROpen}
        onClose={() => setIsLiveQROpen(false)}
      />
    </div>
  );
};
