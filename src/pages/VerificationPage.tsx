import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck, Lock, Eye, EyeOff, AlertCircle, CheckCircle2, Clock, XCircle,
  Search, Volume2, VolumeX, QrCode, Users, Phone, Building2, Calendar,
  RotateCcw, ArrowLeft, CreditCard, ScanLine, Zap, ShieldAlert, ExternalLink,
  Download, RefreshCw, ChevronLeft, ChevronRight
} from 'lucide-react';
import { QrScannerViewport } from '../components/verification/QrScannerViewport';
import { registrationStore } from '../lib/registrationStore';
import { isSupabaseConfigured } from '../lib/supabase';
import { triggerScanFeedback } from '../lib/scanFeedback';
import { FestivalCheckInDay, PassCheckInEntry, RegistrationRecord } from '../types/database';

type ScanVerdict = 'valid' | 'duplicate' | 'pending' | 'rejected' | 'not_found';

interface ScanOutcome {
  verdict: ScanVerdict;
  title: string;
  subtitle: string;
  scannedCode: string;
  matchedBy: 'code' | 'reference' | null;
  record: RegistrationRecord | null;
  existingCheckIn?: PassCheckInEntry;
  checkedInJustNow?: boolean;
  scannedAt: string;
}

interface ScanHistoryEntry {
  id: string;
  code: string;
  name: string;
  verdict: ScanVerdict;
  time: string;
  outcome: ScanOutcome;
}

const GATE_PRESETS = [
  'Main Gate 1',
  'Main Gate 2',
  'Auditorium Hall C',
  'Main Amphitheatre',
  'Exhibition Gallery',
  'Registration Desk',
];

const DAY_META: Record<FestivalCheckInDay, { label: string; dateLabel: string; theme: string }> = {
  day_1: { label: 'Day 1', dateLabel: 'Dec 10', theme: 'Tech & Innovation' },
  day_2: { label: 'Day 2', dateLabel: 'Dec 11', theme: 'Cultural Showcase' },
  day_3: { label: 'Day 3', dateLabel: 'Dec 12', theme: 'Runway & DJ Night' },
};

function detectDefaultFestivalDay(): FestivalCheckInDay {
  const now = new Date();
  const month = now.getMonth() + 1; // 1-based
  const day = now.getDate();
  if (month === 12 && day === 11) return 'day_2';
  if (month === 12 && day === 12) return 'day_3';
  return 'day_1';
}

function resolveDayNames(record: RegistrationRecord) {
  const eventData = record.event_specific_data || {};
  const topDay = record.selected_events_by_day || {};
  const innerDay = eventData.selectedEventsByDay || {};
  const fallbackName = (record.event_name || '').toLowerCase();

  const day1 = topDay.day_1?.name || innerDay.day_1?.name || (
    fallbackName.includes('gaming') ? 'Gaming Tournament (Free Fire & BGMI)' :
    fallbackName.includes('face') ? 'Face Painting & Tattoo Making' :
    fallbackName.includes('model') ? 'Model Representation' :
    fallbackName.includes('poster') ? 'Poster Making' :
    fallbackName.includes('sketch') ? 'Live Sketch Competition' :
    fallbackName.includes('craft') ? 'Creative Craft Workshop' :
    fallbackName.includes('food') ? 'Food Fest & Flea Market' :
    (fallbackName.includes('quiz') || fallbackName.includes('buzzer')) ? 'Buzzer Round Quiz' :
    'General Visitor / Campus Access'
  );

  const day2 = topDay.day_2?.name || innerDay.day_2?.name || (
    fallbackName.includes('dance') ? 'Dance Competition' :
    fallbackName.includes('singing') ? 'Singing Competition' :
    fallbackName.includes('treasure') ? 'Treasure Hunting' :
    fallbackName.includes('reel') ? 'Reel Competition' :
    fallbackName.includes('mimicry') || fallbackName.includes('stand-up') ? 'Mimicry & Stand-up Comedy' :
    'General Visitor / Campus Access'
  );

  const day3 = topDay.day_3?.name || innerDay.day_3?.name || (
    fallbackName.includes('ramp') ? 'Ramp Walk / Fashion Show' :
    'Grand Runway & EDM DJ Concert'
  );

  return { day1, day2, day3 };
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

function getLatestCheckInEntry(record: RegistrationRecord): PassCheckInEntry | null {
  const checkIns = record.event_specific_data?.checkIns as
    | Partial<Record<FestivalCheckInDay, PassCheckInEntry>>
    | undefined;
  if (!checkIns) return null;

  let latest: PassCheckInEntry | null = null;
  let latestMs = -1;

  for (const dk of ['day_1', 'day_2', 'day_3'] as FestivalCheckInDay[]) {
    const entry = checkIns[dk];
    if (!entry) continue;
    const ms = entry.checkedInAt ? new Date(entry.checkedInAt).getTime() : 0;
    if (!latest || ms >= latestMs) {
      latest = { ...entry, day: entry.day || dk };
      latestMs = Number.isFinite(ms) ? ms : 0;
    }
  }
  return latest;
}

export const VerificationPage: React.FC = () => {
  // Check existing admin or verification session unlock
  const hasAdminSession = Boolean(sessionStorage.getItem('yunifest_admin_auth'));
  const [isUnlocked, setIsUnlocked] = useState<boolean>(() => {
    return Boolean(
      sessionStorage.getItem('yunifest_admin_auth') ||
      sessionStorage.getItem('yunifest_verification_auth')
    );
  });

  // Unlock form states
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [gateName, setGateName] = useState<string>(() => {
    return sessionStorage.getItem('yunifest_verification_gate') || 'Main Gate 1';
  });

  // Scanner & Check-In Controls
  const [selectedDay, setSelectedDay] = useState<FestivalCheckInDay>(() => detectDefaultFestivalDay());
  const [autoCheckIn, setAutoCheckIn] = useState<boolean>(true);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [manualQuery, setManualQuery] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [isMutatingCheckIn, setIsMutatingCheckIn] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Live stats & scan output
  const [allRegistrations, setAllRegistrations] = useState<RegistrationRecord[]>([]);
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);
  const [history, setHistory] = useState<ScanHistoryEntry[]>([]);

  // Verified & Admitted Candidates list controls (bottom directory)
  const [verifiedScope, setVerifiedScope] = useState<'selected_day' | 'all_days'>('selected_day');
  const [verifiedSearch, setVerifiedSearch] = useState('');
  const [verifiedGateFilter, setVerifiedGateFilter] = useState('all');
  const [verifiedPage, setVerifiedPage] = useState(1);
  const [isRefreshingList, setIsRefreshingList] = useState(false);

  const VERIFIED_PAGE_SIZE = 25;

  const upsertRegistrationInState = useCallback((updatedRecord: RegistrationRecord) => {
    setAllRegistrations((prev) => {
      const idx = prev.findIndex((r) => r.id === updatedRecord.id);
      if (idx !== -1) {
        const next = [...prev];
        next[idx] = updatedRecord;
        return next;
      }
      return [updatedRecord, ...prev];
    });
  }, []);

  const verifierLabel = useMemo(() => {
    try {
      const adminRaw = sessionStorage.getItem('yunifest_admin_auth');
      if (adminRaw) {
        const parsed = JSON.parse(adminRaw);
        return parsed.email || 'Admin Desk';
      }
    } catch {
      // ignore
    }
    return `Tech Gate (${gateName})`;
  }, [gateName]);

  const loadStatsSnapshot = useCallback(async (withSpinner = false) => {
    if (withSpinner) setIsRefreshingList(true);
    try {
      await registrationStore.getEvents();
      const regs = await registrationStore.getRegistrations();
      setAllRegistrations(regs);
    } finally {
      if (withSpinner) setIsRefreshingList(false);
    }
  }, []);

  useEffect(() => {
    if (isUnlocked) {
      loadStatsSnapshot();
    }
  }, [isUnlocked, loadStatsSnapshot]);

  useEffect(() => {
    setVerifiedPage(1);
  }, [selectedDay, verifiedScope, verifiedSearch, verifiedGateFilter]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    if (!pinInput.trim()) {
      setPinError('Please enter the Technical / Gate Verification PIN.');
      return;
    }
    if (!registrationStore.isVerificationPinConfigured()) {
      setPinError('Verification PIN is not configured in environment variables.');
      return;
    }
    if (!registrationStore.verifyVerificationPin(pinInput)) {
      setPinError('Invalid Verification PIN. Contact the Technical & Registration Head.');
      return;
    }
    sessionStorage.setItem(
      'yunifest_verification_auth',
      JSON.stringify({ unlockedAt: new Date().toISOString(), gate: gateName })
    );
    sessionStorage.setItem('yunifest_verification_gate', gateName);
    setPinInput('');
    setIsUnlocked(true);
  };

  const handleGateChange = (val: string) => {
    setGateName(val);
    sessionStorage.setItem('yunifest_verification_gate', val);
  };

  const handleLock = () => {
    sessionStorage.removeItem('yunifest_verification_auth');
    setIsUnlocked(false);
    setOutcome(null);
  };

  const pushHistory = (entryOutcome: ScanOutcome) => {
    const entry: ScanHistoryEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      code: entryOutcome.record?.registration_code || entryOutcome.scannedCode || 'UNKNOWN',
      name: entryOutcome.record?.full_name || 'Unrecognized Code',
      verdict: entryOutcome.verdict,
      time: entryOutcome.scannedAt,
      outcome: entryOutcome,
    };
    setHistory((prev) => [entry, ...prev].slice(0, 12));
  };

  const processLookup = async (rawQuery: string, isManualSearch: boolean) => {
    const clean = (rawQuery || '').trim();
    if (!clean) return;

    setIsVerifying(true);
    setToastMsg(null);

    try {
      const res = await registrationStore.verifyPassLookup(clean, {
        allowReferenceFallback: isManualSearch,
      });

      const nowIso = new Date().toISOString();

      if (!res.record) {
        const nextOutcome: ScanOutcome = {
          verdict: 'not_found',
          title: 'INVALID OR NOT FOUND',
          subtitle: res.error
            ? `Lookup error: ${res.error}`
            : `No pass matched "${res.extractedCode || clean}". Verify code or check if it was an older PENDING screenshot after approval.`,
          scannedCode: res.extractedCode || clean,
          matchedBy: null,
          record: null,
          scannedAt: nowIso,
        };
        setOutcome(nextOutcome);
        pushHistory(nextOutcome);
        triggerScanFeedback('error', isMuted);
        return;
      }

      const record = res.record;
      const status = record.registration_status;
      const isPendingCode = String(record.registration_code || '').startsWith('PENDING-');

      if (status === 'rejected') {
        const nextOutcome: ScanOutcome = {
          verdict: 'rejected',
          title: 'PASS REJECTED — ENTRY DENIED',
          subtitle: 'This registration was marked rejected by the organizing committee.',
          scannedCode: res.extractedCode || clean,
          matchedBy: res.matchedBy,
          record,
          scannedAt: nowIso,
        };
        setOutcome(nextOutcome);
        pushHistory(nextOutcome);
        triggerScanFeedback('error', isMuted);
        return;
      }

      if (status !== 'confirmed' || isPendingCode) {
        const nextOutcome: ScanOutcome = {
          verdict: 'pending',
          title: 'PAYMENT VERIFICATION PENDING',
          subtitle: 'UTR / payment proof has not been confirmed by accounts yet. Ask participant to visit the Verification / Accounts Desk.',
          scannedCode: res.extractedCode || clean,
          matchedBy: res.matchedBy,
          record,
          scannedAt: nowIso,
        };
        setOutcome(nextOutcome);
        pushHistory(nextOutcome);
        triggerScanFeedback('warning', isMuted);
        return;
      }

      // Confirmed pass: check Day-Wise Check-In status
      const checkIns = (record.event_specific_data?.checkIns || {}) as Partial<Record<FestivalCheckInDay, PassCheckInEntry>>;
      const existingToday = checkIns[selectedDay];

      if (existingToday) {
        upsertRegistrationInState(record);
        const nextOutcome: ScanOutcome = {
          verdict: 'duplicate',
          title: `ALREADY CHECKED IN (${DAY_META[selectedDay].label.toUpperCase()})`,
          subtitle: `Entered earlier at ${formatTime(existingToday.checkedInAt)} via ${existingToday.gate}. Confirm physical ID to rule out screenshot sharing.`,
          scannedCode: res.extractedCode || clean,
          matchedBy: res.matchedBy,
          record,
          existingCheckIn: existingToday,
          scannedAt: nowIso,
        };
        setOutcome(nextOutcome);
        pushHistory(nextOutcome);
        triggerScanFeedback('duplicate', isMuted);
        return;
      }

      // Fresh valid confirmed pass for today!
      if (autoCheckIn) {
        const markRes = await registrationStore.markPassDayCheckIn(
          record.id,
          selectedDay,
          gateName,
          verifierLabel
        );

        if (markRes.alreadyCheckedIn && markRes.existingCheckIn) {
          if (markRes.record) upsertRegistrationInState(markRes.record);
          const dupOutcome: ScanOutcome = {
            verdict: 'duplicate',
            title: `ALREADY CHECKED IN (${DAY_META[selectedDay].label.toUpperCase()})`,
            subtitle: `Simultaneous scan detected — entered at ${formatTime(markRes.existingCheckIn.checkedInAt)} via ${markRes.existingCheckIn.gate}.`,
            scannedCode: res.extractedCode || clean,
            matchedBy: res.matchedBy,
            record: markRes.record || record,
            existingCheckIn: markRes.existingCheckIn,
            scannedAt: nowIso,
          };
          setOutcome(dupOutcome);
          pushHistory(dupOutcome);
          triggerScanFeedback('duplicate', isMuted);
          return;
        }

        const updatedRecord = markRes.record || record;
        if (markRes.success && markRes.record) {
          upsertRegistrationInState(markRes.record);
        }

        const okOutcome: ScanOutcome = {
          verdict: 'valid',
          title: markRes.success
            ? `VALID PASS • CHECKED IN (${DAY_META[selectedDay].label.toUpperCase()})`
            : 'VALID CONFIRMED PASS',
          subtitle: markRes.success
            ? `Entry logged at ${gateName} • ${DAY_META[selectedDay].dateLabel}`
            : (markRes.error || 'Pass confirmed. Tap Mark Entry manually if check-in did not save.'),
          scannedCode: res.extractedCode || clean,
          matchedBy: res.matchedBy,
          record: updatedRecord,
          checkedInJustNow: markRes.success,
          scannedAt: nowIso,
        };
        setOutcome(okOutcome);
        pushHistory(okOutcome);
        triggerScanFeedback('valid', isMuted);
      } else {
        const inspectOutcome: ScanOutcome = {
          verdict: 'valid',
          title: 'VALID CONFIRMED PASS',
          subtitle: `Ready for ${DAY_META[selectedDay].label} (${DAY_META[selectedDay].dateLabel}) check-in. Tap "Mark Check-In" below to admit.`,
          scannedCode: res.extractedCode || clean,
          matchedBy: res.matchedBy,
          record,
          checkedInJustNow: false,
          scannedAt: nowIso,
        };
        setOutcome(inspectOutcome);
        pushHistory(inspectOutcome);
        triggerScanFeedback('valid', isMuted);
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const handleManualCheckIn = async () => {
    if (!outcome?.record) return;
    setIsMutatingCheckIn(true);
    const res = await registrationStore.markPassDayCheckIn(
      outcome.record.id,
      selectedDay,
      gateName,
      verifierLabel
    );
    setIsMutatingCheckIn(false);

    if (res.alreadyCheckedIn && res.existingCheckIn) {
      if (res.record) upsertRegistrationInState(res.record);
      triggerScanFeedback('duplicate', isMuted);
      setOutcome((prev) =>
        prev
          ? {
              ...prev,
              verdict: 'duplicate',
              title: `ALREADY CHECKED IN (${DAY_META[selectedDay].label.toUpperCase()})`,
              subtitle: `Entered earlier at ${formatTime(res.existingCheckIn!.checkedInAt)} via ${res.existingCheckIn!.gate}.`,
              existingCheckIn: res.existingCheckIn,
              record: res.record || prev.record,
            }
          : prev
      );
      return;
    }

    if (res.success && res.record) {
      triggerScanFeedback('valid', isMuted);
      upsertRegistrationInState(res.record);
      setOutcome((prev) =>
        prev
          ? {
              ...prev,
              verdict: 'valid',
              title: `VALID PASS • CHECKED IN (${DAY_META[selectedDay].label.toUpperCase()})`,
              subtitle: `Entry logged at ${gateName} • ${DAY_META[selectedDay].dateLabel}`,
              record: res.record!,
              checkedInJustNow: true,
            }
          : prev
      );
      showToast(`Checked in ${res.record.full_name} for ${DAY_META[selectedDay].label}`);
    } else if (res.error) {
      showToast(res.error);
    }
  };

  const handleUndoDayCheckIn = async (
    dayKey: FestivalCheckInDay,
    targetRecord?: RegistrationRecord
  ) => {
    const rec = targetRecord || outcome?.record;
    if (!rec) return;
    if (!window.confirm(`Reset ${DAY_META[dayKey].label} check-in for ${rec.full_name}?`)) {
      return;
    }

    setIsMutatingCheckIn(true);
    const res = await registrationStore.undoPassDayCheckIn(rec.id, dayKey);
    setIsMutatingCheckIn(false);

    if (res.success && res.record) {
      upsertRegistrationInState(res.record);
      setOutcome((prev) =>
        prev && prev.record?.id === res.record!.id
          ? {
              ...prev,
              verdict: dayKey === selectedDay ? 'valid' : prev.verdict,
              title: dayKey === selectedDay ? 'VALID CONFIRMED PASS (CHECK-IN RESET)' : prev.title,
              subtitle: `${DAY_META[dayKey].label} check-in cleared.`,
              record: res.record!,
              existingCheckIn: dayKey === selectedDay ? undefined : prev.existingCheckIn,
              checkedInJustNow: false,
            }
          : prev
      );
      showToast(`Reset ${DAY_META[dayKey].label} check-in for ${res.record.full_name}`);
    } else if (res.error) {
      showToast(res.error);
    }
  };

  const handleInspectVerifiedCandidate = (
    reg: RegistrationRecord,
    entry: PassCheckInEntry
  ) => {
    const dayKey: FestivalCheckInDay = entry.day || selectedDay;
    const activeDayEntry =
      (reg.event_specific_data?.checkIns?.[selectedDay] as PassCheckInEntry | undefined) || entry;
    const effectiveDay: FestivalCheckInDay = activeDayEntry.day || dayKey;
    setOutcome({
      verdict: 'valid',
      title: `VERIFIED PASS • ADMITTED (${DAY_META[effectiveDay].label.toUpperCase()})`,
      subtitle: `Checked in at ${formatTime(activeDayEntry.checkedInAt)} via ${activeDayEntry.gate}`,
      scannedCode: reg.registration_code,
      matchedBy: 'code',
      record: reg,
      existingCheckIn: activeDayEntry,
      checkedInJustNow: false,
      scannedAt: activeDayEntry.checkedInAt || new Date().toISOString(),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const stats = useMemo(() => {
    const confirmedList = allRegistrations.filter(
      (r) => r.registration_status === 'confirmed' && !String(r.registration_code || '').startsWith('PENDING-')
    );
    const checkedInToday = confirmedList.filter(
      (r) => Boolean(r.event_specific_data?.checkIns?.[selectedDay])
    ).length;

    return {
      confirmedTotal: confirmedList.length,
      checkedInToday,
      sessionScans: history.length,
    };
  }, [allRegistrations, selectedDay, history.length]);

  const verifiedData = useMemo(() => {
    const confirmedList = allRegistrations.filter(
      (r) => r.registration_status === 'confirmed' && !String(r.registration_code || '').startsWith('PENDING-')
    );

    const allDayCount = confirmedList.filter((r) => Boolean(getLatestCheckInEntry(r))).length;

    const entries = confirmedList
      .map((rec) => {
        const regCheckIns = (rec.event_specific_data?.checkIns || {}) as Partial<
          Record<FestivalCheckInDay, PassCheckInEntry>
        >;
        const primaryEntry =
          verifiedScope === 'selected_day'
            ? regCheckIns[selectedDay] || null
            : getLatestCheckInEntry(rec);

        if (!primaryEntry) return null;

        const normalizedEntry: PassCheckInEntry = {
          ...primaryEntry,
          day: primaryEntry.day || selectedDay,
        };
        const checkedInAtMs = normalizedEntry.checkedInAt
          ? new Date(normalizedEntry.checkedInAt).getTime()
          : 0;

        return {
          record: rec,
          primaryEntry: normalizedEntry,
          checkIns: regCheckIns,
          checkedInAtMs: Number.isFinite(checkedInAtMs) ? checkedInAtMs : 0,
          itinerary: resolveDayNames(rec),
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => b.checkedInAtMs - a.checkedInAtMs);

    const gateSet = new Set<string>(GATE_PRESETS);
    for (const item of entries) {
      if (item.primaryEntry.gate) gateSet.add(item.primaryEntry.gate);
    }

    const q = verifiedSearch.trim().toLowerCase();
    const filtered = entries.filter((item) => {
      if (verifiedGateFilter !== 'all') {
        const matchesGate =
          verifiedScope === 'selected_day'
            ? item.primaryEntry.gate === verifiedGateFilter
            : Object.values(item.checkIns).some((e) => e?.gate === verifiedGateFilter);
        if (!matchesGate) return false;
      }

      if (!q) return true;
      const r = item.record;
      return (
        r.full_name.toLowerCase().includes(q) ||
        r.registration_code.toLowerCase().includes(q) ||
        r.student_id_number.toLowerCase().includes(q) ||
        r.mobile.toLowerCase().includes(q) ||
        r.institution_name.toLowerCase().includes(q) ||
        (r.email && r.email.toLowerCase().includes(q)) ||
        (r.team_name && r.team_name.toLowerCase().includes(q))
      );
    });

    const totalPages = Math.max(1, Math.ceil(filtered.length / VERIFIED_PAGE_SIZE));
    const safePage = Math.min(verifiedPage, totalPages);
    const startIdx = (safePage - 1) * VERIFIED_PAGE_SIZE;
    const paged = filtered.slice(startIdx, startIdx + VERIFIED_PAGE_SIZE);

    return {
      totalForScope: entries.length,
      allDayCount,
      gates: Array.from(gateSet),
      filtered,
      paged,
      totalPages,
      safePage,
      startIdx,
    };
  }, [allRegistrations, selectedDay, verifiedScope, verifiedSearch, verifiedGateFilter, verifiedPage]);

  const handleExportVerifiedCSV = () => {
    const escapeCsv = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const headers = [
      'Pass Code',
      'Full Name',
      'Roll No / Student ID',
      'Participant Type',
      'Institution',
      'Mobile',
      'Email',
      'Check-In Day',
      'Check-In Time',
      'Gate',
      'Verified By',
      'Day 1 Event',
      'Day 2 Event',
      'Day 3 Event',
      'Team Name',
    ];

    const rows = verifiedData.filtered.map(({ record: r, primaryEntry: pe, itinerary: it }) =>
      [
        escapeCsv(r.registration_code),
        escapeCsv(r.full_name),
        escapeCsv(r.student_id_number),
        escapeCsv(r.participant_type === 'ybn_student' ? 'YBN Student' : 'Visitor'),
        escapeCsv(r.institution_name),
        escapeCsv(r.mobile),
        escapeCsv(r.email),
        escapeCsv(DAY_META[pe.day || selectedDay]?.label || pe.day),
        escapeCsv(pe.checkedInAt ? formatTime(pe.checkedInAt) : ''),
        escapeCsv(pe.gate),
        escapeCsv(pe.verifiedBy),
        escapeCsv(it.day1),
        escapeCsv(it.day2),
        escapeCsv(it.day3),
        escapeCsv(r.team_name || ''),
      ].join(',')
    );

    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const label = verifiedScope === 'selected_day' ? selectedDay : 'all-days';
    link.setAttribute('download', `yunifest-2026-verified-${label}-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // LOCK SCREEN VIEW
  if (!isUnlocked) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] text-slate-950 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white border-[1.5px] border-slate-900 rounded-[32px] shadow-solid-pop-lg p-7 sm:p-10">
          <div className="text-center mb-6">
            <img
              src="/Yunifest.png"
              alt="YUNIFEST 2026"
              className="h-11 sm:h-12 w-auto object-contain mx-auto mb-3 select-none"
            />
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FEF08A] border border-slate-900 font-mono text-[10px] font-bold uppercase tracking-wider mb-2">
              <QrCode className="w-3.5 h-3.5 text-[#2B59FF]" />
              <span>Gate &amp; Tech Team Access</span>
            </div>
            <h1 className="font-headline font-black text-2xl sm:text-3xl text-slate-950 uppercase tracking-tight">
              PASS <span className="text-[#2B59FF]">VERIFICATION</span>
            </h1>
            <p className="text-xs text-slate-600 mt-1 font-display">
              Enter your Technical Team PIN to launch the QR Gate Scanner
            </p>
          </div>

          {pinError && (
            <div className="mb-5 p-3.5 rounded-2xl bg-red-50 border-[1.5px] border-red-500 text-red-900 text-xs flex items-start gap-2.5 font-mono">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{pinError}</span>
            </div>
          )}

          <form onSubmit={handleUnlock} className="space-y-4">
            <div>
              <label className="block text-xs font-mono font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Verification Gate / Checkpoint
              </label>
              <select
                value={gateName}
                onChange={(e) => setGateName(e.target.value)}
                className="w-full px-3.5 py-3 rounded-xl bg-[#F6F7F9] border-[1.5px] border-slate-900 focus:border-[#2B59FF] text-xs sm:text-sm text-slate-950 font-bold focus:outline-none"
              >
                {GATE_PRESETS.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-mono font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Technical / Gate PIN
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Enter 6-digit Gate PIN"
                  autoFocus
                  className="w-full pl-10 pr-11 py-3 rounded-xl bg-[#F6F7F9] border-[1.5px] border-slate-900 focus:border-[#2B59FF] font-mono text-sm text-slate-950 font-bold tracking-widest focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900"
                  aria-label="Toggle PIN visibility"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="btn-voltage w-full py-3.5 text-xs justify-center font-bold"
            >
              <ScanLine className="w-4 h-4" />
              <span>UNLOCK GATE QR SCANNER</span>
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-200 flex items-center justify-between text-xs font-mono">
            <Link to="/" className="text-slate-600 hover:text-slate-950 inline-flex items-center gap-1 font-bold">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Website</span>
            </Link>
            <Link to="/admin/login" className="text-[#2B59FF] hover:underline font-bold">
              Admin Login →
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const record = outcome?.record || null;
  const itinerary = record ? resolveDayNames(record) : null;
  const checkIns = (record?.event_specific_data?.checkIns || {}) as Partial<Record<FestivalCheckInDay, PassCheckInEntry>>;
  const squadMembers = Array.isArray(record?.event_specific_data?.squadMembers)
    ? record!.event_specific_data!.squadMembers
    : Array.isArray(record?.gaming_squad_members) && record!.gaming_squad_members.length > 0
    ? record!.gaming_squad_members
    : null;

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-950 flex flex-col">
      {/* Top Gate Desk Header */}
      <header className="bg-white border-b-[1.5px] border-slate-900 sticky top-0 z-40 shadow-sm">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          {/* Left: Brand & Status */}
          <div className="flex items-center gap-2.5">
            <Link to="/" className="flex items-center gap-2">
              <img src="/Yunifest.png" alt="YUNIFEST 2026" className="h-7 sm:h-8 w-auto object-contain select-none" />
              <span className="font-mono text-[10px] font-black px-2 py-0.5 rounded-full bg-[#CCFF00] text-slate-950 border border-slate-900">
                VERIFY DESK
              </span>
            </Link>

            <span className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
              isSupabaseConfigured ? 'bg-emerald-50 text-emerald-800 border-emerald-300' : 'bg-amber-50 text-amber-800 border-amber-300'
            }`}>
              <span className={`w-1.5 h-1.5 rounded-full ${isSupabaseConfigured ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
              <span>{isSupabaseConfigured ? 'Live DB' : 'Local Mode'}</span>
            </span>
          </div>

          {/* Center / Right Controls */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {/* Festival Day Switcher */}
            <div className="inline-flex rounded-full bg-[#F6F7F9] p-0.5 border border-slate-300">
              {(['day_1', 'day_2', 'day_3'] as FestivalCheckInDay[]).map((dk) => (
                <button
                  key={dk}
                  type="button"
                  onClick={() => setSelectedDay(dk)}
                  className={`px-2.5 sm:px-3 py-1 rounded-full font-mono text-[10px] sm:text-xs font-bold transition-all ${
                    selectedDay === dk
                      ? 'bg-slate-950 text-[#CCFF00] shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {DAY_META[dk].label} ({DAY_META[dk].dateLabel})
                </button>
              ))}
            </div>

            {/* Gate Station Selector */}
            <select
              value={gateName}
              onChange={(e) => handleGateChange(e.target.value)}
              aria-label="Select Gate Checkpoint"
              className="px-2.5 py-1.5 rounded-full bg-white border border-slate-900 font-mono text-[10px] sm:text-xs font-bold text-slate-900 focus:outline-none"
            >
              {GATE_PRESETS.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>

            {/* Auto Check-In Toggle */}
            <button
              type="button"
              onClick={() => setAutoCheckIn((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border font-mono text-[10px] sm:text-xs font-bold transition-colors ${
                autoCheckIn
                  ? 'bg-emerald-100 border-emerald-500 text-emerald-950'
                  : 'bg-white border-slate-300 text-slate-700'
              }`}
              title="Automatically mark attendee checked-in upon scanning a valid confirmed pass"
            >
              <Zap className="w-3 h-3" />
              <span>Auto-Admit: {autoCheckIn ? 'ON' : 'OFF'}</span>
            </button>

            {/* Sound Mute Toggle */}
            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              className="p-1.5 rounded-full bg-white hover:bg-slate-100 border border-slate-300 text-slate-700"
              title={isMuted ? 'Unmute scan sound' : 'Mute scan sound'}
              aria-label={isMuted ? 'Unmute scan sound' : 'Mute scan sound'}
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-red-600" /> : <Volume2 className="w-4 h-4 text-slate-900" />}
            </button>

            {hasAdminSession ? (
              <Link
                to="/admin"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#E0E7FF] hover:bg-blue-200 border border-blue-400 text-[#2B59FF] font-mono text-[10px] sm:text-xs font-bold"
              >
                <span>Admin Panel</span>
                <ExternalLink className="w-3 h-3" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={handleLock}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white hover:bg-red-50 border border-slate-300 text-slate-700 hover:text-red-700 font-mono text-[10px] sm:text-xs font-bold"
              >
                <Lock className="w-3 h-3" />
                <span className="hidden sm:inline">Lock</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-5">
        {/* Toast Notice */}
        {toastMsg && (
          <div className="p-3 rounded-2xl bg-slate-950 text-[#CCFF00] font-mono text-xs font-bold flex items-center justify-between border border-slate-900 shadow-solid-pop animate-fadeIn">
            <span>{toastMsg}</span>
            <button type="button" onClick={() => setToastMsg(null)} className="text-white/80 hover:text-white ml-4">✕</button>
          </div>
        )}

        {/* Quick Live Attendance Stats Strip */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-4 font-mono">
          <div className="p-3.5 sm:p-4 rounded-2xl bg-white border-[1.5px] border-slate-900 shadow-xs">
            <span className="text-[10px] text-slate-500 uppercase font-bold block">Confirmed Passes</span>
            <span className="font-headline font-black text-xl sm:text-2xl text-slate-950 block mt-0.5">
              {stats.confirmedTotal}
            </span>
          </div>

          <div className="p-3.5 sm:p-4 rounded-2xl bg-[#FEF08A] border-[1.5px] border-slate-900 shadow-xs">
            <span className="text-[10px] text-slate-800 uppercase font-bold block">
              Admitted {DAY_META[selectedDay].label}
            </span>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="font-headline font-black text-xl sm:text-2xl text-slate-950">
                {stats.checkedInToday}
              </span>
              <span className="text-[10px] text-slate-700 font-bold hidden sm:inline">
                / {stats.confirmedTotal}
              </span>
            </div>
          </div>

          <div className="p-3.5 sm:p-4 rounded-2xl bg-white border-[1.5px] border-slate-900 shadow-xs">
            <span className="text-[10px] text-slate-500 uppercase font-bold block">Session Scans</span>
            <span className="font-headline font-black text-xl sm:text-2xl text-[#2B59FF] block mt-0.5">
              {stats.sessionScans}
            </span>
          </div>
        </div>

        {/* Main 2-Column Scanner & Verification Result Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: Camera QR Scanner + Manual Search */}
          <div className="lg:col-span-5 space-y-5">
            <div className="p-4 sm:p-5 rounded-[28px] bg-white border-[1.5px] border-slate-900 shadow-solid-pop space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#2B59FF] block">
                    [ GATE SCANNER • {DAY_META[selectedDay].label.toUpperCase()} ]
                  </span>
                  <h2 className="font-headline font-black text-lg text-slate-950 uppercase">
                    Point Camera at Pass QR
                  </h2>
                </div>
                <span className="font-mono text-[10px] px-2.5 py-0.5 rounded-full bg-[#F6F7F9] border border-slate-300 font-bold text-slate-700">
                  {gateName}
                </span>
              </div>

              <QrScannerViewport
                isBusy={isVerifying}
                onScanCode={(code) => processLookup(code, false)}
                onScanErrorToast={showToast}
              />

              {/* Manual Lookup Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  processLookup(manualQuery, true);
                }}
                className="pt-3 border-t border-slate-200 space-y-2"
              >
                <label className="block font-mono text-[11px] font-bold uppercase text-slate-700">
                  Manual Search Fallback (Code / Roll No / Mobile / Email)
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={manualQuery}
                      onChange={(e) => {
                        const el = e.target;
                        const start = el.selectionStart;
                        const end = el.selectionEnd;
                        setManualQuery(el.value.toUpperCase());
                        if (start !== null && end !== null) {
                          requestAnimationFrame(() => {
                            if (document.activeElement === el) {
                              el.setSelectionRange(start, end);
                            }
                          });
                        }
                      }}
                      autoCapitalize="characters"
                      placeholder="e.g. YUNI-2026-G5FA or 9876543210"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#F6F7F9] border-[1.5px] border-slate-900 focus:border-[#2B59FF] font-mono text-xs sm:text-sm font-bold text-slate-950 uppercase placeholder:normal-case focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isVerifying || !manualQuery.trim()}
                    className="px-4 py-2.5 rounded-xl bg-slate-950 hover:bg-[#2B59FF] disabled:opacity-50 text-white font-mono text-xs font-bold border border-slate-900 transition-colors shrink-0"
                  >
                    {isVerifying ? 'Checking...' : 'Verify'}
                  </button>
                </div>
              </form>
            </div>

            {/* Recent Session Scans Log */}
            {history.length > 0 && (
              <div className="p-4 sm:p-5 rounded-[28px] bg-white border-[1.5px] border-slate-900 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-black uppercase text-slate-900">
                    Recent Scans ({history.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setHistory([])}
                    className="font-mono text-[10px] font-bold text-slate-500 hover:text-slate-950"
                  >
                    Clear List
                  </button>
                </div>

                <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                  {history.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setOutcome(item.outcome)}
                      className="w-full text-left p-2.5 rounded-xl bg-[#F6F7F9] hover:bg-slate-100 border border-slate-300 flex items-center justify-between gap-2 transition-colors font-mono text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-950 truncate">{item.name}</div>
                        <div className="text-[10px] text-slate-500">{item.code} • {formatTime(item.time)}</div>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase shrink-0 border ${
                        item.verdict === 'valid'
                          ? 'bg-emerald-100 text-emerald-900 border-emerald-400'
                          : item.verdict === 'duplicate'
                          ? 'bg-amber-100 text-amber-900 border-amber-400'
                          : item.verdict === 'pending'
                          ? 'bg-yellow-100 text-yellow-900 border-yellow-400'
                          : 'bg-red-100 text-red-900 border-red-400'
                      }`}>
                        {item.verdict}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT: Rich Verification Verdict & Attendee Card */}
          <div className="lg:col-span-7">
            {!outcome ? (
              <div className="p-10 sm:p-14 rounded-[32px] bg-white border-[1.5px] border-dashed border-slate-400 text-center space-y-3">
                <div className="w-16 h-16 rounded-2xl bg-[#E0E7FF] border-[1.5px] border-slate-900 flex items-center justify-center mx-auto text-[#2B59FF]">
                  <QrCode className="w-8 h-8" />
                </div>
                <h3 className="font-headline font-black text-xl text-slate-950 uppercase">
                  Ready to Scan Festival Passes
                </h3>
                <p className="font-display text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                  Scan a participant’s pass QR (from Email, My Pass PNG, or Printed Pass) to validate payment confirmation, inspect their 3-Day events &amp; squad roster, and record{' '}
                  <strong>{DAY_META[selectedDay].label} ({DAY_META[selectedDay].dateLabel})</strong> gate entry.
                </p>
              </div>
            ) : (
              <div className="rounded-[32px] bg-white border-[2px] border-slate-900 shadow-solid-pop overflow-hidden animate-fadeIn">
                {/* 1. HIGH-CONTRAST VERDICT BANNER */}
                <div className={`p-5 sm:p-6 border-b-[2px] border-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  outcome.verdict === 'valid'
                    ? 'bg-emerald-500 text-white'
                    : outcome.verdict === 'duplicate'
                    ? 'bg-amber-400 text-slate-950'
                    : outcome.verdict === 'pending'
                    ? 'bg-[#FEF08A] text-slate-950'
                    : 'bg-red-600 text-white'
                }`}>
                  <div className="flex items-start gap-3">
                    <div className={`p-2.5 rounded-2xl border-[1.5px] border-slate-900 shrink-0 ${
                      outcome.verdict === 'duplicate' || outcome.verdict === 'pending'
                        ? 'bg-white text-slate-950'
                        : 'bg-slate-950 text-white'
                    }`}>
                      {outcome.verdict === 'valid' && <CheckCircle2 className="w-6 h-6 text-emerald-400" />}
                      {outcome.verdict === 'duplicate' && <ShieldAlert className="w-6 h-6 text-amber-600" />}
                      {outcome.verdict === 'pending' && <Clock className="w-6 h-6 text-amber-600" />}
                      {(outcome.verdict === 'rejected' || outcome.verdict === 'not_found') && <XCircle className="w-6 h-6 text-red-400" />}
                    </div>

                    <div>
                      <div className="font-mono text-[10px] font-bold uppercase tracking-widest opacity-90">
                        SCANNED CODE: {outcome.scannedCode}
                        {outcome.matchedBy === 'reference' ? ' (MATCHED VIA SEARCH)' : ''}
                      </div>
                      <h2 className="font-headline font-black text-xl sm:text-2xl uppercase tracking-tight leading-tight mt-0.5">
                        {outcome.title}
                      </h2>
                      <p className="font-display text-xs sm:text-sm font-semibold opacity-95 mt-1 leading-snug">
                        {outcome.subtitle}
                      </p>
                    </div>
                  </div>

                  {/* Manual Check-In Action Button if needed */}
                  {outcome.record &&
                    outcome.record.registration_status === 'confirmed' &&
                    !outcome.record.registration_code.startsWith('PENDING-') &&
                    !checkIns[selectedDay] && (
                    <button
                      type="button"
                      disabled={isMutatingCheckIn}
                      onClick={handleManualCheckIn}
                      className="px-4 py-2.5 rounded-full bg-slate-950 hover:bg-slate-800 text-[#CCFF00] font-mono text-xs font-black uppercase border border-slate-900 shadow-sm shrink-0"
                    >
                      {isMutatingCheckIn ? 'Saving...' : `Mark ${DAY_META[selectedDay].label} Entry ✓`}
                    </button>
                  )}
                </div>

                {/* 2. NOT FOUND HELPFUL GUIDANCE */}
                {!record && (
                  <div className="p-6 sm:p-8 space-y-4 font-mono text-xs">
                    <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-900 space-y-2">
                      <p className="font-bold">Troubleshooting Checklist for Gate Staff:</p>
                      <ul className="list-disc pl-5 space-y-1 text-red-800">
                        <li>Ask the participant to open <strong>My Pass</strong> on their phone to get their latest confirmed QR code (`YUNI-2026-...`).</li>
                        <li>Try typing their <strong>Student Roll No, Mobile Number, or Email</strong> into the Manual Search Fallback box on the left.</li>
                        <li>If no record exists, direct them to the Registration Desk before allowing campus entry.</li>
                      </ul>
                    </div>
                  </div>
                )}

                {/* 3. ATTENDEE PROFILE & FULL PASS DATA */}
                {record && itinerary && (
                  <div className="p-5 sm:p-7 space-y-5">
                    {/* Badges & Quick Identity Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-black text-[#2B59FF] px-3 py-1 rounded-full bg-blue-50 border border-blue-200">
                          {record.registration_code}
                        </span>
                        <span className={`font-mono text-[11px] font-bold px-3 py-1 rounded-full border ${
                          record.participant_type === 'ybn_student'
                            ? 'bg-[#FEF08A] text-slate-950 border-slate-900'
                            : 'bg-[#E0E7FF] text-[#2B59FF] border-blue-300'
                        }`}>
                          {record.participant_type === 'ybn_student' ? 'YBN INTERNAL STUDENT' : 'VISITOR (OUTSIDE)'}
                        </span>
                        <span className={`font-mono text-[11px] font-bold px-2.5 py-1 rounded-full border ${
                          record.payment_method === 'cash'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                            : 'bg-slate-100 text-slate-800 border-slate-300'
                        }`}>
                          ₹{record.amount_inr || (record.participant_type === 'ybn_student' ? 399 : 499)} • {record.payment_method === 'cash' ? 'CASH' : 'UPI'}
                        </span>
                      </div>

                      {hasAdminSession && (
                        <Link
                          to="/admin"
                          className="font-mono text-[11px] font-bold text-[#2B59FF] hover:underline"
                        >
                          Manage in Admin →
                        </Link>
                      )}
                    </div>

                    {/* Primary Attendee Identity Card */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs font-mono">
                      <div className="p-3.5 rounded-2xl bg-[#F6F7F9] border border-slate-300 sm:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <span className="text-[10px] text-slate-500 uppercase font-bold block">Full Legal Name</span>
                          <span className="font-headline font-black text-2xl text-slate-950">{record.full_name}</span>
                        </div>
                        <div className="sm:text-right">
                          <span className="text-[10px] text-slate-500 uppercase font-bold block">Roll No / Student ID</span>
                          <span className="font-mono font-black text-base text-[#2B59FF]">{record.student_id_number}</span>
                        </div>
                      </div>

                      <div className="p-3.5 rounded-2xl bg-white border border-slate-300 space-y-1">
                        <span className="text-[10px] text-slate-500 uppercase font-bold flex items-center gap-1">
                          <Building2 className="w-3.5 h-3.5 text-[#2B59FF]" />
                          <span>Institution &amp; Academic Info</span>
                        </span>
                        <div className="font-bold text-slate-950 text-sm">{record.institution_name}</div>
                        <div className="text-slate-600 text-[11px]">
                          {record.department ? `${record.department} • ` : ''}{record.course} ({record.academic_year})
                        </div>
                      </div>

                      <div className="p-3.5 rounded-2xl bg-white border border-slate-300 space-y-1.5">
                        <span className="text-[10px] text-slate-500 uppercase font-bold flex items-center gap-1">
                          <CreditCard className="w-3.5 h-3.5 text-[#2B59FF]" />
                          <span>Contact &amp; Payment Proof</span>
                        </span>
                        <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-950">
                          <a href={`tel:${record.mobile}`} className="inline-flex items-center gap-1 text-[#2B59FF] hover:underline">
                            <Phone className="w-3 h-3" />
                            <span>{record.mobile}</span>
                          </a>
                          <span className="text-slate-400">•</span>
                          <span className="truncate max-w-[200px] text-slate-700" title={record.email}>
                            {record.email}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Ref: <strong className="text-slate-800">{record.payment_method === 'cash' ? (record.payment_verified_by || 'Cash Counter') : (record.transaction_id || 'N/A')}</strong>
                        </div>
                      </div>
                    </div>

                    {/* 3-Day Attendance / Check-In Strip */}
                    <div className="p-4 rounded-2xl bg-[#F6F7F9] border-[1.5px] border-slate-900 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[11px] font-black uppercase text-slate-900 flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-[#2B59FF]" />
                          <span>3-Day Gate Check-In Log</span>
                        </span>
                        <span className="font-mono text-[10px] font-bold text-slate-500">
                          Prevents Duplicate Screenshot Entry
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 font-mono text-xs">
                        {(['day_1', 'day_2', 'day_3'] as FestivalCheckInDay[]).map((dk) => {
                          const entry = checkIns[dk];
                          const isCurrentDay = dk === selectedDay;
                          return (
                            <div
                              key={dk}
                              className={`p-3 rounded-xl border flex flex-col justify-between gap-1.5 ${
                                entry
                                  ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                                  : isCurrentDay
                                  ? 'bg-white border-[#2B59FF] ring-2 ring-[#2B59FF]/15'
                                  : 'bg-white border-slate-300 text-slate-600'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-[11px]">
                                  {DAY_META[dk].label} • {DAY_META[dk].dateLabel}
                                </span>
                                {entry ? (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-black">
                                    ENTERED ✓
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[9px] font-bold">
                                    NOT SCANNED
                                  </span>
                                )}
                              </div>

                              {entry ? (
                                <div className="flex items-center justify-between gap-1 text-[10px] text-emerald-800 pt-1">
                                  <span className="truncate">{formatTime(entry.checkedInAt)} • {entry.gate}</span>
                                  <button
                                    type="button"
                                    disabled={isMutatingCheckIn}
                                    onClick={() => handleUndoDayCheckIn(dk)}
                                    className="inline-flex items-center gap-0.5 text-red-600 hover:underline font-bold shrink-0"
                                    title={`Reset ${DAY_META[dk].label} check-in`}
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Undo</span>
                                  </button>
                                </div>
                              ) : (
                                <div className="text-[10px] text-slate-400">
                                  {isCurrentDay ? 'Active scan day' : DAY_META[dk].theme}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* 3-Day Competition Itinerary */}
                    <div className="space-y-2.5">
                      <span className="font-mono text-[11px] font-black uppercase text-slate-800 flex items-center gap-1.5">
                        <Calendar className="w-4 h-4 text-[#2B59FF]" />
                        <span>Registered 3-Day Competitions</span>
                      </span>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 font-mono text-xs">
                        <div className="p-3 rounded-xl bg-white border border-slate-300">
                          <span className="text-[10px] text-slate-400 font-bold uppercase block">DAY 1 // DEC 10</span>
                          <span className="font-headline font-bold text-xs sm:text-sm text-slate-950 block mt-0.5">{itinerary.day1}</span>
                        </div>
                        <div className="p-3 rounded-xl bg-white border border-slate-300">
                          <span className="text-[10px] text-slate-400 font-bold uppercase block">DAY 2 // DEC 11</span>
                          <span className="font-headline font-bold text-xs sm:text-sm text-slate-950 block mt-0.5">{itinerary.day2}</span>
                        </div>
                        <div className="p-3 rounded-xl bg-white border border-slate-300">
                          <span className="text-[10px] text-slate-400 font-bold uppercase block">DAY 3 // DEC 12</span>
                          <span className="font-headline font-bold text-xs sm:text-sm text-slate-950 block mt-0.5">{itinerary.day3}</span>
                        </div>
                      </div>
                    </div>

                    {/* Team / Squad / Theme Extra Details */}
                    {(record.team_name ||
                      record.team_details ||
                      record.event_specific_data?.quizTeamName ||
                      record.event_specific_data?.rampWalkTheme ||
                      record.event_specific_data?.iksFormat ||
                      record.event_specific_data?.faceArtCategory ||
                      (squadMembers && squadMembers.length > 0)) && (
                      <div className="p-4 rounded-2xl bg-[#E0E7FF]/45 border border-blue-300 space-y-2.5 font-mono text-xs">
                        <span className="text-[11px] font-black uppercase text-[#2B59FF] flex items-center gap-1.5">
                          <Users className="w-4 h-4" />
                          <span>Team, Squad &amp; Event Details</span>
                        </span>

                        {record.team_name && (
                          <div className="bg-white p-2.5 rounded-xl border border-blue-200">
                            <span className="text-[10px] text-slate-500 uppercase font-bold block">Team / Squad / Dept Name</span>
                            <strong className="text-slate-950 text-sm">{record.team_name}</strong>
                          </div>
                        )}

                        {record.event_specific_data?.quizTeamName &&
                          record.event_specific_data.quizTeamName !== record.team_name && (
                          <div className="bg-white p-2.5 rounded-xl border border-blue-200">
                            <span className="text-[10px] text-slate-500 uppercase font-bold block">Buzzer Round Quiz Team (Current Affairs)</span>
                            <strong className="text-slate-950 text-sm">{record.event_specific_data.quizTeamName}</strong>
                          </div>
                        )}

                        {squadMembers && squadMembers.length > 0 && (
                          <div className="space-y-1.5">
                            <span className="text-[10px] text-slate-600 uppercase font-bold block">
                              Full Squad Roster ({squadMembers.length} Players — Admit Together for ₹1,499 Pass):
                            </span>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {squadMembers.map((m: any, idx: number) => (
                                <div key={idx} className="p-2 rounded-lg bg-white border border-blue-200 text-[11px]">
                                  <strong className="text-slate-950 block">{idx + 1}. {m.name || `Player ${idx + 1}`}</strong>
                                  <span className="text-[10px] text-slate-600">IGN: {m.ign || 'N/A'} • UID: {m.uid || 'N/A'}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {record.team_details && !squadMembers && (
                          <div className="bg-white p-2.5 rounded-xl border border-blue-200 text-[11px] whitespace-pre-wrap text-slate-800">
                            {record.team_details}
                          </div>
                        )}

                        <div className="flex flex-wrap gap-2 text-[11px]">
                          {record.event_specific_data?.rampWalkTheme && (
                            <span className="px-2.5 py-1 rounded-lg bg-purple-100 text-purple-950 border border-purple-300 font-bold">
                              Runway Theme: {record.event_specific_data.rampWalkTheme}
                            </span>
                          )}
                          {record.event_specific_data?.iksFormat && (
                            <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-950 border border-emerald-300 font-bold">
                              IKS Medium: {record.event_specific_data.iksFormat}
                            </span>
                          )}
                          {record.event_specific_data?.faceArtCategory && (
                            <span className="px-2.5 py-1 rounded-lg bg-pink-100 text-pink-950 border border-pink-300 font-bold">
                              {record.event_specific_data.faceArtCategory}
                              {record.event_specific_data?.modelPartnerName ? ` (Model: ${record.event_specific_data.modelPartnerName})` : ''}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* BOTTOM FULL-WIDTH: Verified & Admitted Candidates Directory */}
        <section
          aria-label="Verified & Admitted Candidates List"
          className="p-4 sm:p-6 rounded-[28px] bg-white border-[1.5px] border-slate-900 shadow-solid-pop space-y-4"
        >
          {/* Section Header + Scope Toggle + Sync/Export */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3.5 border-b border-slate-200">
            <div>
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  [ VERIFIED &amp; ADMITTED LIST •{' '}
                  {verifiedScope === 'selected_day'
                    ? `${DAY_META[selectedDay].label.toUpperCase()} (${DAY_META[selectedDay].dateLabel})`
                    : 'ALL FESTIVAL DAYS (D1–D3)'}{' '}
                  ]
                </span>
              </span>
              <h2 className="font-headline font-black text-lg sm:text-xl text-slate-950 uppercase mt-0.5">
                Scanned Verified Candidates ({verifiedData.filtered.length})
              </h2>
              <p className="text-xs text-slate-600 font-display">
                Live list of passes successfully verified &amp; checked in across all gates (newest scan first).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {/* Day Scope Switcher */}
              <div className="inline-flex rounded-xl bg-[#F6F7F9] p-1 border border-slate-300 font-mono text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setVerifiedScope('selected_day')}
                  className={`px-3 py-1.5 rounded-lg transition-all ${
                    verifiedScope === 'selected_day'
                      ? 'bg-slate-950 text-[#CCFF00]'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {DAY_META[selectedDay].label} ({stats.checkedInToday})
                </button>
                <button
                  type="button"
                  onClick={() => setVerifiedScope('all_days')}
                  className={`px-3 py-1.5 rounded-lg transition-all ${
                    verifiedScope === 'all_days'
                      ? 'bg-slate-950 text-[#CCFF00]'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  All Days ({verifiedData.allDayCount})
                </button>
              </div>

              <button
                type="button"
                disabled={isRefreshingList}
                onClick={() => loadStatsSnapshot(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-800 font-mono text-xs font-bold border border-slate-300 transition-colors"
                title="Refresh verified candidates list from database"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingList ? 'animate-spin text-[#2B59FF]' : ''}`} />
                <span>{isRefreshingList ? 'Syncing...' : 'Refresh List'}</span>
              </button>

              <button
                type="button"
                disabled={verifiedData.filtered.length === 0}
                onClick={handleExportVerifiedCSV}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FEF08A] hover:bg-yellow-300 disabled:opacity-50 text-slate-950 font-mono text-xs font-bold border border-slate-900 transition-colors"
                title="Download verified candidates list as CSV"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV ({verifiedData.filtered.length})</span>
              </button>
            </div>
          </div>

          {/* Search & Gate Filter Row */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={verifiedSearch}
                onChange={(e) => setVerifiedSearch(e.target.value)}
                placeholder="Search verified candidate by name, YUNI code, roll no, mobile, college..."
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#F6F7F9] border-[1.5px] border-slate-900 focus:border-[#2B59FF] font-mono text-xs font-bold text-slate-950 focus:outline-none"
              />
            </div>

            <select
              value={verifiedGateFilter}
              onChange={(e) => setVerifiedGateFilter(e.target.value)}
              aria-label="Filter verified candidates by gate"
              className="h-10 px-3 rounded-xl bg-white border border-slate-300 font-mono text-xs font-bold text-slate-800 focus:outline-none sm:w-52"
            >
              <option value="all">All Gates ({verifiedData.totalForScope})</option>
              {verifiedData.gates.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          {/* Verified Candidate Table */}
          {verifiedData.filtered.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#F6F7F9] border border-dashed border-slate-300 text-center font-mono text-xs text-slate-600 space-y-1">
              <p className="font-bold text-slate-800">
                {verifiedData.totalForScope === 0
                  ? `No passes have been checked in for ${
                      verifiedScope === 'selected_day' ? DAY_META[selectedDay].label : 'any day'
                    } yet.`
                  : 'No verified candidates matched your search or gate filter.'}
              </p>
              <p className="text-[11px] text-slate-500">
                Scan a valid QR pass with Auto-Admit ON or tap "Mark Entry" to log verified participants here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F6F7F9] border-b border-slate-200 text-slate-600 font-mono text-[11px] uppercase tracking-wider">
                    <th className="py-3 px-3.5"># &amp; Check-In</th>
                    <th className="py-3 px-3.5">Pass Code</th>
                    <th className="py-3 px-3.5">Candidate</th>
                    <th className="py-3 px-3.5">Event / Entry Days</th>
                    <th className="py-3 px-3.5">Gate &amp; Verifier</th>
                    <th className="py-3 px-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {verifiedData.paged.map((item, idx) => {
                    const { record: rec, primaryEntry: pe, checkIns: recCheckIns, itinerary: it } = item;
                    const rowNumber = verifiedData.startIdx + idx + 1;
                    const activeDay = pe.day || selectedDay;
                    const eventForDay =
                      activeDay === 'day_1' ? it.day1 : activeDay === 'day_2' ? it.day2 : it.day3;
                    const isSelectedRow = outcome?.record?.id === rec.id;

                    return (
                      <tr
                        key={`${rec.id}-${activeDay}`}
                        onClick={() => handleInspectVerifiedCandidate(rec, pe)}
                        className={`cursor-pointer transition-colors ${
                          isSelectedRow ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-3.5 font-mono whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-bold text-slate-400">#{rowNumber}</span>
                            <span className="font-bold text-emerald-700">
                              {pe.checkedInAt ? formatTime(pe.checkedInAt) : 'Logged'}
                            </span>
                          </div>
                          <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-300 text-[9px] font-black uppercase">
                            {DAY_META[activeDay].label} ✓
                          </span>
                        </td>

                        <td className="py-3 px-3.5 whitespace-nowrap">
                          <div className="font-mono font-black text-[#2B59FF]">
                            {rec.registration_code}
                          </div>
                          <span
                            className={`inline-block mt-0.5 font-mono text-[9px] font-bold px-1.5 py-0.5 rounded-full border ${
                              rec.participant_type === 'ybn_student'
                                ? 'bg-[#FEF08A] text-slate-950 border-slate-900'
                                : 'bg-[#E0E7FF] text-[#2B59FF] border-blue-300'
                            }`}
                          >
                            {rec.participant_type === 'ybn_student' ? 'YBN STUDENT' : 'VISITOR'}
                          </span>
                        </td>

                        <td className="py-3 px-3.5">
                          <div className="font-bold text-slate-950">{rec.full_name}</div>
                          <div className="font-mono text-[10px] text-slate-600">
                            {rec.student_id_number} • {rec.mobile}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate max-w-[200px]">
                            {rec.institution_name}
                          </div>
                        </td>

                        <td className="py-3 px-3.5 max-w-[220px]">
                          <div className="font-semibold text-slate-900 truncate" title={eventForDay}>
                            {eventForDay}
                          </div>
                          {rec.team_name && (
                            <div className="font-mono text-[10px] font-bold text-[#2B59FF] truncate">
                              Team: {rec.team_name}
                            </div>
                          )}
                          <div className="flex flex-wrap gap-1 mt-1 font-mono text-[9px]">
                            {(['day_1', 'day_2', 'day_3'] as FestivalCheckInDay[]).map((dk) => (
                              <span
                                key={dk}
                                className={`px-1.5 py-0.5 rounded border font-bold ${
                                  recCheckIns[dk]
                                    ? 'bg-emerald-600 text-white border-emerald-700'
                                    : 'bg-slate-100 text-slate-400 border-slate-200'
                                }`}
                              >
                                {dk === 'day_1' ? 'D1' : dk === 'day_2' ? 'D2' : 'D3'}
                                {recCheckIns[dk] ? ' ✓' : ''}
                              </span>
                            ))}
                          </div>
                        </td>

                        <td className="py-3 px-3.5 font-mono whitespace-nowrap">
                          <div className="font-bold text-slate-800 text-[11px]">{pe.gate || 'Main Gate'}</div>
                          <div className="text-[10px] text-slate-500 truncate max-w-[160px]" title={pe.verifiedBy}>
                            {pe.verifiedBy || 'Gate Staff'}
                          </div>
                        </td>

                        <td className="py-3 px-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleInspectVerifiedCandidate(rec, pe);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] hover:bg-slate-200 border border-slate-300 font-mono text-[10px] font-bold text-slate-800"
                              title="Open full pass card above"
                            >
                              <Eye className="w-3 h-3" />
                              <span>View</span>
                            </button>
                            <button
                              type="button"
                              disabled={isMutatingCheckIn}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleUndoDayCheckIn(activeDay, rec);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 font-mono text-[10px] font-bold text-red-700 disabled:opacity-50"
                              title={`Reset ${DAY_META[activeDay].label} check-in`}
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Undo</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination Footer */}
          {verifiedData.filtered.length > VERIFIED_PAGE_SIZE && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 font-mono text-xs text-slate-600">
              <span>
                Showing{' '}
                <strong>
                  {verifiedData.startIdx + 1}–
                  {Math.min(verifiedData.startIdx + VERIFIED_PAGE_SIZE, verifiedData.filtered.length)}
                </strong>{' '}
                of <strong>{verifiedData.filtered.length}</strong> verified candidates
              </span>
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={verifiedData.safePage <= 1}
                  onClick={() => setVerifiedPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 font-bold"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>
                <span className="px-2 font-bold text-slate-900">
                  Page {verifiedData.safePage} / {verifiedData.totalPages}
                </span>
                <button
                  type="button"
                  disabled={verifiedData.safePage >= verifiedData.totalPages}
                  onClick={() => setVerifiedPage((p) => Math.min(verifiedData.totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 font-bold"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

export default VerificationPage;
