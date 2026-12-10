import { EventItem, RegistrationRecord, RegistrationStatus, ParticipantType, FestivalCheckInDay, PassCheckInEntry } from '../types/database';
import { INITIAL_EVENTS } from '../data/initialEvents';
import { supabase, isSupabaseConfigured } from './supabase';
import { generateRegistrationCode } from './utils';

const EVENTS_STORAGE_KEY = 'yunifest_events_v6_2026';
const REGISTRATIONS_STORAGE_KEY = 'yunifest_registrations_v1';
const EVENT_OVERRIDES_KEY = 'yunifest_event_overrides_v1';

// Seed sample registrations (only used if Supabase is completely unconfigured)
const SAMPLE_REGISTRATIONS: RegistrationRecord[] = [];

export interface TreasureTeamMember {
  id: string;
  code: string;
  name: string;
  studentId: string;
  phone: string;
  email: string;
  institution: string;
  utr?: string;
  amount: number;
  status: RegistrationStatus;
  receiptUrl?: string;
  registeredAt: string;
}

export interface TreasureTeamSlot {
  slot: number; // 1 to 6
  teamName: string | null;
  members: TreasureTeamMember[];
  memberCount: number;
  maxMembers: number; // 5
  isFull: boolean;
  isOpen: boolean;
}

export interface GamingTeamMember {
  id: string;
  code: string;
  name: string;
  studentId: string;
  phone: string;
  email: string;
  institution: string;
  utr?: string;
  amount: number;
  status: RegistrationStatus;
  receiptUrl?: string;
  registeredAt: string;
  gameChoice?: string;
  gameIgn?: string;
  gameId?: string;
  isCaptain: boolean;
  isVisitorBundle?: boolean;
}

export interface GamingTeamSlot {
  slot: number;
  teamName: string;
  members: GamingTeamMember[];
  memberCount: number;
  maxMembers: number; // 4
  isFull: boolean;
  isOpen: boolean;
  gameChoice?: string;
  isVisitorBundle?: boolean;
}

export interface FoodStallMember {
  id: string;
  code: string;
  name: string;
  studentId: string;
  phone: string;
  email: string;
  institution: string;
  department?: string;
  course?: string;
  utr?: string;
  amount: number;
  status: RegistrationStatus;
  receiptUrl?: string;
  registeredAt: string;
  isLead: boolean;
}

export interface FoodStallSlot {
  slot: number;
  departmentName: string;
  stallConcept?: string;
  members: FoodStallMember[];
  memberCount: number;
  maxMembers: number; // 5
  isFull: boolean;
  isOpen: boolean;
}

export interface QuizTeamMember {
  id: string;
  code: string;
  name: string;
  studentId: string;
  phone: string;
  email: string;
  institution: string;
  participantType: ParticipantType;
  utr?: string;
  amount: number;
  status: RegistrationStatus;
  receiptUrl?: string;
  registeredAt: string;
}

export interface QuizTeamSlot {
  slot: number; // 1 to 10
  teamName: string | null;
  members: QuizTeamMember[];
  memberCount: number;
  maxMembers: number; // 5
  isFull: boolean;
  isOpen: boolean;
}

export interface SelectedEventEntry {
  day: 'day_1' | 'day_2' | 'day_3' | 'tbd';
  dayLabel: string;
  id: string;
  slug: string;
  name: string;
}

export interface RegistrationEventsSummary {
  selectedEvents: SelectedEventEntry[];
  eventCount: number;
  isPassOnly: boolean;
  isMultiEvent: boolean;
  day1Event: SelectedEventEntry | null;
  day2Event: SelectedEventEntry | null;
  day3Event: SelectedEventEntry | null;
  summaryText: string;
}

export type ParticipationFilterMode =
  | 'all'
  | 'pass_only'
  | 'any_event'
  | 'single_event'
  | 'multi_event'
  | '2_events'
  | '3_events';

export interface RegistrationUpdateInput {
  full_name?: string;
  email?: string;
  mobile?: string;
  student_id_number?: string;
  participant_type?: ParticipantType;
  institution_name?: string;
  institution_location?: string | null;
  department?: string | null;
  course?: string;
  academic_year?: string;
  semester?: string | null;
  participation_category?: string | null;
  team_name?: string | null;
  team_details?: string | null;
  day_1_event_id?: string | null;
  day_2_event_id?: string | null;
  day_3_event_id?: string | null;
  event_specific_data?: Record<string, any>;
  registration_status?: RegistrationStatus;
  payment_method?: 'upi' | 'cash';
  amount_inr?: number;
  transaction_id?: string | null;
}

function isPassOnlyEventIdentifier(val?: string | null): boolean {
  if (!val) return false;
  const norm = String(val).trim().toLowerCase();
  return (
    norm === 'fest-3day-pass' ||
    norm === 'fest-pass' ||
    norm === 'none' ||
    norm === 'pass-only' ||
    norm === 'yunifest 2026 three-day pass' ||
    norm === 'yunifest 2026 pass'
  );
}

function findCatalogEvent(
  candidates: Array<string | undefined | null>,
  events: EventItem[]
): EventItem | undefined {
  for (const raw of candidates) {
    if (!raw) continue;
    const clean = String(raw).trim();
    if (!clean || isPassOnlyEventIdentifier(clean)) continue;
    const lower = clean.toLowerCase();
    const withoutPrefix = lower.replace(/^evt-/, '');

    const byIdOrSlug = events.find(
      (e) =>
        e.id.toLowerCase() === lower ||
        e.slug.toLowerCase() === lower ||
        e.slug.toLowerCase() === withoutPrefix ||
        `evt-${e.slug.toLowerCase()}` === lower
    );
    if (byIdOrSlug) return byIdOrSlug;
  }

  for (const raw of candidates) {
    if (!raw) continue;
    const clean = String(raw).trim().toLowerCase();
    if (!clean || isPassOnlyEventIdentifier(clean)) continue;
    const byName = events.find((e) => e.name.trim().toLowerCase() === clean);
    if (byName) return byName;
  }

  return undefined;
}

export function extractRegistrationEvents(
  reg: RegistrationRecord,
  events: EventItem[] = INITIAL_EVENTS
): RegistrationEventsSummary {
  const daySpecs: Array<{ key: 'day_1' | 'day_2' | 'day_3'; label: string }> = [
    { key: 'day_1', label: 'Day 1' },
    { key: 'day_2', label: 'Day 2' },
    { key: 'day_3', label: 'Day 3' },
  ];

  const byDayMap: Record<'day_1' | 'day_2' | 'day_3', SelectedEventEntry | null> = {
    day_1: null,
    day_2: null,
    day_3: null,
  };
  const selectedEvents: SelectedEventEntry[] = [];

  for (const { key, label } of daySpecs) {
    const dayMeta =
      reg.selected_events_by_day?.[key] ??
      (reg.event_specific_data as any)?.selectedEventsByDay?.[key];
    const rawDayId =
      key === 'day_1'
        ? reg.day_1_event_id
        : key === 'day_2'
        ? reg.day_2_event_id
        : reg.day_3_event_id;

    const metaId = typeof dayMeta === 'string' ? dayMeta : dayMeta?.id;
    const metaSlug = typeof dayMeta === 'object' && dayMeta ? dayMeta.slug : undefined;
    const metaName = typeof dayMeta === 'object' && dayMeta ? dayMeta.name : undefined;

    if (!rawDayId && !metaId && !metaSlug && !metaName) continue;

    const primaryRaw = rawDayId || metaId || metaSlug || metaName;
    if (isPassOnlyEventIdentifier(primaryRaw)) continue;

    const matched = findCatalogEvent([rawDayId, metaId, metaSlug, metaName], events);
    const id =
      matched?.id ||
      (rawDayId ? String(rawDayId).trim() : '') ||
      (metaId ? String(metaId).trim() : '') ||
      (metaSlug ? String(metaSlug).trim() : '');
    if (isPassOnlyEventIdentifier(id)) continue;

    const slug =
      matched?.slug ||
      (metaSlug ? String(metaSlug).trim() : '') ||
      (id.startsWith('evt-') ? id.slice(4) : '');
    const name = matched?.name || (metaName ? String(metaName).trim() : '') || id;
    if (!id && !slug && !name) continue;

    const entry: SelectedEventEntry = {
      day: key,
      dayLabel: label,
      id,
      slug,
      name,
    };
    byDayMap[key] = entry;
    selectedEvents.push(entry);
  }

  // Fallback for single/legacy records where day_* columns were not populated
  if (selectedEvents.length === 0 && reg.event_id && !isPassOnlyEventIdentifier(reg.event_id)) {
    const fallbackNameCandidate =
      reg.event_name && !isPassOnlyEventIdentifier(reg.event_name) ? reg.event_name : undefined;
    const matched = findCatalogEvent([reg.event_id, fallbackNameCandidate], events);
    const id = matched?.id || String(reg.event_id).trim();
    const slug = matched?.slug || (id.startsWith('evt-') ? id.slice(4) : '');
    const name = matched?.name || fallbackNameCandidate || id;
    const day = matched?.event_day || 'tbd';
    const dayLabel =
      day === 'day_1' ? 'Day 1' : day === 'day_2' ? 'Day 2' : day === 'day_3' ? 'Day 3' : 'Event';

    const entry: SelectedEventEntry = {
      day,
      dayLabel,
      id,
      slug,
      name,
    };
    if (day === 'day_1' || day === 'day_2' || day === 'day_3') {
      byDayMap[day] = entry;
    }
    selectedEvents.push(entry);
  }

  const eventCount = selectedEvents.length;
  return {
    selectedEvents,
    eventCount,
    isPassOnly: eventCount === 0,
    isMultiEvent: eventCount >= 2,
    day1Event: byDayMap.day_1,
    day2Event: byDayMap.day_2,
    day3Event: byDayMap.day_3,
    summaryText:
      eventCount === 0
        ? 'Pass Only (No Event)'
        : selectedEvents.map((e) => `${e.dayLabel}: ${e.name}`).join(' • '),
  };
}

export function matchesEventFilter(
  reg: RegistrationRecord,
  eventFilter: string,
  events: EventItem[] = INITIAL_EVENTS
): boolean {
  if (!eventFilter || eventFilter === 'all') return true;
  const summary = extractRegistrationEvents(reg, events);
  if (eventFilter === '__pass_only__') return summary.isPassOnly;
  if (eventFilter === '__multi_event__') return summary.isMultiEvent;

  const targetEvent = findCatalogEvent([eventFilter], events);
  const rawLower = eventFilter.trim().toLowerCase();
  const rawWithoutPrefix = rawLower.replace(/^evt-/, '');
  const targetKeys = new Set<string>([rawLower, rawWithoutPrefix, `evt-${rawWithoutPrefix}`]);

  if (targetEvent) {
    targetKeys.add(targetEvent.id.toLowerCase());
    targetKeys.add(targetEvent.slug.toLowerCase());
    targetKeys.add(`evt-${targetEvent.slug.toLowerCase()}`);
  }

  return summary.selectedEvents.some((ev) => {
    const idLower = ev.id.toLowerCase();
    const slugLower = ev.slug.toLowerCase();
    return (
      (idLower && (targetKeys.has(idLower) || targetKeys.has(idLower.replace(/^evt-/, '')))) ||
      (slugLower && targetKeys.has(slugLower)) ||
      (!!targetEvent && ev.name.trim().toLowerCase() === targetEvent.name.trim().toLowerCase())
    );
  });
}

export function matchesParticipationFilter(
  reg: RegistrationRecord,
  mode: ParticipationFilterMode,
  events: EventItem[] = INITIAL_EVENTS
): boolean {
  if (!mode || mode === 'all') return true;
  const summary = extractRegistrationEvents(reg, events);
  switch (mode) {
    case 'pass_only':
      return summary.eventCount === 0;
    case 'any_event':
      return summary.eventCount >= 1;
    case 'single_event':
      return summary.eventCount === 1;
    case 'multi_event':
      return summary.eventCount >= 2;
    case '2_events':
      return summary.eventCount === 2;
    case '3_events':
      return summary.eventCount === 3;
    default:
      return true;
  }
}

export const REGISTRATION_MODE_STORAGE_KEY = 'yunifest_registration_mode_v1';
export const REGISTRATION_CONFIG_EVENT_SLUG = '__registration_mode_config__';

export interface RegistrationModeConfig {
  passOnlyCash: boolean;       // Option 1: No event, Pass Only via Cash (+ PIN)
  passOnlyOnline: boolean;     // Option 2: No event, Pass Only via Online UPI
  registrationClosed: boolean; // Option 3: Full registration closed
  updatedAt?: string;
}

export const DEFAULT_REGISTRATION_MODE_CONFIG: RegistrationModeConfig = {
  passOnlyCash: false,
  passOnlyOnline: false,
  registrationClosed: false,
};

export function resolveRegistrationRules(config: RegistrationModeConfig) {
  const isClosed = Boolean(config.registrationClosed);
  const isPassOnly = !isClosed && (Boolean(config.passOnlyCash) || Boolean(config.passOnlyOnline));
  // If all three options are OFF -> Normal Full Mode (events + cash + online UPI).
  // If Pass-Only Cash and/or Pass-Only Online are ON -> only those toggled payment mode(s) remain active.
  const allowCash =
    !isClosed && (Boolean(config.passOnlyCash) || (!config.passOnlyCash && !config.passOnlyOnline));
  const allowOnline =
    !isClosed && (Boolean(config.passOnlyOnline) || (!config.passOnlyCash && !config.passOnlyOnline));

  return {
    isClosed,
    isPassOnly,
    allowCash,
    allowOnline,
    totalSteps: isPassOnly ? 3 : 4,
  };
}

class RegistrationStore {
  private events: EventItem[] = [];
  private registrations: RegistrationRecord[] = [];
  private registrationModeConfig: RegistrationModeConfig = { ...DEFAULT_REGISTRATION_MODE_CONFIG };

  constructor() {
    this.init();
  }

  private init() {
    try {
      const savedMode = localStorage.getItem(REGISTRATION_MODE_STORAGE_KEY);
      if (savedMode) {
        const parsedMode = JSON.parse(savedMode);
        this.registrationModeConfig = {
          passOnlyCash: Boolean(parsedMode.passOnlyCash),
          passOnlyOnline: Boolean(parsedMode.passOnlyOnline),
          registrationClosed: Boolean(parsedMode.registrationClosed),
          updatedAt: parsedMode.updatedAt,
        };
      }
    } catch {
      this.registrationModeConfig = { ...DEFAULT_REGISTRATION_MODE_CONFIG };
    }
    // Purge outdated event caches from previous versions to ensure new rules & eligibility apply
    try {
      localStorage.removeItem('yunifest_events_v1');
      localStorage.removeItem('yunifest_events_v2');
      localStorage.removeItem('yunifest_events_v3_2026');
      localStorage.removeItem('yunifest_events_v4_2026');
      localStorage.removeItem('yunifest_events_v5_2026');
      localStorage.removeItem(EVENT_OVERRIDES_KEY);
    } catch {
      // ignore
    }

    // Load events from LocalStorage or initialize with INITIAL_EVENTS
    const storedEvents = localStorage.getItem(EVENTS_STORAGE_KEY);
    if (storedEvents) {
      try {
        const parsed = JSON.parse(storedEvents);
        // Verify that latest Day 1 events (including Day 1 Buzzer Round Quiz cap 10) are present
        const hasLatestEvents = Array.isArray(parsed) && 
          parsed.some((e: EventItem) => e.slug === 'model-presentation' && e.name === 'Model Representation') &&
          parsed.some((e: EventItem) => e.slug === 'poster-making' && e.name === 'Poster Making') &&
          parsed.some((e: EventItem) => e.slug === 'quiz-competition' && e.event_day === 'day_1' && e.name === 'Buzzer Round Quiz' && e.capacity === 10);
        if (hasLatestEvents) {
          this.events = parsed;
        } else {
          this.events = INITIAL_EVENTS;
          this.saveEvents();
        }
      } catch {
        this.events = INITIAL_EVENTS;
        this.saveEvents();
      }
    } else {
      this.events = INITIAL_EVENTS;
      this.saveEvents();
    }

    // Registrations Initialization:
    // If Supabase is configured, live database is the single source of truth.
    // Purge any legacy sample mock data from localStorage if present.
    const storedRegistrations = localStorage.getItem(REGISTRATIONS_STORAGE_KEY);
    if (isSupabaseConfigured) {
      if (storedRegistrations && (storedRegistrations.includes('reg-sample-') || storedRegistrations.includes('Aman Kumar Verma') || storedRegistrations.includes('Priya Sundaram'))) {
        localStorage.removeItem(REGISTRATIONS_STORAGE_KEY);
        this.registrations = [];
      } else if (storedRegistrations) {
        try {
          this.registrations = JSON.parse(storedRegistrations);
        } catch {
          this.registrations = [];
        }
      } else {
        this.registrations = [];
      }
    } else {
      if (storedRegistrations) {
        try {
          this.registrations = JSON.parse(storedRegistrations);
        } catch {
          this.registrations = SAMPLE_REGISTRATIONS;
        }
      } else {
        this.registrations = SAMPLE_REGISTRATIONS;
        localStorage.setItem(REGISTRATIONS_STORAGE_KEY, JSON.stringify(this.registrations));
      }
    }
  }

  private saveEvents() {
    localStorage.setItem(EVENTS_STORAGE_KEY, JSON.stringify(this.events));
  }

  private saveRegistrations() {
    try {
      localStorage.setItem(REGISTRATIONS_STORAGE_KEY, JSON.stringify(this.registrations));
    } catch (err) {
      console.warn('Local registration cache skipped (storage quota):', err);
    }
  }

  // Clear local storage cache
  clearLocalCache() {
    this.registrations = [];
    localStorage.removeItem(REGISTRATIONS_STORAGE_KEY);
  }

  // Local event parameter overrides (persists admin changes reliably)
  private loadEventOverrides(): Record<string, Partial<EventItem>> {
    try {
      const raw = localStorage.getItem(EVENT_OVERRIDES_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  private saveEventOverride(event: EventItem) {
    try {
      const overrides = this.loadEventOverrides();
      if (event.id) overrides[event.id] = event;
      if (event.slug) overrides[event.slug] = event;
      localStorage.setItem(EVENT_OVERRIDES_KEY, JSON.stringify(overrides));
    } catch (err) {
      console.warn('Failed to save event override:', err);
    }
  }

  private parseModeConfigRow(row: any): RegistrationModeConfig | null {
    if (!row) return null;
    try {
      const parsed = typeof row.description === 'string' ? JSON.parse(row.description) : row.description;
      if (parsed && typeof parsed === 'object') {
        const next: RegistrationModeConfig = {
          passOnlyCash: Boolean(parsed.passOnlyCash),
          passOnlyOnline: Boolean(parsed.passOnlyOnline),
          registrationClosed: Boolean(parsed.registrationClosed),
          updatedAt: parsed.updatedAt || row.updated_at,
        };
        this.registrationModeConfig = next;
        localStorage.setItem(REGISTRATION_MODE_STORAGE_KEY, JSON.stringify(next));
        return next;
      }
    } catch {
      // ignore invalid JSON in config row
    }
    return null;
  }

  getRegistrationModeConfig(): RegistrationModeConfig {
    return { ...this.registrationModeConfig };
  }

  async fetchRegistrationModeConfig(): Promise<RegistrationModeConfig> {
    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('events')
          .select('id, slug, description, registration_open, updated_at')
          .eq('slug', REGISTRATION_CONFIG_EVENT_SLUG)
          .maybeSingle();

        if (!error && data) {
          const parsed = this.parseModeConfigRow(data);
          if (parsed) return parsed;
        }
      } catch (err) {
        console.warn('Supabase fetchRegistrationModeConfig fallback:', err);
      }
    }
    return this.getRegistrationModeConfig();
  }

  async updateRegistrationModeConfig(
    nextConfig: RegistrationModeConfig
  ): Promise<{ success: boolean; cloudSynced: boolean; error?: string }> {
    const nowIso = new Date().toISOString();
    const normalized: RegistrationModeConfig = {
      passOnlyCash: Boolean(nextConfig.passOnlyCash),
      passOnlyOnline: Boolean(nextConfig.passOnlyOnline),
      registrationClosed: Boolean(nextConfig.registrationClosed),
      updatedAt: nowIso,
    };

    this.registrationModeConfig = normalized;
    try {
      localStorage.setItem(REGISTRATION_MODE_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // ignore storage quota errors
    }

    let cloudSynced = false;
    let cloudError: string | undefined;

    if (isSupabaseConfigured) {
      try {
        const { data: existingRow, error: lookupErr } = await supabase
          .from('events')
          .select('id, slug')
          .eq('slug', REGISTRATION_CONFIG_EVENT_SLUG)
          .maybeSingle();

        if (lookupErr) {
          cloudError = lookupErr.message;
        } else if (existingRow) {
          const { data: updData, error: updErr } = await supabase
            .from('events')
            .update({
              description: JSON.stringify(normalized),
              registration_open: !normalized.registrationClosed,
              updated_at: nowIso,
            })
            .eq('slug', REGISTRATION_CONFIG_EVENT_SLUG)
            .select();

          if (updErr) {
            cloudError = updErr.message;
          } else if (updData && updData.length > 0) {
            cloudSynced = true;
          } else {
            cloudError = 'Supabase update affected 0 rows. Run supabase/fix_events_rls.sql in Supabase Dashboard.';
          }
        } else {
          const { data: insData, error: insErr } = await supabase
            .from('events')
            .insert({
              slug: REGISTRATION_CONFIG_EVENT_SLUG,
              name: 'System Registration Mode Config',
              description: JSON.stringify(normalized),
              category: 'special',
              event_day: 'tbd',
              timing_display: 'System Config',
              venue: 'Admin Portal',
              registration_open: !normalized.registrationClosed,
              eligible_participant_types: 'all',
              capacity: null,
              capacity_unit: 'participants',
              rules: [],
              student_coordinator: 'System',
              faculty_coordinator: 'System',
              icon_name: 'ShieldCheck',
              accent_color: 'gold',
            })
            .select();

          if (insErr) {
            cloudError = insErr.message;
          } else if (insData && insData.length > 0) {
            cloudSynced = true;
          }
        }
      } catch (err: any) {
        cloudError = err?.message || 'Network error syncing registration config to Supabase';
      }
    }

    return { success: true, cloudSynced, error: cloudError };
  }

  // Fetch events list
  async getEvents(): Promise<EventItem[]> {
    const overrides = this.loadEventOverrides();

    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('events')
          .select('*')
          .order('name');
        if (!error && data && data.length > 0) {
          const rawRows = data as EventItem[];
          const configRow = rawRows.find((r) => r.slug === REGISTRATION_CONFIG_EVENT_SLUG);
          if (configRow) {
            this.parseModeConfigRow(configRow);
          }

          const dbEvents = rawRows.filter((r) => r.slug !== REGISTRATION_CONFIG_EVENT_SLUG);
          // Merge Supabase events with any local overrides so admin edits persist
          this.events = dbEvents.map(evt => {
            const override = overrides[evt.id] || (evt.slug ? overrides[evt.slug] : undefined);
            return override ? { ...evt, ...override } : evt;
          });
          this.saveEvents();
          return [...this.events];
        }
      } catch (err) {
        console.warn('Supabase getEvents fallback to local store:', err);
      }
    }

    // Fallback: apply overrides to local events
    this.events = this.events
      .filter((evt) => evt.slug !== REGISTRATION_CONFIG_EVENT_SLUG)
      .map(evt => {
        const override = overrides[evt.id] || (evt.slug ? overrides[evt.slug] : undefined);
        return override ? { ...evt, ...override } : evt;
      });
    return [...this.events];
  }

  // Get specific event by slug or id
  getEventBySlugOrId(identifier: string): EventItem | undefined {
    if (!identifier) return undefined;
    const clean = identifier.trim();
    const withoutPrefix = clean.replace(/^evt-/, '');

    // Safety fallback for 3-day composite festival pass
    if (clean === 'fest-3day-pass' || clean === 'fest-pass') {
      return {
        id: 'fest-3day-pass',
        slug: 'fest-3day-pass',
        name: 'YUNIFEST 2026 Three-Day Pass',
        description: 'All-access 3-day festival pass with full admission to competitions and cultural nights.',
        category: 'cultural',
        event_day: 'tbd',
        timing_display: 'Dec 10, 11 & 12, 2026',
        venue: 'YBN University Main Campus',
        registration_open: true,
        eligible_participant_types: 'all',
        capacity: null,
        capacity_unit: 'participants',
        rules: [],
        student_coordinator: 'Organizing Committee',
        faculty_coordinator: 'Faculty Mentors',
        icon_name: 'Sparkles',
        accent_color: 'gold',
        created_at: new Date().toISOString()
      };
    }

    return this.events.find(e => 
      e.slug === clean || 
      e.id === clean || 
      e.slug === withoutPrefix ||
      `evt-${e.slug}` === clean
    );
  }

  // Update event details (Admin feature)
  async updateEvent(updatedEvent: EventItem): Promise<{ success: boolean; cloudSynced: boolean; error?: string }> {
    const targetSlug = updatedEvent.slug || (updatedEvent.id ? updatedEvent.id.replace(/^evt-/, '') : '');
    const index = this.events.findIndex(e => 
      e.id === updatedEvent.id || 
      e.slug === updatedEvent.slug ||
      (targetSlug && e.slug === targetSlug)
    );
    if (index === -1) {
      return { success: false, cloudSynced: false, error: 'Event not found in directory' };
    }

    const current = this.events[index];
    const merged: EventItem = {
      ...current,
      ...updatedEvent,
      id: current.id || updatedEvent.id,
      slug: current.slug || updatedEvent.slug || targetSlug,
      updated_at: new Date().toISOString()
    };

    this.events[index] = merged;
    this.saveEvents();
    this.saveEventOverride(merged);

    let cloudSynced = false;
    let cloudError: string | undefined = undefined;

    if (isSupabaseConfigured) {
      try {
        const payload = {
          name: merged.name,
          description: merged.description,
          category: merged.category,
          event_day: merged.event_day,
          timing_display: merged.timing_display,
          venue: merged.venue,
          registration_open: merged.registration_open,
          eligible_participant_types: merged.eligible_participant_types,
          capacity: merged.capacity,
          capacity_unit: merged.capacity_unit,
          rules: merged.rules,
          student_coordinator: merged.student_coordinator,
          faculty_coordinator: merged.faculty_coordinator,
          updated_at: merged.updated_at
        };

        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(merged.id);
        let query = supabase.from('events').update(payload);
        if (isUuid) {
          query = query.eq('id', merged.id);
        } else if (merged.slug) {
          query = query.eq('slug', merged.slug);
        } else {
          query = query.eq('id', merged.id);
        }

        const { data, error } = await query.select();
        if (error) {
          console.warn('Supabase updateEvent error:', error);
          cloudError = error.message;
        } else if (data && data.length > 0) {
          cloudSynced = true;
          this.events[index] = data[0] as EventItem;
          this.saveEvents();
          this.saveEventOverride(this.events[index]);
        } else {
          console.warn('Supabase updateEvent affected 0 rows (RLS update policy may need fix_events_rls.sql)');
          cloudError = 'Database update policy blocked cloud sync. Run supabase/fix_events_rls.sql in Supabase Dashboard.';
        }
      } catch (err: any) {
        console.warn('Supabase updateEvent error:', err);
        cloudError = err.message || 'Error updating event in Supabase';
      }
    }

    return { success: true, cloudSynced, error: cloudError };
  }

  // Get current registration count for an event
  getRegistrationCount(eventId: string): number {
    const event = this.getEventBySlugOrId(eventId);
    if (event?.slug === 'treasure-hunting' || eventId === 'evt-treasure-hunting' || eventId === 'treasure-hunting') {
      const slots = this.getTreasureHuntingTeams();
      return slots.filter(s => s.teamName !== null).length;
    }
    if (event?.slug === 'quiz-competition' || eventId === 'evt-quiz-competition' || eventId === 'quiz-competition' || eventId === '0d1d1fed-e188-4862-ad60-22e365a3d7d3') {
      const slots = this.getQuizTeams();
      return slots.filter(s => s.teamName !== null).length;
    }
    const validIds = new Set<string>([eventId]);
    if (event) {
      if (event.id) validIds.add(event.id);
      if (event.slug) validIds.add(event.slug);
      if (event.slug) validIds.add(`evt-${event.slug}`);
    }
    return this.registrations.filter(r => validIds.has(r.event_id) && r.registration_status !== 'rejected').length;
  }

  // Check capacity limit
  checkCapacityAvailable(eventId: string): { available: boolean; currentCount: number; maxCapacity: number | null } {
    const event = this.getEventBySlugOrId(eventId);
    if (event?.slug === 'treasure-hunting' || eventId === 'evt-treasure-hunting' || eventId === 'treasure-hunting') {
      const slots = this.getTreasureHuntingTeams();
      const occupiedTeams = slots.filter(s => s.teamName !== null);
      // Available if fewer than 6 teams OR if any team has < 5 members
      const hasOpenSpot = occupiedTeams.length < 6 || occupiedTeams.some(s => s.memberCount < 5);
      return {
        available: hasOpenSpot,
        currentCount: occupiedTeams.length,
        maxCapacity: 6
      };
    }
    if (event?.slug === 'quiz-competition' || eventId === 'evt-quiz-competition' || eventId === 'quiz-competition' || eventId === '0d1d1fed-e188-4862-ad60-22e365a3d7d3') {
      const slots = this.getQuizTeams();
      const occupiedTeams = slots.filter(s => s.teamName !== null);
      const maxCap = event?.capacity || 10;
      // Available if fewer than maxCap teams OR if any team still has < 5 members
      const hasOpenSpot = occupiedTeams.length < maxCap || occupiedTeams.some(s => s.memberCount < 5);
      return {
        available: hasOpenSpot,
        currentCount: occupiedTeams.length,
        maxCapacity: maxCap
      };
    }
    const currentCount = this.getRegistrationCount(eventId);
    if (!event || event.capacity === null) {
      return { available: true, currentCount, maxCapacity: null };
    }
    return {
      available: currentCount < event.capacity,
      currentCount,
      maxCapacity: event.capacity
    };
  }

  // Shared UTR format + uniqueness verification (local cache + Supabase)
  async checkUtrAvailability(utr: string): Promise<{ available: boolean; error?: string }> {
    const cleanUtr = (utr || '').trim();
    if (!/^\d{12}$/.test(cleanUtr)) {
      return {
        available: false,
        error: `Only a valid 12-digit numeric UTR number is allowed (received "${cleanUtr || 'empty'}"). Transaction IDs with letters or invalid length are not accepted.`
      };
    }

    const isDuplicateLocal = this.registrations.some(
      r => r.transaction_id && r.transaction_id.trim() === cleanUtr
    );
    if (isDuplicateLocal) {
      return {
        available: false,
        error: `UTR Number "${cleanUtr}" has already been used for another registration. Every registration must have a unique 12-digit UTR.`
      };
    }

    if (isSupabaseConfigured) {
      try {
        const { data: existingTxn } = await supabase
          .from('registrations')
          .select('id, registration_code')
          .ilike('transaction_id', cleanUtr)
          .limit(1);

        if (existingTxn && existingTxn.length > 0) {
          return {
            available: false,
            error: `UTR Number "${cleanUtr}" has already been submitted for registration ${existingTxn[0].registration_code}. Duplicate payment references are not allowed.`
          };
        }
      } catch (err) {
        console.warn('Supabase remote txn check note:', err);
      }
    }

    return { available: true };
  }

  // Verify organizer Cash Mode authorization PIN strictly from environment config
  private getConfiguredCashPin(): string {
    return (
      import.meta.env.YUNIFEST_CASH_MODE_PIN ||
      import.meta.env.VITE_CASH_MODE_PIN ||
      ''
    ).trim();
  }

  isCashModeConfigured(): boolean {
    return this.getConfiguredCashPin().length > 0;
  }

  verifyCashModePin(pin: string): boolean {
    const expectedPin = this.getConfiguredCashPin();
    return Boolean(expectedPin && pin && pin.trim() === expectedPin);
  }

  // Submit a new registration
  async submitRegistration(
    input: Omit<RegistrationRecord, 'id' | 'registration_code' | 'created_at' | 'registration_status'> & { cash_pin?: string }
  ): Promise<{ success: boolean; data?: RegistrationRecord; error?: string }> {
    const { cash_pin, ...registrationInput } = input;
    const isCashPayment = registrationInput.payment_method === 'cash';

    const liveModeConfig = isSupabaseConfigured
      ? await this.fetchRegistrationModeConfig()
      : this.getRegistrationModeConfig();
    const modeRules = resolveRegistrationRules(liveModeConfig);

    if (modeRules.isClosed) {
      return {
        success: false,
        error: 'Festival registration is currently closed by the organizers.',
      };
    }

    if (isCashPayment && !modeRules.allowCash) {
      return {
        success: false,
        error: 'Cash registration is currently turned off. Please use Online UPI payment.',
      };
    }

    if (!isCashPayment && !modeRules.allowOnline) {
      return {
        success: false,
        error: 'Online UPI registration is currently closed. Only Cash Counter registration with an authorized PIN is allowed.',
      };
    }

    const event = this.getEventBySlugOrId(registrationInput.event_id);
    if (!event) {
      return { success: false, error: "Selected event not found." };
    }

    if (!event.registration_open) {
      return { success: false, error: `Registration for ${event.name} is currently closed.` };
    }

    // Check eligibility
    if (registrationInput.participant_type === 'outside_student' && event.eligible_participant_types === 'ybn_only') {
      return { success: false, error: `This event is restricted to bonafide YBN University students only.` };
    }

    // Refresh live registrations before enforcing Quiz team cap (10 teams max, 5 members/team)
    if ((event.slug === 'quiz-competition' || event.id === 'evt-quiz-competition') && isSupabaseConfigured) {
      await this.getRegistrations();
    }

    // Capacity verification
    const capacityStatus = this.checkCapacityAvailable(registrationInput.event_id);
    if (!capacityStatus.available) {
      return {
        success: false,
        error: `Registration capacity reached for ${event.name} (${capacityStatus.currentCount}/${capacityStatus.maxCapacity} ${event.capacity_unit}).`
      };
    }

    if (event.slug === 'quiz-competition' || event.id === 'evt-quiz-competition') {
      const targetQuizTeam = ((registrationInput.event_specific_data as any)?.quizTeamName || registrationInput.team_name || '').trim();
      if (targetQuizTeam) {
        const quizCheck = this.canJoinQuizTeam(targetQuizTeam);
        if (!quizCheck.allowed) {
          return {
            success: false,
            error: quizCheck.reason || `Team "${targetQuizTeam}" cannot accept additional members.`
          };
        }
      }
    }

    // 1. Mobile number validation (strictly 10 digits)
    const cleanMobile = registrationInput.mobile.replace(/\D/g, '');
    if (cleanMobile.length !== 10) {
      return { 
        success: false, 
        error: `Mobile number must be exactly 10 digits (received ${cleanMobile.length} digits).` 
      };
    }

    // 2. Payment verification: Cash Mode PIN + amount OR 12-digit numeric UTR uniqueness
    if (isCashPayment) {
      if (!this.isCashModeConfigured()) {
        return {
          success: false,
          error: 'Cash Mode PIN is not configured in environment variables (YUNIFEST_CASH_MODE_PIN).',
        };
      }
      if (!this.verifyCashModePin(cash_pin || '')) {
        return {
          success: false,
          error: 'Invalid Cash Mode PIN. Please enter the authorized organizer PIN to complete cash payment.',
        };
      }
      const cashAmt = Number(registrationInput.amount_inr);
      if (!Number.isFinite(cashAmt) || cashAmt <= 0) {
        return {
          success: false,
          error: 'Please enter a valid positive cash amount in INR.',
        };
      }
    } else {
      const utrCheck = await this.checkUtrAvailability(registrationInput.transaction_id || '');
      if (!utrCheck.available) {
        return {
          success: false,
          error: utrCheck.error,
        };
      }
    }

    // 3. Student ID & Email duplicate check
    const cleanStudentId = registrationInput.student_id_number.trim().toLowerCase();
    const cleanEmail = registrationInput.email.trim().toLowerCase();

    const isDuplicate = this.registrations.some(
      r => r.event_id === registrationInput.event_id &&
           (r.student_id_number.trim().toLowerCase() === cleanStudentId ||
            r.email.trim().toLowerCase() === cleanEmail)
    );

    if (isDuplicate) {
      return {
        success: false,
        error: `A registration with ID "${registrationInput.student_id_number}" or email "${registrationInput.email}" already exists for this event.`
      };
    }

    const amount_inr = registrationInput.amount_inr || (registrationInput.participant_type === 'ybn_student' ? 399 : 499);
    const nowIso = new Date().toISOString();
    // Cash registrations with verified PIN get immediate confirmation token; UPI stays pending manual statement check
    const tempCode = `PENDING-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    const newRecord: RegistrationRecord = {
      ...registrationInput,
      amount_inr,
      payment_method: isCashPayment ? 'cash' : 'upi',
      transaction_id: isCashPayment ? undefined : registrationInput.transaction_id,
      payment_screenshot_url: isCashPayment ? undefined : registrationInput.payment_screenshot_url,
      id: "reg-" + Date.now().toString(36) + "-" + Math.random().toString(36).substring(2, 7),
      registration_code: isCashPayment ? generateRegistrationCode() : tempCode,
      event_name: event.name,
      registration_status: isCashPayment ? "confirmed" : "pending",
      payment_timestamp: registrationInput.payment_timestamp || nowIso,
      payment_verified_at: isCashPayment ? nowIso : undefined,
      payment_verified_by: isCashPayment ? 'Cash Counter (PIN Verified)' : undefined,
      created_at: nowIso
    };


    // Save to memory and local storage
    this.registrations.unshift(newRecord);
    this.saveRegistrations();

    // If Supabase is connected, attempt remote insert with idempotent recovery & transient retry
    if (isSupabaseConfigured) {
      const rollbackOptimisticRecord = () => {
        this.registrations = this.registrations.filter(r => r.id !== newRecord.id);
        this.saveRegistrations();
      };

      const isTransientNetworkError = (msg?: string) => {
        const lower = (msg || '').toLowerCase();
        return (
          lower.includes('failed to fetch') ||
          lower.includes('networkerror') ||
          lower.includes('load failed') ||
          lower.includes('timed out') ||
          lower.includes('fetch failed') ||
          lower.includes('network')
        );
      };

      const findSavedByCode = async (code: string) => {
        try {
          const { data: existingRows, error: findErr } = await supabase
            .from('registrations')
            .select('*')
            .eq('registration_code', code)
            .limit(1);
          if (!findErr && existingRows && existingRows.length > 0) {
            return existingRows[0];
          }
        } catch {
          // ignore lookup failure during recovery check
        }
        return null;
      };

      try {
        // Resolve event ID: if database uses UUIDs, map by slug or name
        let dbEventId = newRecord.event_id;
        const matchingEvent = this.events.find(e => 
          e.id === newRecord.event_id || 
          e.slug === newRecord.event_id || 
          (event && (e.slug === event.slug || e.name === event.name))
        );
        if (matchingEvent && matchingEvent.id) {
          dbEventId = matchingEvent.id;
        }

        const dayEvents = (newRecord.event_specific_data as any)?.selectedEventsByDay || {};
        const squadList = (newRecord.event_specific_data as any)?.squadMembers || [];
        const rampTheme = (newRecord.event_specific_data as any)?.rampWalkTheme || null;
        const iksFmt = (newRecord.event_specific_data as any)?.iksFormat || null;
        const faceArt = (newRecord.event_specific_data as any)?.faceArtCategory || null;

        const basePayload = {
          registration_code: newRecord.registration_code,
          event_id: dbEventId,
          participant_type: newRecord.participant_type,
          full_name: newRecord.full_name,
          email: newRecord.email,
          mobile: newRecord.mobile.replace(/\D/g, '').slice(0, 10),
          institution_name: newRecord.institution_name,
          institution_location: newRecord.institution_location || null,
          department: newRecord.department || null,
          course: newRecord.course,
          academic_year: newRecord.academic_year,
          semester: newRecord.semester || null,
          student_id_number: newRecord.student_id_number,
          id_card_confirmed: newRecord.id_card_confirmed,
          participation_category: newRecord.participation_category || null,
          team_name: newRecord.team_name || null,
          team_details: newRecord.team_details || null,
          event_specific_data: newRecord.event_specific_data || {},
          consent: newRecord.consent,
          registration_status: newRecord.registration_status,
          amount_inr: newRecord.amount_inr,
          payment_method: newRecord.payment_method || 'upi',
          transaction_id: newRecord.payment_method === 'cash' ? null : (newRecord.transaction_id || null),
          payment_screenshot_url: newRecord.payment_method === 'cash' ? null : (newRecord.payment_screenshot_url || null),
          payment_timestamp: newRecord.payment_timestamp || null,
          payment_verified_at: newRecord.payment_verified_at || null,
          payment_verified_by: newRecord.payment_verified_by || null,
          selected_events_by_day: dayEvents,
          day_1_event_id: dayEvents.day_1?.id || null,
          day_2_event_id: dayEvents.day_2?.id || null,
          day_3_event_id: dayEvents.day_3?.id || null,
          gaming_squad_members: squadList,
          ramp_walk_theme: rampTheme,
          iks_presentation_format: iksFmt,
          face_art_category: faceArt,
        };

        let lastError: any = null;
        let savedRow: any = null;

        for (let attempt = 0; attempt < 2; attempt++) {
          if (attempt > 0) {
            const recovered = await findSavedByCode(newRecord.registration_code);
            if (recovered) {
              savedRow = recovered;
              lastError = null;
              break;
            }
            await new Promise((resolve) => setTimeout(resolve, 750));
          }

          const { data, error } = await supabase
            .from('registrations')
            .insert(basePayload)
            .select();

          if (!error) {
            savedRow = data && data.length > 0 ? data[0] : null;
            lastError = null;
            break;
          }

          lastError = error;

          // If unique violation happened (e.g., attempt 1 succeeded before response dropped), recover saved row by code
          if (error.code === '23505') {
            const recovered = await findSavedByCode(newRecord.registration_code);
            if (recovered && recovered.email?.trim().toLowerCase() === cleanEmail) {
              savedRow = recovered;
              lastError = null;
              break;
            }

            const errText = `${error.message || ''} ${error.details || ''} ${error.hint || ''}`.toLowerCase();
            if (errText.includes('registration_code') && isCashPayment && attempt === 0) {
              const freshCode = generateRegistrationCode();
              newRecord.registration_code = freshCode;
              basePayload.registration_code = freshCode;
              this.saveRegistrations();
              continue;
            }
            break;
          }

          if (!isTransientNetworkError(error.message)) {
            break;
          }
        }

        if (lastError) {
          console.error('Supabase insert error:', lastError.message, lastError);
          rollbackOptimisticRecord();

          if (lastError.code === '23505') {
            const errText = `${lastError.message || ''} ${lastError.details || ''} ${lastError.hint || ''}`.toLowerCase();
            if (errText.includes('transaction_id') || errText.includes('uq_registrations_transaction_id')) {
              return {
                success: false,
                error: `UTR Number "${newRecord.transaction_id}" has already been used for another registration. Duplicate UTR numbers are not allowed.`
              };
            }
            return {
              success: false,
              error: `A registration with ID "${newRecord.student_id_number}" or email "${newRecord.email}" already exists for this event.`
            };
          }

          if (isTransientNetworkError(lastError.message)) {
            return {
              success: false,
              error: `Network connection failed while saving to Supabase (${lastError.message}). Check campus Wi-Fi / hotspot and tap Confirm again.`
            };
          }

          return {
            success: false,
            error: `Failed to save to Supabase: ${lastError.message}`
          };
        }

        if (savedRow) {
          const hydrated = this.hydrateRecord(savedRow);
          const idx = this.registrations.findIndex(r => r.id === newRecord.id);
          if (idx !== -1) this.registrations[idx] = hydrated;
          this.saveRegistrations();
          console.log('Successfully saved registration');
          return { success: true, data: hydrated };
        }
        console.log('Successfully saved registration');
      } catch (err: any) {
        console.error('Supabase remote push failed:', err);
        const recovered = await findSavedByCode(newRecord.registration_code);
        if (recovered) {
          const hydrated = this.hydrateRecord(recovered);
          const idx = this.registrations.findIndex(r => r.id === newRecord.id);
          if (idx !== -1) this.registrations[idx] = hydrated;
          this.saveRegistrations();
          return { success: true, data: hydrated };
        }
        rollbackOptimisticRecord();
        return {
          success: false,
          error: `Network error saving to Supabase: ${err.message || 'Check your internet connection'}`
        };
      }
    }

    return { success: true, data: newRecord };
  }

  getCachedRegistrations(): RegistrationRecord[] {
    return [...this.registrations];
  }

  // Fast first-page / paginated fetch (20 rows per page) to keep admin initial load fast
  async getRegistrationsPage(
    page = 1,
    pageSize = 20
  ): Promise<{ records: RegistrationRecord[]; totalCount: number }> {
    const safePage = Math.max(1, page);
    const safeSize = Math.max(1, pageSize);
    const from = (safePage - 1) * safeSize;
    const to = from + safeSize - 1;

    if (isSupabaseConfigured) {
      try {
        const result = await supabase
          .from('registrations')
          .select('*', { count: 'exact' })
          .order('created_at', { ascending: false })
          .range(from, to);

        if (!result.error && Array.isArray(result.data)) {
          const mapped: RegistrationRecord[] = result.data.map((d: any) => ({
            ...d,
            event_name: this.getEventBySlugOrId(d.event_id)?.name || 'YUNIFEST 2026 Pass',
          }));
          if (safePage === 1 && this.registrations.length === 0 && mapped.length > 0) {
            this.registrations = mapped;
          }
          return {
            records: mapped,
            totalCount: typeof result.count === 'number' ? result.count : mapped.length,
          };
        } else if (result.error) {
          console.warn('Supabase paginated query error:', result.error);
        }
      } catch (err) {
        console.warn('Supabase getRegistrationsPage fallback to local:', err);
      }
    }

    return {
      records: this.registrations.slice(from, to + 1),
      totalCount: this.registrations.length,
    };
  }

  // Get all registrations in chunks (Admin full sync after Page 1 paints)
  async getRegistrations(): Promise<RegistrationRecord[]> {
    if (isSupabaseConfigured) {
      try {
        const CHUNK_SIZE = 500;
        const allRows: any[] = [];
        let offset = 0;

        while (true) {
          const result = await supabase
            .from('registrations')
            .select('*')
            .order('created_at', { ascending: false })
            .range(offset, offset + CHUNK_SIZE - 1);

          if (result.error) {
            console.warn('Supabase query error:', result.error);
            if (allRows.length === 0) {
              return [...this.registrations];
            }
            break;
          }

          const batch = Array.isArray(result.data) ? result.data : [];
          allRows.push(...batch);
          if (batch.length < CHUNK_SIZE) {
            break;
          }
          offset += CHUNK_SIZE;
        }

        const mapped: RegistrationRecord[] = allRows.map((d: any) => ({
          ...d,
          event_name: this.getEventBySlugOrId(d.event_id)?.name || 'YUNIFEST 2026 Pass',
        }));
        this.registrations = mapped;
        this.saveRegistrations();
        return mapped;
      } catch (err) {
        console.warn('Supabase getRegistrations fallback to local:', err);
      }
    }
    return [...this.registrations];
  }

  // Update registration status (Admin)
  async updateRegistrationStatus(regId: string, status: RegistrationStatus): Promise<boolean> {
    const key = (regId || '').trim();
    const reg = this.registrations.find(
      (r) => r.id === key || r.registration_code?.toLowerCase() === key.toLowerCase()
    );
    if (!reg) return false;

    reg.registration_status = status;

    // Generate official registration token when admin confirms payment
    if (status === 'confirmed') {
      if (!reg.registration_code || reg.registration_code.startsWith('PENDING-')) {
        reg.registration_code = generateRegistrationCode();
      }
      reg.payment_verified_at = reg.payment_verified_at || new Date().toISOString();
      reg.payment_verified_by = reg.payment_verified_by || 'Payment Verification Desk';
    }
    reg.updated_at = new Date().toISOString();
    this.saveRegistrations();

    if (isSupabaseConfigured) {
      try {
        const updatePayload: Record<string, unknown> = { 
          registration_status: status, 
          updated_at: reg.updated_at 
        };
        if (status === 'confirmed') {
          updatePayload.registration_code = reg.registration_code;
          updatePayload.payment_verified_at = reg.payment_verified_at;
          updatePayload.payment_verified_by = reg.payment_verified_by;
        }
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(reg.id);
        const query = supabase.from('registrations').update(updatePayload);
        if (isUuid) {
          await query.eq('id', reg.id);
        } else {
          await query.eq('registration_code', reg.registration_code);
        }
      } catch (err) {
        console.warn('Supabase update status failed:', err);
      }
    }

    return true;
  }

  // Exact lookup by registration_code (or UUID id) for Admin Code Edit
  async findRegistrationByCode(codeOrId: string): Promise<RegistrationRecord | null> {
    const key = (codeOrId || '').trim();
    if (!key) return null;
    const lower = key.toLowerCase();

    let match = this.registrations.find(
      (r) => r.registration_code?.toLowerCase() === lower || r.id.toLowerCase() === lower
    );

    if (!match && isSupabaseConfigured) {
      const latest = await this.getRegistrations();
      match = latest.find(
        (r) => r.registration_code?.toLowerCase() === lower || r.id.toLowerCase() === lower
      );
    }

    return match || null;
  }

  // Full registration data update (Admin Edit by Registration Code / Modal)
  async updateRegistrationDetails(
    regIdOrCode: string,
    updates: RegistrationUpdateInput
  ): Promise<{ success: boolean; data?: RegistrationRecord; error?: string }> {
    const key = (regIdOrCode || '').trim();
    if (!key) {
      return { success: false, error: 'Missing registration ID or registration code.' };
    }

    const existing = await this.findRegistrationByCode(key);
    if (!existing) {
      return { success: false, error: `Registration "${key}" was not found.` };
    }

    const nextFullName = (updates.full_name ?? existing.full_name ?? '').trim();
    if (!nextFullName) {
      return { success: false, error: 'Full name cannot be empty.' };
    }

    const nextEmail = (updates.email ?? existing.email ?? '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      return { success: false, error: 'Please provide a valid email address.' };
    }

    const cleanMobile = (updates.mobile ?? existing.mobile ?? '').replace(/\D/g, '');
    if (cleanMobile.length !== 10) {
      return {
        success: false,
        error: `Mobile number must be exactly 10 digits (received ${cleanMobile.length} digits).`,
      };
    }

    const nextStudentId = (updates.student_id_number ?? existing.student_id_number ?? '').trim();
    if (!nextStudentId) {
      return { success: false, error: 'Student ID / Roll Number cannot be empty.' };
    }

    const nextParticipantType = updates.participant_type ?? existing.participant_type;
    const nextPaymentMethod = updates.payment_method ?? existing.payment_method ?? 'upi';
    const nextAmount =
      updates.amount_inr !== undefined
        ? Number(updates.amount_inr)
        : Number(existing.amount_inr || (nextParticipantType === 'ybn_student' ? 399 : 499));
    if (!Number.isFinite(nextAmount) || nextAmount <= 0) {
      return { success: false, error: 'Fee amount must be a positive number.' };
    }

    let nextUtr: string | undefined = existing.transaction_id;
    if (nextPaymentMethod === 'cash') {
      nextUtr = undefined;
    } else if (updates.transaction_id !== undefined) {
      const cleanUtr = (updates.transaction_id || '').trim();
      nextUtr = cleanUtr || undefined;
    }

    // Duplicate UTR check only when non-empty UTR changed
    const prevUtr = (existing.transaction_id || '').trim();
    if (nextPaymentMethod === 'upi' && nextUtr && nextUtr !== prevUtr) {
      const dupLocal = this.registrations.some(
        (r) =>
          r.id !== existing.id &&
          r.registration_code !== existing.registration_code &&
          r.transaction_id?.trim().toLowerCase() === nextUtr!.toLowerCase()
      );
      if (dupLocal) {
        return {
          success: false,
          error: `UTR "${nextUtr}" is already assigned to another registration.`,
        };
      }
      if (isSupabaseConfigured) {
        try {
          const { data: dupRows } = await supabase
            .from('registrations')
            .select('id, registration_code')
            .ilike('transaction_id', nextUtr)
            .limit(5);
          const hasOther = (dupRows || []).some(
            (row: any) =>
              row.id !== existing.id && row.registration_code !== existing.registration_code
          );
          if (hasOther) {
            return {
              success: false,
              error: `UTR "${nextUtr}" already exists in Supabase for another student.`,
            };
          }
        } catch (err) {
          console.warn('UTR check note during edit:', err);
        }
      }
    }

    // Resolve Day 1, Day 2, Day 3 Event selections
    const currentSummary = extractRegistrationEvents(existing, this.events);
    const resolveDay = (
      explicitValue: string | null | undefined,
      fallbackId?: string
    ): { id: string; name: string; slug: string } | null => {
      if (explicitValue === null || explicitValue === '') return null;
      const targetId = explicitValue !== undefined ? explicitValue : fallbackId;
      if (!targetId || isPassOnlyEventIdentifier(targetId)) return null;
      const ev = this.getEventBySlugOrId(targetId);
      if (!ev) return null;
      return { id: ev.id, name: ev.name, slug: ev.slug };
    };

    const day1Obj = resolveDay(updates.day_1_event_id, currentSummary.day1Event?.id);
    const day2Obj = resolveDay(updates.day_2_event_id, currentSummary.day2Event?.id);
    const day3Obj = resolveDay(updates.day_3_event_id, currentSummary.day3Event?.id);

    const nextSelectedByDay = {
      day_1: day1Obj,
      day_2: day2Obj,
      day_3: day3Obj,
    };

    const nextPrimaryEventId = day1Obj?.id || day2Obj?.id || day3Obj?.id || 'fest-3day-pass';
    const daySummaryLabels: string[] = [];
    if (day1Obj) daySummaryLabels.push(`Day 1: ${day1Obj.name}`);
    if (day2Obj) daySummaryLabels.push(`Day 2: ${day2Obj.name}`);
    if (day3Obj) daySummaryLabels.push(`Day 3: ${day3Obj.name}`);
    const nextEventName =
      daySummaryLabels.length > 0 ? daySummaryLabels.join(' • ') : 'YUNIFEST 2026 Three-Day Pass';

    const nextStatus = updates.registration_status ?? existing.registration_status;
    let nextCode = existing.registration_code;
    let nextVerifiedAt = existing.payment_verified_at;
    let nextVerifiedBy = existing.payment_verified_by;
    if (nextStatus === 'confirmed') {
      if (!nextCode || nextCode.startsWith('PENDING-')) {
        nextCode = generateRegistrationCode();
      }
      nextVerifiedAt = nextVerifiedAt || new Date().toISOString();
      nextVerifiedBy = nextVerifiedBy || 'Admin Panel Edit';
    }

    const mergedSpecificData: Record<string, any> = {
      ...(existing.event_specific_data || {}),
      ...(updates.event_specific_data || {}),
      selectedEventsByDay: nextSelectedByDay,
    };

    const nextTeamName =
      updates.team_name !== undefined
        ? (updates.team_name || '').trim() || undefined
        : existing.team_name;
    const nextTeamDetails =
      updates.team_details !== undefined
        ? (updates.team_details || '').trim() || undefined
        : existing.team_details;
    const nextCategory =
      updates.participation_category !== undefined
        ? (updates.participation_category || '').trim() || undefined
        : existing.participation_category;

    const nowIso = new Date().toISOString();
    const updatedRecord: RegistrationRecord = {
      ...existing,
      registration_code: nextCode,
      event_id: nextPrimaryEventId,
      event_name: nextEventName,
      participant_type: nextParticipantType,
      full_name: nextFullName,
      email: nextEmail,
      mobile: cleanMobile,
      institution_name: (
        updates.institution_name ??
        existing.institution_name ??
        (nextParticipantType === 'ybn_student' ? 'YBN University, Ranchi' : '')
      ).trim(),
      institution_location:
        updates.institution_location !== undefined
          ? updates.institution_location || undefined
          : existing.institution_location,
      department:
        updates.department !== undefined
          ? (updates.department || '').trim() || undefined
          : existing.department,
      course: (updates.course ?? existing.course ?? '').trim(),
      academic_year: (updates.academic_year ?? existing.academic_year ?? '1st Year').trim(),
      semester:
        updates.semester !== undefined ? updates.semester || undefined : existing.semester,
      student_id_number: nextStudentId,
      participation_category: nextCategory,
      team_name: nextTeamName,
      team_details: nextTeamDetails,
      day_1_event_id: day1Obj?.id || undefined,
      day_2_event_id: day2Obj?.id || undefined,
      day_3_event_id: day3Obj?.id || undefined,
      selected_events_by_day: nextSelectedByDay,
      ramp_walk_theme: mergedSpecificData.rampWalkTheme || existing.ramp_walk_theme,
      iks_presentation_format: mergedSpecificData.iksFormat || existing.iks_presentation_format,
      face_art_category: mergedSpecificData.faceArtCategory || existing.face_art_category,
      event_specific_data: mergedSpecificData,
      registration_status: nextStatus,
      amount_inr: nextAmount,
      payment_method: nextPaymentMethod,
      transaction_id: nextUtr,
      payment_verified_at: nextVerifiedAt,
      payment_verified_by: nextVerifiedBy,
      updated_at: nowIso,
    };

    if (isSupabaseConfigured) {
      try {
        const dbPayload: Record<string, any> = {
          registration_code: updatedRecord.registration_code,
          event_id: nextPrimaryEventId,
          participant_type: updatedRecord.participant_type,
          full_name: updatedRecord.full_name,
          email: updatedRecord.email,
          mobile: updatedRecord.mobile,
          institution_name: updatedRecord.institution_name,
          institution_location: updatedRecord.institution_location || null,
          department: updatedRecord.department || null,
          course: updatedRecord.course,
          academic_year: updatedRecord.academic_year,
          semester: updatedRecord.semester || null,
          student_id_number: updatedRecord.student_id_number,
          participation_category: updatedRecord.participation_category || null,
          team_name: updatedRecord.team_name || null,
          team_details: updatedRecord.team_details || null,
          day_1_event_id: day1Obj?.id || null,
          day_2_event_id: day2Obj?.id || null,
          day_3_event_id: day3Obj?.id || null,
          selected_events_by_day: nextSelectedByDay,
          ramp_walk_theme: updatedRecord.ramp_walk_theme || null,
          iks_presentation_format: updatedRecord.iks_presentation_format || null,
          face_art_category: updatedRecord.face_art_category || null,
          event_specific_data: mergedSpecificData,
          registration_status: updatedRecord.registration_status,
          amount_inr: updatedRecord.amount_inr,
          payment_method: updatedRecord.payment_method,
          transaction_id: nextPaymentMethod === 'cash' ? null : nextUtr || null,
          payment_verified_at: updatedRecord.payment_verified_at || null,
          payment_verified_by: updatedRecord.payment_verified_by || null,
          updated_at: nowIso,
        };

        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          existing.id
        );
        const query = supabase.from('registrations').update(dbPayload);
        const { data, error } = isUuid
          ? await query.eq('id', existing.id).select()
          : await query.eq('registration_code', existing.registration_code).select();

        if (error) {
          console.error('Supabase updateRegistrationDetails error:', error);
          if (error.code === '23505') {
            return {
              success: false,
              error: `Duplicate conflict in database: ${error.message}`,
            };
          }
          return {
            success: false,
            error: `Failed to update in Supabase: ${error.message}`,
          };
        }

        if (!data || data.length === 0) {
          return {
            success: false,
            error:
              'Database update affected 0 rows. Run supabase/fix_supabase_permissions.sql in Supabase Dashboard if UPDATE RLS is blocked.',
          };
        }
      } catch (err: any) {
        return {
          success: false,
          error: err?.message || 'Network error updating registration in Supabase.',
        };
      }
    }

    // Commit to memory & localStorage
    this.registrations = this.registrations.map((r) =>
      r.id === existing.id || r.registration_code === existing.registration_code ? updatedRecord : r
    );
    this.saveRegistrations();

    return { success: true, data: updatedRecord };
  }

  // Persist email delivery status ('sent' / 'failed') locally and in Supabase
  async updateEmailStatus(
    regIdOrCode: string,
    emailStatus: 'sent' | 'failed',
    sentAt: string = new Date().toISOString()
  ): Promise<boolean> {
    const key = (regIdOrCode || '').trim();
    if (!key) return false;

    const reg = this.registrations.find(
      (r) => r.id === key || r.registration_code === key
    );
    if (reg) {
      reg.email_status = emailStatus;
      reg.email_sent_at = sentAt;
      reg.updated_at = sentAt;
      this.saveRegistrations();
    }

    if (isSupabaseConfigured) {
      try {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key);
        const query = supabase
          .from('registrations')
          .update({
            email_status: emailStatus,
            email_sent_at: sentAt,
            updated_at: sentAt,
          });
        const { error } = isUuid
          ? await query.eq('id', key)
          : await query.eq('registration_code', key);
        if (error) {
          console.warn('Supabase update email_status note:', error.message);
        }
      } catch (err) {
        console.warn('Supabase update email_status skipped:', err);
      }
    }

    return true;
  }


  // Manual payment verification with email confirmation simulation
  async verifyPayment(regId: string, verifiedBy: string = "Payment Head"): Promise<{ success: boolean; data?: RegistrationRecord; error?: string }> {
    const reg = this.registrations.find(r => r.id === regId || r.registration_code === regId);
    if (!reg) return { success: false, error: "Registration record not found." };

    reg.registration_status = 'confirmed';
    reg.payment_verified_at = new Date().toISOString();
    reg.payment_verified_by = verifiedBy;
    reg.updated_at = new Date().toISOString();
    this.saveRegistrations();

    return { success: true, data: reg };
  }

  // Delete registration record (Admin)
  async deleteRegistration(regId: string): Promise<boolean> {
    const rawId = (regId || '').trim();
    if (!rawId) return false;

    // Find record in memory to ensure we have both internal UUID id and human-readable registration_code
    const existing = this.registrations.find(r => r.id === rawId || r.registration_code === rawId);
    const targetId = existing?.id || rawId;
    const targetCode = existing?.registration_code || (rawId.startsWith('YUNI-') || rawId.startsWith('PENDING-') ? rawId : undefined);

    // Filter out from memory and persistent localStorage immediately
    this.registrations = this.registrations.filter(r => 
      r.id !== targetId && 
      r.id !== rawId && 
      r.registration_code !== targetCode && 
      r.registration_code !== rawId
    );
    this.saveRegistrations();

    if (isSupabaseConfigured) {
      try {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetId);
        let deleted = false;

        // 1. Delete by UUID if targetId matches UUID format
        if (isUuid) {
          const { error, count } = await supabase
            .from('registrations')
            .delete({ count: 'exact' })
            .eq('id', targetId);

          if (!error && (count ?? 0) > 0) {
            deleted = true;
          }
        }

        // 2. If not deleted yet, delete by registration_code (VARCHAR)
        if (!deleted && targetCode) {
          const { error: codeErr } = await supabase
            .from('registrations')
            .delete()
            .eq('registration_code', targetCode);

          if (codeErr) {
            console.warn('Supabase delete by registration_code warning:', codeErr);
          } else {
            deleted = true;
          }
        }

        // 3. Fallback: if rawId was passed and hasn't matched UUID, also attempt registration_code match
        if (!deleted && !isUuid && rawId) {
          await supabase
            .from('registrations')
            .delete()
            .eq('registration_code', rawId);
        }
      } catch (err) {
        console.error('Failed to delete registration from Supabase:', err);
        return false;
      }
    }
    return true;
  }

  // Lookup registration by code, mobile, email, or student ID (Backend Checker for My Pass)
  async getRegistrationByReference(query: string): Promise<RegistrationRecord | null> {
    const raw = query.trim();
    if (!raw) return null;
    const cleanDigits = raw.replace(/\D/g, '');

    // 1. Try Supabase backend if configured
    if (isSupabaseConfigured) {
      try {
        let filterParts: string[] = [
          `registration_code.ilike.%${raw}%`,
          `email.ilike.%${raw}%`,
          `student_id_number.ilike.%${raw}%`
        ];
        if (cleanDigits.length >= 6) {
          filterParts.push(`mobile.ilike.%${cleanDigits}%`);
          filterParts.push(`transaction_id.ilike.%${cleanDigits}%`);
        }

        const { data, error } = await supabase
          .from('registrations')
          .select('*')
          .or(filterParts.join(','))
          .order('created_at', { ascending: false })
          .limit(1);

        if (!error && data && data.length > 0) {
          const row = data[0];
          return {
            ...row,
            event_name: this.getEventBySlugOrId(row.event_id)?.name || 'YUNIFEST 2026 Pass'
          } as RegistrationRecord;
        }
      } catch (err) {
        console.warn('Supabase getRegistrationByReference error:', err);
      }
    }

    // 2. Check local store fallback
    const lower = raw.toLowerCase();
    const local = this.registrations.find(r => 
      r.registration_code?.toLowerCase().includes(lower) ||
      r.email?.toLowerCase().includes(lower) ||
      r.student_id_number?.toLowerCase().includes(lower) ||
      (r.transaction_id || '').toLowerCase().includes(lower) ||
      (cleanDigits.length >= 6 && (
        r.mobile?.replace(/\D/g, '').includes(cleanDigits) ||
        (r.transaction_id || '').replace(/\D/g, '').includes(cleanDigits)
      ))
    );

    return local || null;
  }

  // Lookup registration by Name, Email, and/or Mobile No with multi-field scoring
  async getRegistrationByNameAndEmail(
    name: string,
    email: string,
    mobile: string = ''
  ): Promise<RegistrationRecord | null> {
    const cleanName = (name || '').trim();
    const cleanEmail = (email || '').trim();
    const rawDigits = (mobile || '').replace(/\D/g, '');
    const searchDigits = rawDigits.length >= 10 ? rawDigits.slice(-10) : rawDigits;

    if (!cleanName && !cleanEmail && searchDigits.length < 6) return null;

    const lowerName = cleanName.toLowerCase();
    const lowerEmail = cleanEmail.toLowerCase();

    const escapeLikePattern = (val: string) =>
      val.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_').trim();

    const scoreCandidate = (row: RegistrationRecord): number => {
      let score = 0;
      const rowEmail = (row.email || '').trim().toLowerCase();
      const rowName = (row.full_name || '').trim().toLowerCase();
      const rowDigits = (row.mobile || '').replace(/\D/g, '');
      const rowDigits10 = rowDigits.length >= 10 ? rowDigits.slice(-10) : rowDigits;

      if (searchDigits.length >= 6) {
        if (rowDigits10 === searchDigits || rowDigits === searchDigits) score += 12;
        else if (rowDigits.includes(searchDigits)) score += 7;
      }

      if (lowerEmail) {
        if (rowEmail === lowerEmail) score += 12;
        else if (rowEmail.includes(lowerEmail)) score += 7;
      }

      if (lowerName) {
        if (rowName === lowerName) score += 10;
        else if (lowerName.length >= 2 && rowName.includes(lowerName)) score += 5;
      }

      if (
        score > 0 &&
        row.registration_status === 'confirmed' &&
        !String(row.registration_code || '').startsWith('PENDING-')
      ) {
        score += 3;
      }

      return score;
    };

    if (isSupabaseConfigured) {
      try {
        const queries: PromiseLike<any>[] = [];

        if (searchDigits.length >= 6) {
          queries.push(
            supabase
              .from('registrations')
              .select('*')
              .ilike('mobile', `%${searchDigits}%`)
              .order('created_at', { ascending: false })
              .limit(10)
          );
        }

        if (cleanEmail) {
          queries.push(
            supabase
              .from('registrations')
              .select('*')
              .ilike('email', `%${escapeLikePattern(cleanEmail)}%`)
              .order('created_at', { ascending: false })
              .limit(10)
          );
        }

        if (cleanName) {
          queries.push(
            supabase
              .from('registrations')
              .select('*')
              .ilike('full_name', `%${escapeLikePattern(cleanName)}%`)
              .order('created_at', { ascending: false })
              .limit(15)
          );
        }

        if (queries.length > 0) {
          const results = await Promise.all(queries);
          const candidateMap = new Map<string, RegistrationRecord>();

          for (const res of results) {
            if (!res?.error && Array.isArray(res.data)) {
              for (const row of res.data) {
                if (row?.id && !candidateMap.has(row.id)) {
                  candidateMap.set(row.id, this.hydrateRecord(row));
                }
              }
            }
          }

          if (candidateMap.size > 0) {
            const ranked = Array.from(candidateMap.values()).sort(
              (a, b) => scoreCandidate(b) - scoreCandidate(a)
            );
            return ranked[0];
          }
        }
      } catch (err) {
        console.warn('Supabase getRegistrationByNameAndEmail error:', err);
      }
    }

    // Local store fallback with identical multi-field scoring
    const scoredLocal = this.registrations
      .map((r) => ({ row: r, score: scoreCandidate(r) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score);

    return scoredLocal.length > 0 ? scoredLocal[0].row : null;
  }

  // Configured Gate / Technical Verification Scanner PIN strictly from env
  private getConfiguredVerificationPin(): string {
    return (
      import.meta.env.YUNIFEST_VERIFICATION_PIN ||
      import.meta.env.VITE_VERIFICATION_PIN ||
      ''
    ).trim();
  }

  isVerificationPinConfigured(): boolean {
    return this.getConfiguredVerificationPin().length > 0;
  }

  verifyVerificationPin(pin: string): boolean {
    const expectedPin = this.getConfiguredVerificationPin();
    return Boolean(expectedPin && pin && pin.trim() === expectedPin);
  }

  // Parse raw QR scan string or pasted pass URL into clean lookup code
  parseScannedPassCode(rawInput: string): string {
    const trimmed = (rawInput || '').trim();
    if (!trimmed) return '';
    try {
      if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.includes('?')) {
        const url = trimmed.startsWith('http') ? new URL(trimmed) : new URL(`https://yunifest.local/${trimmed.replace(/^\/+/, '')}`);
        const refParam = url.searchParams.get('ref') || url.searchParams.get('code');
        if (refParam && refParam.trim()) return refParam.trim();
      }
    } catch {
      // Fall through to raw string
    }
    return trimmed;
  }

  private hydrateRecord(row: any): RegistrationRecord {
    return {
      ...row,
      event_name: this.getEventBySlugOrId(row.event_id)?.name || row.event_name || 'YUNIFEST 2026 Pass'
    } as RegistrationRecord;
  }

  // Verify Pass QR Code strictly by exact registration_code (or optional reference lookup for manual desk search)
  async verifyPassLookup(
    query: string,
    options?: { allowReferenceFallback?: boolean }
  ): Promise<{
    record: RegistrationRecord | null;
    matchedBy: 'code' | 'reference' | null;
    extractedCode: string;
    error?: string;
  }> {
    const clean = this.parseScannedPassCode(query);
    if (!clean) {
      return { record: null, matchedBy: null, extractedCode: '' };
    }

    if (this.events.length === 0) {
      await this.getEvents();
    }

    const escapedExact = clean.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
    let networkError: string | undefined;

    // 1. Strict exact registration_code lookup in live Supabase
    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('registrations')
          .select('*')
          .ilike('registration_code', escapedExact)
          .limit(1);

        if (error) {
          console.warn('Supabase verifyPassLookup code query error:', error);
          networkError = error.message;
        } else if (data && data.length > 0 && data[0].registration_code?.trim().toLowerCase() === clean.toLowerCase()) {
          return {
            record: this.hydrateRecord(data[0]),
            matchedBy: 'code',
            extractedCode: clean,
          };
        }
      } catch (err: any) {
        console.warn('Supabase verifyPassLookup failed:', err);
        networkError = err.message || 'Network error';
      }
    }

    // Check exact registration_code in local memory/cache (covers unconfigured Supabase or transient offline fallback)
    const localExact = this.registrations.find(
      r => r.registration_code?.trim().toLowerCase() === clean.toLowerCase()
    );
    if (localExact && (!isSupabaseConfigured || networkError)) {
      return {
        record: this.hydrateRecord(localExact),
        matchedBy: 'code',
        extractedCode: clean,
      };
    }

    // 2. Optional manual reference fallback (Student ID / Email / Mobile) — disabled for camera QR scans to prevent spoofing
    if (options?.allowReferenceFallback) {
      const refMatch = await this.getRegistrationByReference(clean);
      if (refMatch) {
        return {
          record: this.hydrateRecord(refMatch),
          matchedBy: 'reference',
          extractedCode: clean,
        };
      }
    }

    return { record: null, matchedBy: null, extractedCode: clean, error: networkError };
  }

  private async fetchLatestRegistrationRow(regId: string): Promise<{ row: any; error?: string }> {
    if (isSupabaseConfigured) {
      try {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(regId);
        const query = supabase.from('registrations').select('*');
        const { data, error } = isUuid
          ? await query.eq('id', regId).limit(1)
          : await query.eq('registration_code', regId).limit(1);

        if (error) return { row: null, error: `Failed to fetch live pass record: ${error.message}` };
        return { row: data && data.length > 0 ? data[0] : null };
      } catch (err: any) {
        return { row: null, error: err.message || 'Network error fetching registration.' };
      }
    }
    const local = this.registrations.find(r => r.id === regId || r.registration_code === regId) || null;
    return { row: local };
  }

  private async persistCheckInEventData(
    targetRow: any,
    nextEventSpecificData: Record<string, any>,
    nowIso: string
  ): Promise<{ record?: RegistrationRecord; error?: string }> {
    let savedRow = { ...targetRow, event_specific_data: nextEventSpecificData, updated_at: nowIso };

    if (isSupabaseConfigured) {
      try {
        const { data: updatedRows, error: updateErr } = await supabase
          .from('registrations')
          .update({ event_specific_data: nextEventSpecificData, updated_at: nowIso })
          .eq('id', targetRow.id)
          .select();

        if (updateErr) return { error: `Failed to save check-in: ${updateErr.message}` };
        if (updatedRows && updatedRows.length > 0) savedRow = updatedRows[0];
      } catch (err: any) {
        return { error: err.message || 'Network error saving check-in.' };
      }
    }

    const hydrated = this.hydrateRecord(savedRow);
    const localIdx = this.registrations.findIndex(r => r.id === hydrated.id);
    if (localIdx !== -1) this.registrations[localIdx] = hydrated;
    else this.registrations.unshift(hydrated);
    this.saveRegistrations();

    return { record: hydrated };
  }

  // Record Day-Wise Gate Check-In inside event_specific_data.checkIns (safe non-breaking Supabase persistence)
  async markPassDayCheckIn(
    regId: string,
    dayKey: FestivalCheckInDay,
    gateName: string,
    verifiedBy: string = 'Technical & Gate Desk'
  ): Promise<{
    success: boolean;
    alreadyCheckedIn?: boolean;
    existingCheckIn?: PassCheckInEntry;
    record?: RegistrationRecord;
    error?: string;
  }> {
    const { row: targetRow, error: fetchErr } = await this.fetchLatestRegistrationRow(regId);
    if (fetchErr) return { success: false, error: fetchErr };
    if (!targetRow) return { success: false, error: 'Registration record not found.' };

    const isConfirmed =
      targetRow.registration_status === 'confirmed' &&
      !String(targetRow.registration_code || '').startsWith('PENDING-');

    if (!isConfirmed) {
      return {
        success: false,
        record: this.hydrateRecord(targetRow),
        error: `Pass status is "${targetRow.registration_status}". Only confirmed passes can check in.`
      };
    }

    const existingData = (targetRow.event_specific_data && typeof targetRow.event_specific_data === 'object')
      ? targetRow.event_specific_data
      : {};
    const existingCheckIns = (existingData.checkIns && typeof existingData.checkIns === 'object')
      ? existingData.checkIns
      : {};

    if (existingCheckIns[dayKey]) {
      return {
        success: false,
        alreadyCheckedIn: true,
        existingCheckIn: existingCheckIns[dayKey] as PassCheckInEntry,
        record: this.hydrateRecord(targetRow),
        error: `Already checked in for ${dayKey.replace('_', ' ').toUpperCase()}.`
      };
    }

    const nowIso = new Date().toISOString();
    const checkInEntry: PassCheckInEntry = {
      checkedInAt: nowIso,
      gate: (gateName || 'Main Gate').trim(),
      verifiedBy: (verifiedBy || 'Technical & Gate Desk').trim(),
      day: dayKey,
    };

    const nextEventSpecificData = {
      ...existingData,
      checkIns: { ...existingCheckIns, [dayKey]: checkInEntry },
    };

    const persisted = await this.persistCheckInEventData(targetRow, nextEventSpecificData, nowIso);
    if (persisted.error) return { success: false, error: persisted.error };
    return { success: true, record: persisted.record };
  }

  // Undo / Reset Day Check-In (for accidental scans or pre-event testing)
  async undoPassDayCheckIn(
    regId: string,
    dayKey: FestivalCheckInDay
  ): Promise<{ success: boolean; record?: RegistrationRecord; error?: string }> {
    const { row: targetRow, error: fetchErr } = await this.fetchLatestRegistrationRow(regId);
    if (fetchErr) return { success: false, error: fetchErr };
    if (!targetRow) return { success: false, error: 'Registration record not found.' };

    const existingData = (targetRow.event_specific_data && typeof targetRow.event_specific_data === 'object')
      ? targetRow.event_specific_data
      : {};
    const existingCheckIns = { ...(existingData.checkIns || {}) };
    delete existingCheckIns[dayKey];

    const nowIso = new Date().toISOString();
    const nextEventSpecificData = { ...existingData, checkIns: existingCheckIns };

    const persisted = await this.persistCheckInEventData(targetRow, nextEventSpecificData, nowIso);
    if (persisted.error) return { success: false, error: persisted.error };
    return { success: true, record: persisted.record };
  }

  // Helper to extract and segregate 6 Treasure Hunting teams (5 members max each)
  getTreasureHuntingTeams(records?: RegistrationRecord[]): TreasureTeamSlot[] {
    const list = records || this.registrations;
    const treasureRegs = list.filter(r => {
      if (r.registration_status === 'rejected') return false;
      const isDay2Treasure = r.day_2_event_id === 'evt-treasure-hunting' || 
                            r.selected_events_by_day?.day_2?.slug === 'treasure-hunting' ||
                            r.selected_events_by_day?.day_2?.id === 'evt-treasure-hunting';
      const isMainTreasure = r.event_id === 'evt-treasure-hunting' || 
                            r.event_name?.toLowerCase().includes('treasure');
      return isDay2Treasure || isMainTreasure;
    });

    // Group by normalized team name (case-insensitive)
    const teamGroups = new Map<string, { originalName: string; members: TreasureTeamMember[] }>();

    for (const reg of treasureRegs) {
      const rawName = (reg.team_name || 'Unnamed Team').trim();
      const normKey = rawName.toLowerCase();
      if (!teamGroups.has(normKey)) {
        teamGroups.set(normKey, { originalName: rawName, members: [] });
      }
      const group = teamGroups.get(normKey)!;
      // Capped at exactly 5 members per team
      if (group.members.length < 5) {
        group.members.push({
          id: reg.id,
          code: reg.registration_code,
          name: reg.full_name,
          studentId: reg.student_id_number,
          phone: reg.mobile,
          email: reg.email,
          institution: reg.institution_name,
          utr: reg.transaction_id,
          amount: reg.amount_inr || (reg.participant_type === 'ybn_student' ? 399 : 499),
          status: reg.registration_status,
          receiptUrl: reg.payment_screenshot_url,
          registeredAt: reg.created_at,
        });
      }
    }

    // Build exactly 6 slots
    const slots: TreasureTeamSlot[] = [];
    const teamEntries = Array.from(teamGroups.values());

    for (let i = 0; i < 6; i++) {
      if (i < teamEntries.length) {
        const team = teamEntries[i];
        slots.push({
          slot: i + 1,
          teamName: team.originalName,
          members: team.members,
          memberCount: team.members.length,
          maxMembers: 5,
          isFull: team.members.length >= 5,
          isOpen: team.members.length < 5,
        });
      } else {
        slots.push({
          slot: i + 1,
          teamName: null,
          members: [],
          memberCount: 0,
          maxMembers: 5,
          isFull: false,
          isOpen: true,
        });
      }
    }

    return slots;
  }

  // Check if a team name is eligible to join or create
  canJoinTreasureTeam(teamName: string, records?: RegistrationRecord[]): { allowed: boolean; reason?: string } {
    const slots = this.getTreasureHuntingTeams(records);
    const norm = teamName.trim().toLowerCase();
    const existing = slots.find(s => s.teamName?.toLowerCase() === norm);
    if (existing) {
      if (existing.isFull) {
        return { allowed: false, reason: `Team "${existing.teamName}" is already full with 5 members.` };
      }
      return { allowed: true };
    }
    // New team creation: check if all 6 slots are already occupied
    const occupiedSlots = slots.filter(s => s.teamName !== null);
    if (occupiedSlots.length >= 6) {
      return { allowed: false, reason: 'All 6 team slots for Treasure Hunting are taken. Please join an open existing team.' };
    }
    return { allowed: true };
  }

  // Helper to extract and segregate Esports Gaming teams (4 members max each, no team limit)
  // Sorted chronologically (oldest first) so the team founder / first member is always Captain.
  getGamingTeams(records?: RegistrationRecord[]): GamingTeamSlot[] {
    const list = records || this.registrations;
    const gamingRegs = list
      .filter(r => {
        if (r.registration_status === 'rejected') return false;
        const isDay1Gaming = r.day_1_event_id === 'evt-gaming-tournament' || 
                             r.selected_events_by_day?.day_1?.slug === 'gaming-tournament' ||
                             r.selected_events_by_day?.day_1?.id === 'evt-gaming-tournament';
        const isMainGaming = r.event_id === 'evt-gaming-tournament' || 
                             r.event_name?.toLowerCase().includes('gaming');
        return isDay1Gaming || isMainGaming;
      })
      .sort((a, b) => {
        const aFounder = a.event_specific_data?.isSquadFounder === true ? 0 : 1;
        const bFounder = b.event_specific_data?.isSquadFounder === true ? 0 : 1;
        if (aFounder !== bFounder) return aFounder - bFounder;
        return new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
      });

    // Group by normalized team name (case-insensitive)
    const teamGroups = new Map<string, { originalName: string; members: GamingTeamMember[]; gameChoice?: string; isVisitorBundle?: boolean }>();

    for (const reg of gamingRegs) {
      const rawName = (reg.team_name || 'Unnamed Squad').trim();
      const normKey = rawName.toLowerCase();
      const squadList = (reg.event_specific_data?.squadMembers || reg.gaming_squad_members || []) as Array<{ name?: string; ign?: string; uid?: string }>;
      const validSquadList = Array.isArray(squadList)
        ? squadList.filter(m => m && (m.name?.trim() || m.ign?.trim() || m.uid?.trim()))
        : [];
      const isVisitorSquadBundle =
        (reg.participant_type === 'outside_student' ||
          reg.event_specific_data?.gamingFormat === 'visitor_full_squad' ||
          reg.amount_inr === 1499) &&
        validSquadList.length > 0;

      if (!teamGroups.has(normKey)) {
        teamGroups.set(normKey, { 
          originalName: rawName, 
          members: [],
          gameChoice: reg.event_specific_data?.gameChoice || (reg.event_name?.toLowerCase().includes('free fire') ? 'Free Fire' : 'BGMI'),
          isVisitorBundle: isVisitorSquadBundle,
        });
      }
      const group = teamGroups.get(normKey)!;
      if (isVisitorSquadBundle) {
        group.isVisitorBundle = true;
      }

      if (isVisitorSquadBundle) {
        // Visitor full-team registration (₹1499 pays for all 4 players at once)
        for (let idx = 0; idx < validSquadList.length && group.members.length < 4; idx++) {
          const sq = validSquadList[idx];
          const isCaptain = group.members.length === 0;
          group.members.push({
            id: reg.id,
            code: reg.registration_code,
            name: sq.name?.trim() || (isCaptain ? reg.full_name : `Player ${idx + 1}`),
            studentId: isCaptain ? reg.student_id_number : 'Squad Member',
            phone: isCaptain ? reg.mobile : '',
            email: isCaptain ? reg.email : '',
            institution: reg.institution_name,
            utr: reg.transaction_id,
            amount: reg.amount_inr || 1499,
            status: reg.registration_status,
            receiptUrl: reg.payment_screenshot_url,
            registeredAt: reg.created_at,
            gameChoice: reg.event_specific_data?.gameChoice || group.gameChoice || 'BGMI',
            gameIgn: sq.ign?.trim() || 'N/A',
            gameId: sq.uid?.trim() || 'N/A',
            isCaptain,
            isVisitorBundle: true,
          });
        }
      } else if (group.members.length < 4) {
        // Internal single-by-single player registration (₹399 per student)
        const isCaptain = group.members.length === 0;
        group.members.push({
          id: reg.id,
          code: reg.registration_code,
          name: reg.full_name,
          studentId: reg.student_id_number,
          phone: reg.mobile,
          email: reg.email,
          institution: reg.institution_name,
          utr: reg.transaction_id,
          amount: reg.amount_inr || (reg.participant_type === 'ybn_student' ? 399 : 499),
          status: reg.registration_status,
          receiptUrl: reg.payment_screenshot_url,
          registeredAt: reg.created_at,
          gameChoice: reg.event_specific_data?.gameChoice || group.gameChoice || 'BGMI',
          gameIgn: reg.event_specific_data?.gameIgn || (reg.event_specific_data?.squadMembers?.[0]?.ign) || 'N/A',
          gameId: reg.event_specific_data?.gameId || (reg.event_specific_data?.squadMembers?.[0]?.uid) || 'N/A',
          isCaptain,
          isVisitorBundle: false,
        });
      }
    }

    // Build dynamic slots (No team count limit)
    const slots: GamingTeamSlot[] = [];
    const teamEntries = Array.from(teamGroups.values());

    for (let i = 0; i < teamEntries.length; i++) {
      const team = teamEntries[i];
      slots.push({
        slot: i + 1,
        teamName: team.originalName,
        members: team.members,
        memberCount: team.members.length,
        maxMembers: 4,
        isFull: team.members.length >= 4,
        isOpen: team.members.length < 4 && !team.isVisitorBundle,
        gameChoice: team.gameChoice,
        isVisitorBundle: team.isVisitorBundle,
      });
    }

    return slots;
  }

  // Check if a team name is eligible to join or create for Gaming
  canJoinGamingTeam(teamName: string, records?: RegistrationRecord[], isVisitorFullSquad = false): { allowed: boolean; reason?: string } {
    if (!teamName || !teamName.trim()) {
      return { allowed: false, reason: 'Please provide or select a squad name.' };
    }
    const slots = this.getGamingTeams(records);
    const norm = teamName.trim().toLowerCase();
    const existing = slots.find(s => s.teamName?.toLowerCase() === norm);
    if (existing) {
      if (isVisitorFullSquad) {
        return { allowed: false, reason: `Squad "${existing.teamName}" is already registered. Please enter a unique squad name for your 4-player visitor team.` };
      }
      if (existing.isFull) {
        return { allowed: false, reason: `Squad "${existing.teamName}" is already full with 4 members.` };
      }
      return { allowed: true };
    }
    // New squads have no global limit! Any number of squads can be formed.
    return { allowed: true };
  }

  // Helper to extract and segregate Departmental Food Stalls (Strictly 1 stall per department, 5 members max, ₹399/person)
  getFoodStallTeams(records?: RegistrationRecord[]): FoodStallSlot[] {
    const list = records || this.registrations;
    const foodRegs = list.filter(r => {
      if (r.registration_status === 'rejected') return false;
      const isDay1Food = r.day_1_event_id === 'evt-food-fest' ||
                         r.selected_events_by_day?.day_1?.slug === 'food-fest-flea-market' ||
                         r.selected_events_by_day?.day_1?.id === 'evt-food-fest';
      const isMainFood = r.event_id === 'evt-food-fest' ||
                         r.event_name?.toLowerCase().includes('food');
      return isDay1Food || isMainFood;
    });

    // Group by normalized department name
    const deptGroups = new Map<string, { originalName: string; stallConcept?: string; members: FoodStallMember[] }>();

    for (const reg of foodRegs) {
      const rawDept = (reg.department || reg.team_name || reg.event_specific_data?.foodStallDepartment || 'University Department').trim();
      const normKey = rawDept.toLowerCase();

      if (!deptGroups.has(normKey)) {
        deptGroups.set(normKey, {
          originalName: rawDept,
          stallConcept: reg.event_specific_data?.foodStallConcept || reg.event_specific_data?.foodStallName || undefined,
          members: [],
        });
      }

      const group = deptGroups.get(normKey)!;
      if (group.members.length < 5) {
        group.members.push({
          id: reg.id,
          code: reg.registration_code,
          name: reg.full_name,
          studentId: reg.student_id_number,
          phone: reg.mobile,
          email: reg.email,
          institution: reg.institution_name,
          department: reg.department,
          course: reg.course,
          utr: reg.transaction_id,
          amount: reg.amount_inr || 399,
          status: reg.registration_status,
          receiptUrl: reg.payment_screenshot_url,
          registeredAt: reg.created_at,
          isLead: group.members.length === 0,
        });
      }
    }

    const slots: FoodStallSlot[] = [];
    const entries = Array.from(deptGroups.values());
    for (let i = 0; i < entries.length; i++) {
      const dept = entries[i];
      slots.push({
        slot: i + 1,
        departmentName: dept.originalName,
        stallConcept: dept.stallConcept,
        members: dept.members,
        memberCount: dept.members.length,
        maxMembers: 5,
        isFull: dept.members.length >= 5,
        isOpen: dept.members.length < 5,
      });
    }

    return slots;
  }

  // Check if a department is eligible to join or register for Food Stall
  canJoinFoodStallTeam(departmentName: string, records?: RegistrationRecord[]): { allowed: boolean; reason?: string } {
    if (!departmentName || !departmentName.trim()) {
      return { allowed: false, reason: 'Department Name is required.' };
    }
    const slots = this.getFoodStallTeams(records);
    const norm = departmentName.trim().toLowerCase();
    const existing = slots.find(s => s.departmentName.toLowerCase() === norm);
    if (existing) {
      if (existing.isFull) {
        return { allowed: false, reason: `The food stall for "${existing.departmentName}" is already full with 5 members.` };
      }
      return { allowed: true };
    }
    return { allowed: true };
  }

  // Helper to extract and segregate Buzzer Round Quiz teams (10 teams max, 5 members per team)
  getQuizTeams(records?: RegistrationRecord[]): QuizTeamSlot[] {
    const list = records || this.registrations;
    const quizEvent = this.getEventBySlugOrId('quiz-competition');
    const maxTeams = quizEvent?.capacity || 10;
    const quizIds = new Set<string>(['evt-quiz-competition', 'quiz-competition', '0d1d1fed-e188-4862-ad60-22e365a3d7d3']);
    if (quizEvent?.id) quizIds.add(quizEvent.id);

    const quizRegs = list
      .filter(r => {
        if (r.registration_status === 'rejected') return false;
        const isDay1Quiz =
          (r.day_1_event_id && quizIds.has(r.day_1_event_id)) ||
          r.selected_events_by_day?.day_1?.slug === 'quiz-competition' ||
          (r.selected_events_by_day?.day_1?.id && quizIds.has(r.selected_events_by_day.day_1.id)) ||
          r.selected_events_by_day?.day_1?.name?.toLowerCase().includes('buzzer round quiz') ||
          r.selected_events_by_day?.day_1?.name?.toLowerCase().includes('quiz');
        const isMainQuiz =
          quizIds.has(r.event_id) ||
          r.event_name?.toLowerCase().includes('buzzer round quiz') ||
          r.event_name?.toLowerCase().includes('quiz');
        return Boolean(isDay1Quiz || isMainQuiz);
      })
      .sort((a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime());

    const teamGroups = new Map<string, { originalName: string; members: QuizTeamMember[] }>();

    for (const reg of quizRegs) {
      const explicitName = (reg.event_specific_data?.quizTeamName || reg.team_name || '').trim();
      const rawName = explicitName || `${reg.full_name}'s Team`;
      const normKey = explicitName ? explicitName.toLowerCase() : `__solo_${reg.id}`;

      if (!teamGroups.has(normKey)) {
        teamGroups.set(normKey, { originalName: rawName, members: [] });
      }
      const group = teamGroups.get(normKey)!;
      if (group.members.length < 5) {
        group.members.push({
          id: reg.id,
          code: reg.registration_code,
          name: reg.full_name,
          studentId: reg.student_id_number,
          phone: reg.mobile,
          email: reg.email,
          institution: reg.institution_name,
          participantType: reg.participant_type,
          utr: reg.transaction_id,
          amount: reg.amount_inr || (reg.participant_type === 'ybn_student' ? 399 : 499),
          status: reg.registration_status,
          receiptUrl: reg.payment_screenshot_url,
          registeredAt: reg.created_at,
        });
      }
    }

    const slots: QuizTeamSlot[] = [];
    const teamEntries = Array.from(teamGroups.values());

    for (let i = 0; i < maxTeams; i++) {
      if (i < teamEntries.length) {
        const team = teamEntries[i];
        slots.push({
          slot: i + 1,
          teamName: team.originalName,
          members: team.members,
          memberCount: team.members.length,
          maxMembers: 5,
          isFull: team.members.length >= 5,
          isOpen: team.members.length < 5,
        });
      } else {
        slots.push({
          slot: i + 1,
          teamName: null,
          members: [],
          memberCount: 0,
          maxMembers: 5,
          isFull: false,
          isOpen: true,
        });
      }
    }

    return slots;
  }

  // Check if a team name is eligible to join or create for Buzzer Round Quiz
  canJoinQuizTeam(teamName: string, records?: RegistrationRecord[]): { allowed: boolean; reason?: string } {
    if (!teamName || !teamName.trim()) {
      return { allowed: false, reason: 'Official Quiz Team Name is required.' };
    }
    const slots = this.getQuizTeams(records);
    const maxTeams = slots.length || 10;
    const norm = teamName.trim().toLowerCase();
    const existing = slots.find(s => s.teamName?.toLowerCase() === norm);
    if (existing) {
      if (existing.isFull) {
        return { allowed: false, reason: `Team "${existing.teamName}" is already full with 5 members.` };
      }
      return { allowed: true };
    }
    const occupiedSlots = slots.filter(s => s.teamName !== null);
    if (occupiedSlots.length >= maxTeams) {
      return { allowed: false, reason: `All ${maxTeams} team slots for Buzzer Round Quiz are taken. Please join an open existing team.` };
    }
    return { allowed: true };
  }

  // Export registrations as CSV with UTR and Payment details
  exportRegistrationsToCSV(records: RegistrationRecord[]): string {
    const catalog = this.events.length > 0 ? this.events : INITIAL_EVENTS;
    const headers = [
      "Registration Code",
      "Event Name",
      "Participation Scope",
      "Day 1 Event",
      "Day 2 Event",
      "Day 3 Event",
      "Participant Type",
      "Full Name",
      "Email",
      "Mobile",
      "Institution",
      "Course",
      "Academic Year",
      "Student ID Number",
      "Category",
      "Team Name",
      "Team Members",
      "Specific Details",
      "Payment Mode",
      "UTR Number",
      "Payment Fee (INR)",
      "Payment Status",
      "Payment Verified At",
      "Payment Verified By",
      "Registration Status",
      "Email Status",
      "Email Sent At",
      "Registration Time"
    ];

    const escapeCSV = (val: any) => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const rows = records.map(r => {
      const evSummary = extractRegistrationEvents(r, catalog);
      const eventDisplayName =
        evSummary.selectedEvents.length > 0
          ? evSummary.selectedEvents.map(e => e.name).join(' | ')
          : (r.event_name || this.getEventBySlugOrId(r.event_id)?.name || 'Pass Only (YUNIFEST 2026 Pass)');
      const scopeLabel =
        evSummary.eventCount === 0
          ? 'Pass Only (0 Events)'
          : evSummary.eventCount === 1
          ? 'Single Event (1)'
          : `Multi-Event (${evSummary.eventCount} Events)`;

      const specificDetails = r.event_specific_data 
        ? Object.entries(r.event_specific_data)
            .map(([k, v]) => `${k}: ${typeof v === 'object' && v !== null ? JSON.stringify(v) : v}`)
            .join('; ')
        : '';

      return [
        escapeCSV(r.registration_code),
        escapeCSV(eventDisplayName),
        escapeCSV(scopeLabel),
        escapeCSV(evSummary.day1Event?.name || 'None'),
        escapeCSV(evSummary.day2Event?.name || 'None'),
        escapeCSV(evSummary.day3Event?.name || 'None'),
        escapeCSV(r.participant_type === 'ybn_student' ? 'YBN Student' : 'Outside College'),
        escapeCSV(r.full_name),
        escapeCSV(r.email),
        escapeCSV(r.mobile),
        escapeCSV(r.institution_name),
        escapeCSV(r.course),
        escapeCSV(r.academic_year),
        escapeCSV(r.student_id_number),
        escapeCSV(r.participation_category || 'N/A'),
        escapeCSV(r.team_name || 'N/A'),
        escapeCSV(r.team_details || 'N/A'),
        escapeCSV(specificDetails),
        escapeCSV(r.payment_method === 'cash' ? 'CASH' : 'ONLINE (UPI)'),
        escapeCSV(r.payment_method === 'cash' ? 'CASH PAYMENT' : (r.transaction_id || 'N/A')),
        escapeCSV(r.amount_inr || (r.participant_type === 'ybn_student' ? 399 : 499)),
        escapeCSV(r.registration_status === 'confirmed' ? 'Verified' : 'Pending Verification'),
        escapeCSV(r.payment_verified_at || 'Pending'),
        escapeCSV(r.payment_verified_by || 'N/A'),
        escapeCSV(r.registration_status),
        escapeCSV(r.email_status || 'NULL (Not Sent)'),
        escapeCSV(r.email_sent_at || 'N/A'),
        escapeCSV(r.created_at)
      ].join(',');
    });

    return [headers.join(','), ...rows].join('\n');
  }
}

export const registrationStore = new RegistrationStore();
