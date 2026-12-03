import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { RegistrationRecord, EventItem, RegistrationStatus } from '../types/database';
import { registrationStore } from '../lib/registrationStore';
import { AdminNavbar } from '../components/admin/AdminNavbar';
import { StatsOverview } from '../components/admin/StatsOverview';
import { RegistrationTable } from '../components/admin/RegistrationTable';
import { RegistrationDetailModal } from '../components/admin/RegistrationDetailModal';
import { EventManagementTab } from '../components/admin/EventManagementTab';
import { LiveQRCodeModal } from '../components/admin/LiveQRCodeModal';
import { TreasureHuntTeamsView } from '../components/admin/TreasureHuntTeamsView';
import { GamingTeamsView } from '../components/admin/GamingTeamsView';
import { FoodStallTeamsView } from '../components/admin/FoodStallTeamsView';
import { sendRegistrationConfirmationEmail, subscribeEmailQueue, QueuedEmailItem } from '../lib/emailService';
import { Clock, CheckCircle, AlertCircle, Mail } from 'lucide-react';

export const AdminDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'registrations' | 'treasure-hunting' | 'gaming-tournament' | 'food-stalls' | 'events'>('registrations');
  const [registrations, setRegistrations] = useState<RegistrationRecord[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Modals & Email Queue Status
  const [selectedReg, setSelectedReg] = useState<RegistrationRecord | null>(null);
  const [isLiveQROpen, setIsLiveQROpen] = useState(false);
  const [emailQueue, setEmailQueue] = useState<QueuedEmailItem[]>([]);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    return subscribeEmailQueue(setEmailQueue);
  }, []);

  useEffect(() => {
    const hasPending = emailQueue.some((item) => item.status === 'queued' || item.status === 'sending');
    if (!hasPending) return;
    const interval = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [emailQueue]);

  // Auth Guard
  useEffect(() => {
    const auth = sessionStorage.getItem('yunifest_admin_auth');
    if (!auth) {
      navigate('/admin/login');
      return;
    }
    loadData();
  }, [navigate]);

  const loadData = async () => {
    setIsLoading(true);
    // Explicitly purge any legacy sample data or stale local cache
    const raw = localStorage.getItem('yunifest_registrations_v1');
    if (raw && (raw.includes('reg-sample-') || raw.includes('Aman Kumar Verma') || raw.includes('Priya Sundaram'))) {
      localStorage.removeItem('yunifest_registrations_v1');
    }

    const [regs, evts] = await Promise.all([
      registrationStore.getRegistrations(),
      registrationStore.getEvents(),
    ]);
    setRegistrations(regs);
    setEvents(evts);
    setIsLoading(false);
  };

  const handleStatusUpdate = async (regId: string, newStatus: RegistrationStatus) => {
    await registrationStore.updateRegistrationStatus(regId, newStatus);
    const updated = await registrationStore.getRegistrations();
    setRegistrations(updated);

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
      const updated = await registrationStore.getRegistrations();
      setRegistrations(updated);
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem('yunifest_admin_auth');
    navigate('/admin/login');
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
        {emailQueue.length > 0 && (
          <div className="mb-6 p-4 rounded-2xl bg-slate-950 text-white border-[1.5px] border-slate-900 shadow-solid-pop space-y-2 font-mono text-xs">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 font-bold text-[#CCFF00]">
                <Mail className="w-4 h-4" />
                <span>ANTI-BLOCK EMAIL QUEUE (30s SPACING ACTIVE)</span>
              </div>
              <span className="text-[11px] text-slate-300">
                Keep this tab open until scheduled emails finish sending
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {emailQueue.map((item) => {
                const secsLeft = Math.max(0, Math.ceil((item.scheduledAt - nowTick) / 1000));
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/10 border border-white/15"
                  >
                    <div className="min-w-0">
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
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-400 text-slate-950 font-black text-[10px] shrink-0"
                        title={item.message}
                      >
                        <AlertCircle className="w-3 h-3" />
                        <span>Failed</span>
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="py-24 text-center">
            <div className="w-8 h-8 border-2 border-slate-900 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <p className="text-slate-600 text-sm font-mono">Loading organizer dashboard...</p>
          </div>
        ) : (
          <>
            {activeTab === 'registrations' && (
              <div className="space-y-8 animate-fadeIn">
                <StatsOverview registrations={registrations} events={events} />
                <RegistrationTable
                  registrations={registrations}
                  events={events}
                  onSelectRegistration={(reg) => setSelectedReg(reg)}
                  onStatusUpdate={handleStatusUpdate}
                  onDeleteRegistration={handleDeleteRegistration}
                  onRefresh={loadData}
                />
              </div>
            )}

            {activeTab === 'treasure-hunting' && (
              <div className="animate-fadeIn">
                <TreasureHuntTeamsView
                  registrations={registrations}
                  onSelectRegistration={(reg) => setSelectedReg(reg)}
                  onStatusUpdate={handleStatusUpdate}
                  onRefresh={loadData}
                />
              </div>
            )}

            {activeTab === 'gaming-tournament' && (
              <div className="animate-fadeIn">
                <GamingTeamsView
                  registrations={registrations}
                  onSelectRegistration={(reg) => setSelectedReg(reg)}
                  onStatusUpdate={handleStatusUpdate}
                  onRefresh={loadData}
                />
              </div>
            )}

            {activeTab === 'food-stalls' && (
              <div className="animate-fadeIn">
                <FoodStallTeamsView
                  registrations={registrations}
                  onSelectRegistration={(reg) => setSelectedReg(reg)}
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
        onClose={() => setSelectedReg(null)}
        onStatusUpdate={handleStatusUpdate}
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
