// =========================================================================
// YUNIFEST 2026 - Automated Registration Email Dispatcher
// Dispatches the official confirmation email to the participant
// Uses Google Apps Script (GmailApp) which sends from an authenticated Google
// account, maximizing inbox deliverability and avoiding spam filters.
// =========================================================================

import { RegistrationRecord } from '../types/database';
import { generateRegistrationEmailHtml, DEFAULT_WHATSAPP_CHANNEL_URL } from './emailTemplate';
import { registrationStore } from './registrationStore';
import { supabase, isSupabaseConfigured } from './supabase';

const DRIVE_SCRIPT_URL = 
  import.meta.env.YUNIFEST_GOOGLE_DRIVE_SCRIPT_URL || 
  'https://script.google.com/macros/s/AKfycbx5Gs2lLreeJskwf3-1cnQcFuEQC2jc2-mWLny_ror6zhONpS1IjXNogtl2d6m8PDMfOQ/exec';

export const EMAIL_DISPATCH_DELAY_MS = 30_000;

export interface EmailDispatchResult {
  success: boolean;
  scheduled?: boolean;
  scheduledAt?: number;
  delaySeconds?: number;
  message?: string;
  error?: string;
}

export interface QueuedEmailItem {
  id: string;
  email: string;
  fullName: string;
  registrationCode: string;
  scheduledAt: number;
  status: 'queued' | 'sending' | 'sent' | 'failed';
  message?: string;
}

let emailQueue: QueuedEmailItem[] = [];
let nextAvailableDispatchAt = 0;
const queueListeners = new Set<(items: QueuedEmailItem[]) => void>();

function notifyEmailQueueListeners() {
  const snapshot = [...emailQueue];
  queueListeners.forEach((listener) => listener(snapshot));
}

export function getEmailQueueSnapshot(): QueuedEmailItem[] {
  return [...emailQueue];
}

export function subscribeEmailQueue(
  listener: (items: QueuedEmailItem[]) => void
): () => void {
  queueListeners.add(listener);
  listener(getEmailQueueSnapshot());
  return () => {
    queueListeners.delete(listener);
  };
}

/**
 * Verifies that a registration is currently confirmed before dispatching email
 * (checks both local record status and live Supabase status when configured).
 */
async function ensureConfirmedRegistration(
  record: RegistrationRecord
): Promise<{ confirmed: boolean; status: string }> {
  const localStatus = String(record.registration_status || '').trim().toLowerCase();
  if (localStatus !== 'confirmed') {
    return { confirmed: false, status: localStatus || 'unknown' };
  }

  if (isSupabaseConfigured) {
    try {
      const code = (record.registration_code || '').trim();
      let query = supabase
        .from('registrations')
        .select('registration_status')
        .limit(1);

      if (code && !code.startsWith('PENDING-')) {
        query = query.eq('registration_code', code);
      } else if (record.email && record.event_id) {
        query = query
          .ilike('email', record.email.trim())
          .eq('event_id', record.event_id);
      } else {
        return { confirmed: true, status: 'confirmed' };
      }

      const { data, error } = await query;
      if (!error && Array.isArray(data) && data.length > 0) {
        const liveStatus = String(data[0].registration_status || '').trim().toLowerCase();
        return { confirmed: liveStatus === 'confirmed', status: liveStatus || 'unknown' };
      }
    } catch (err) {
      console.warn('Live confirmation status re-check note:', err);
    }
  }

  return { confirmed: true, status: 'confirmed' };
}

/**
 * Immediately posts the confirmation email payload to Google Apps Script (GmailApp).
 */
async function dispatchEmailNow(
  record: RegistrationRecord,
  options?: { forceResend?: boolean }
): Promise<EmailDispatchResult> {
  if (!record.email) {
    return { success: false, error: 'Recipient email is missing' };
  }

  if (!DRIVE_SCRIPT_URL) {
    return { success: false, error: 'Google Apps Script URL is not configured' };
  }

  const statusCheck = await ensureConfirmedRegistration(record);
  if (!statusCheck.confirmed) {
    return {
      success: false,
      error: `Confirmation email skipped: registration status is "${statusCheck.status}" (must be confirmed).`,
    };
  }

  // High-deliverability subject line featuring participant name and confirmed registration token
  const subject = `YUNIFEST 2026 Registration Confirmation - ${record.full_name} (${record.registration_code})`;

  // Resolve 3-Day Festival Itinerary
  const eventData = record.event_specific_data || {};
  const selectedByDay = eventData.selectedEventsByDay || {};
  
  const day1Event = selectedByDay.day_1?.name || (
    record.event_name?.toLowerCase().includes('gaming') ? 'Gaming Tournament (Free Fire & BGMI)' :
    record.event_name?.toLowerCase().includes('face') ? 'Face Painting & Tattoo Making' :
    record.event_name?.toLowerCase().includes('model') ? 'Model Representation' :
    record.event_name?.toLowerCase().includes('poster') ? 'Poster Making' :
    record.event_name?.toLowerCase().includes('sketch') ? 'Live Sketch Competition' :
    (record.event_name?.toLowerCase().includes('quiz') || record.event_name?.toLowerCase().includes('buzzer')) ? 'Buzzer Round Quiz' :
    record.event_name || 'Technical & Innovation Day'
  );

  const day2Event = selectedByDay.day_2?.name || (
    record.event_name?.toLowerCase().includes('dance') ? 'Dance Competition' :
    record.event_name?.toLowerCase().includes('singing') ? 'Singing Competition' :
    record.event_name?.toLowerCase().includes('treasure') ? 'Treasure Hunting' :
    record.event_name?.toLowerCase().includes('reel') ? 'Reel Competition' :
    record.event_name?.toLowerCase().includes('mimicry') ? 'Stand-up Comedy & Mimicry' :
    'Cultural Day Showcase & Competitions'
  );

  const day3Event = selectedByDay.day_3?.name || (
    record.event_name?.toLowerCase().includes('ramp') ? 'Ramp Walk / Fashion Show' :
    'Grand Runway & EDM DJ Concert'
  );

  const emailParams = {
    fullName: record.full_name,
    email: record.email,
    registrationCode: record.registration_code,
    eventName: record.event_name || 'YUNIFEST 2026 Festival Pass',
    studentIdNumber: record.student_id_number || '',
    institutionName: record.institution_name || 'YBN University, Ranchi',
    participationCategory: record.participation_category || 'Individual',
    transactionId: record.payment_method === 'cash' ? 'CASH PAYMENT (VERIFIED)' : (record.transaction_id || ''),
    amountInr: record.amount_inr || (record.participant_type === 'ybn_student' ? 399 : 499),
    whatsAppChannelUrl: DEFAULT_WHATSAPP_CHANNEL_URL,
    day1Event,
    day2Event,
    day3Event,
  };

  const htmlBody = generateRegistrationEmailHtml(emailParams);

  const payload = {
    action: 'send_email',
    email: record.email,
    fullName: record.full_name,
    registrationCode: record.registration_code,
    eventName: record.event_name || 'YUNIFEST 2026 Festival Pass',
    day1Event,
    day2Event,
    day3Event,
    studentIdNumber: record.student_id_number || '',
    institutionName: record.institution_name || 'YBN University, Ranchi',
    participationCategory: record.participation_category || 'Individual',
    transactionId: record.payment_method === 'cash' ? 'CASH PAYMENT (VERIFIED)' : (record.transaction_id || ''),
    amountInr: record.amount_inr || (record.participant_type === 'ybn_student' ? 399 : 499),
    whatsAppChannelUrl: DEFAULT_WHATSAPP_CHANNEL_URL,
    registrationStatus: record.registration_status,
    forceResend: Boolean(options?.forceResend),
    subject,
    htmlBody,
  };

  try {
    const response = await fetch(DRIVE_SCRIPT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
    });

    if (response.ok) {
      const res = await response.json();
      if (res.emailSent === true) {
        return { success: true, message: res.emailMessage || `Email sent to ${record.email}` };
      }
      if (res.emailSent === false || res.success === false) {
        return {
          success: false,
          error: res.emailMessage || res.error || 'Confirmation email was not sent.',
        };
      }
      if (res.success) {
        return { success: true, message: res.emailMessage || `Email sent to ${record.email}` };
      }
    }
  } catch (err: any) {
    console.warn('Email dispatch via Apps Script failed:', err);
    return { success: false, error: err.message || 'Network error sending email' };
  }

  return { 
    success: false, 
    error: `Failed to verify email delivery response for ${record.email}` 
  };
}

/**
 * Schedules official registration confirmation email with a minimum 30-second
 * delay and 30-second spacing ONLY for participants whose registration_status
 * is strictly 'confirmed'.
 */
export async function sendRegistrationConfirmationEmail(
  record: RegistrationRecord,
  options?: { immediate?: boolean; forceResend?: boolean }
): Promise<EmailDispatchResult> {
  if (!record.email) {
    return { success: false, error: 'Recipient email is missing' };
  }

  if (!DRIVE_SCRIPT_URL) {
    return { success: false, error: 'Google Apps Script URL is not configured' };
  }

  if (String(record.registration_status || '').trim().toLowerCase() !== 'confirmed') {
    return {
      success: false,
      error: `Confirmation email blocked: registration status is "${record.registration_status || 'unknown'}" (only confirmed registrations receive emails).`,
    };
  }

  if (options?.immediate) {
    return await dispatchEmailNow(record, { forceResend: options?.forceResend });
  }

  const cleanEmail = record.email.trim().toLowerCase();
  const code = (record.registration_code || '').trim();

  // Prevent duplicate queued sends if the same participant was already scheduled
  const existing = emailQueue.find(
    (item) =>
      item.email.toLowerCase() === cleanEmail &&
      item.registrationCode === code &&
      (item.status === 'queued' || item.status === 'sending')
  );
  if (existing) {
    const remainingSec = Math.max(1, Math.ceil((existing.scheduledAt - Date.now()) / 1000));
    return {
      success: true,
      scheduled: true,
      scheduledAt: existing.scheduledAt,
      delaySeconds: remainingSec,
      message: `Confirmation email already queued for ${record.email} (sending in ${remainingSec}s).`,
    };
  }

  const now = Date.now();
  const targetTime = Math.max(
    now + EMAIL_DISPATCH_DELAY_MS,
    nextAvailableDispatchAt + EMAIL_DISPATCH_DELAY_MS
  );
  nextAvailableDispatchAt = targetTime;

  const delayMs = Math.max(0, targetTime - now);
  const delaySeconds = Math.max(1, Math.ceil(delayMs / 1000));
  const itemId = `mail-${now}-${Math.random().toString(36).slice(2, 7)}`;

  const queueItem: QueuedEmailItem = {
    id: itemId,
    email: record.email.trim(),
    fullName: record.full_name || 'Participant',
    registrationCode: code,
    scheduledAt: targetTime,
    status: 'queued',
  };

  emailQueue = [...emailQueue, queueItem];
  notifyEmailQueueListeners();

  setTimeout(async () => {
    emailQueue = emailQueue.map((item) =>
      item.id === itemId ? { ...item, status: 'sending' } : item
    );
    notifyEmailQueueListeners();

    const result = await dispatchEmailNow(record, { forceResend: options?.forceResend });
    emailQueue = emailQueue.map((item) =>
      item.id === itemId
        ? {
            ...item,
            status: result.success ? 'sent' : 'failed',
            message: result.message || result.error,
          }
        : item
    );
    notifyEmailQueueListeners();

    // Auto-clear completed items after 15 seconds to keep UI tidy
    setTimeout(() => {
      emailQueue = emailQueue.filter((item) => item.id !== itemId || item.status === 'failed');
      notifyEmailQueueListeners();
    }, 15_000);
  }, delayMs);

  return {
    success: true,
    scheduled: true,
    scheduledAt: targetTime,
    delaySeconds,
    message: `Confirmation email scheduled for ${record.email} in ${delaySeconds}s (anti-block delay).`,
  };
}

/**
 * Single function that finds a registered participant by email and sends
 * the exact official YUNIFEST confirmation email with their token & 3-day itinerary.
 *
 * Can be run from any TypeScript file, component, or directly from the browser DevTools:
 *   await window.sendConfirmationEmailToUser('participant@example.com')
 */
export async function sendConfirmationEmailByAddress(
  registeredEmail: string
): Promise<EmailDispatchResult> {
  const cleanEmail = (registeredEmail || '').trim().toLowerCase();
  if (!cleanEmail) {
    return { success: false, error: 'Please provide a valid registered email address.' };
  }

  // 1. Search for a confirmed registration record
  let record: RegistrationRecord | null = null;
  try {
    const all = await registrationStore.getRegistrations();
    record =
      all.find(
        (r) =>
          r.email?.trim().toLowerCase() === cleanEmail &&
          r.registration_status === 'confirmed'
      ) || null;
  } catch (err) {
    console.warn('Could not query registrations list:', err);
  }

  // 2. Fallback search by reference lookup (must also be confirmed)
  if (!record) {
    const refRecord = await registrationStore.getRegistrationByReference(cleanEmail);
    if (refRecord && refRecord.registration_status === 'confirmed') {
      record = refRecord;
    } else if (refRecord) {
      return {
        success: false,
        error: `Registration for "${cleanEmail}" has status "${refRecord.registration_status}" (only confirmed users can be emailed).`,
      };
    }
  }

  if (!record) {
    return {
      success: false,
      error: `No confirmed registration found for "${cleanEmail}". Emails are only sent to confirmed users.`,
    };
  }

  return await sendRegistrationConfirmationEmail(record, { forceResend: true });
}

// Bind to window for instant invocation from browser console
if (typeof window !== 'undefined') {
  (window as any).sendConfirmationEmailToUser = sendConfirmationEmailByAddress;
  (window as any).sendRegistrationConfirmationEmail = sendRegistrationConfirmationEmail;
}
