// =========================================================================
// YUNIFEST 2026 - Automated Registration Email Dispatcher (EmailJS)
// Dispatches official confirmation emails ONLY to confirmed registrations
// using EmailJS credentials from environment variables and a 30-second
// anti-spam spacing queue.
// =========================================================================

import { RegistrationRecord } from '../types/database';
import { DEFAULT_WHATSAPP_CHANNEL_URL } from './emailTemplate';
import { registrationStore } from './registrationStore';
import { supabase, isSupabaseConfigured } from './supabase';

const EMAILJS_API_URL = 'https://api.emailjs.com/api/v1.0/email/send';
const SENT_CACHE_STORAGE_KEY = 'yunifest_emailed_confirmed_v1';

export const EMAIL_DISPATCH_DELAY_MS = 0;

function getEmailJsConfig() {
  return {
    serviceId: (
      import.meta.env.YUNIFEST_EMAILJS_SERVICE_ID ||
      import.meta.env.VITE_EMAILJS_SERVICE_ID ||
      ''
    ).trim(),
    templateId: (
      import.meta.env.YUNIFEST_EMAILJS_TEMPLATE_ID ||
      import.meta.env.VITE_EMAILJS_TEMPLATE_ID ||
      ''
    ).trim(),
    publicKey: (
      import.meta.env.YUNIFEST_EMAILJS_PUBLIC_KEY ||
      import.meta.env.VITE_EMAILJS_PUBLIC_KEY ||
      ''
    ).trim(),
  };
}

function isEmailJsConfigured(): boolean {
  const { serviceId, templateId, publicKey } = getEmailJsConfig();
  return Boolean(serviceId && templateId && publicKey);
}

function wasRecentlyEmailed(email: string, registrationCode: string): boolean {
  try {
    const raw = localStorage.getItem(SENT_CACHE_STORAGE_KEY);
    if (!raw) return false;
    const map = JSON.parse(raw) as Record<string, number>;
    const key = `${email.trim().toLowerCase()}|${registrationCode.trim().toUpperCase()}`;
    const sentAt = map[key];
    return Boolean(sentAt && Date.now() - sentAt < 24 * 60 * 60 * 1000);
  } catch {
    return false;
  }
}

function markAsEmailed(email: string, registrationCode: string): void {
  try {
    const raw = localStorage.getItem(SENT_CACHE_STORAGE_KEY);
    const map: Record<string, number> = raw ? JSON.parse(raw) : {};
    const key = `${email.trim().toLowerCase()}|${registrationCode.trim().toUpperCase()}`;
    map[key] = Date.now();
    localStorage.setItem(SENT_CACHE_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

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

export function clearFinishedEmailQueue(): void {
  emailQueue = emailQueue.filter((item) => item.status === 'queued' || item.status === 'sending');
  notifyEmailQueueListeners();
}

/**
 * Returns true when registration_status is confirmed AND email_status is NULL/empty.
 */
export function isConfirmationEmailPending(record: RegistrationRecord): boolean {
  return (
    String(record.registration_status || '').trim().toLowerCase() === 'confirmed' &&
    !String(record.email_status || '').trim() &&
    Boolean(record.email && record.email.trim())
  );
}

/**
 * Verifies live against Supabase that registration_status is 'confirmed' AND
 * email_status is NULL/empty (unless forceResend is explicitly true).
 */
async function ensureEligibleForEmail(
  record: RegistrationRecord,
  forceResend: boolean = false
): Promise<{ eligible: boolean; reason?: string }> {
  const localStatus = String(record.registration_status || '').trim().toLowerCase();
  if (localStatus !== 'confirmed') {
    return {
      eligible: false,
      reason: `Confirmation email skipped: registration status is "${localStatus || 'unknown'}" (must be confirmed).`,
    };
  }

  const localEmailStatus = String(record.email_status || '').trim().toLowerCase();
  if (!forceResend && localEmailStatus === 'sent') {
    return {
      eligible: false,
      reason: `Email already sent for ${record.email} (email_status is "sent").`,
    };
  }

  if (isSupabaseConfigured) {
    try {
      const code = (record.registration_code || '').trim();
      const applyFilter = <T extends { eq: Function; ilike: Function }>(q: T) => {
        if (code && !code.startsWith('PENDING-')) {
          return q.eq('registration_code', code);
        }
        if (record.email && record.event_id) {
          return q.ilike('email', record.email.trim()).eq('event_id', record.event_id);
        }
        return null;
      };

      const filteredWithEmailStatus = applyFilter(
        supabase.from('registrations').select('registration_status, email_status').limit(1)
      );
      if (!filteredWithEmailStatus) {
        return { eligible: true };
      }

      let { data, error }: { data: any[] | null; error: any } = await filteredWithEmailStatus;

      // Fallback if SQL migration for email_status has not been run yet
      if (error && String(error.message || '').toLowerCase().includes('email_status')) {
        const fallbackQuery = applyFilter(
          supabase.from('registrations').select('registration_status').limit(1)
        );
        if (fallbackQuery) {
          const fallbackRes = await fallbackQuery;
          data = fallbackRes.data;
          error = fallbackRes.error;
        }
      }

      if (!error && Array.isArray(data) && data.length > 0) {
        const liveStatus = String(data[0].registration_status || '').trim().toLowerCase();
        if (liveStatus !== 'confirmed') {
          return {
            eligible: false,
            reason: `Confirmation email skipped: live status is "${liveStatus || 'unknown'}" (must be confirmed).`,
          };
        }

        const liveEmailStatus = String(data[0].email_status || '').trim().toLowerCase();
        if (!forceResend && liveEmailStatus === 'sent') {
          return {
            eligible: false,
            reason: `Email already sent in database for ${record.email} (email_status = "sent").`,
          };
        }
      }
    } catch (err) {
      console.warn('Live confirmation/email_status re-check note:', err);
    }
  }

  return { eligible: true };
}

const EMAIL_ADDRESS_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const DEFAULT_TEST_EMAIL = 'sachinvishw193@gmail.com';

async function postEmailJsTemplate(options: {
  toEmail: string;
  regCode: string;
  templateParams: Record<string, string>;
}): Promise<{ ok: boolean; status: number; responseText: string; error?: string }> {
  const { toEmail, regCode, templateParams } = options;
  const { serviceId, templateId, publicKey } = getEmailJsConfig();
  if (!serviceId || !templateId || !publicKey) {
    return {
      ok: false,
      status: 0,
      responseText: '',
      error: 'EmailJS credentials are not configured in environment variables.',
    };
  }

  if (!EMAIL_ADDRESS_REGEX.test(toEmail)) {
    return {
      ok: false,
      status: 0,
      responseText: '',
      error: `Invalid recipient email address: "${toEmail || '(empty)'}"`,
    };
  }

  const requestPayload = JSON.stringify({
    service_id: serviceId,
    template_id: templateId,
    user_id: publicKey,
    template_params: templateParams,
  });

  try {
    let lastStatus = 0;
    let lastResponseText = '';

    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await fetch(EMAILJS_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: requestPayload,
      });

      const responseText = await response.text();
      lastStatus = response.status;
      lastResponseText = responseText;

      if (response.ok) {
        return { ok: true, status: lastStatus, responseText };
      }

      if (response.status === 429 && attempt === 0) {
        console.warn(`EmailJS rate-limited (HTTP 429) for ${toEmail}; retrying in 2.5s...`);
        await new Promise((resolve) => setTimeout(resolve, 2500));
        continue;
      }

      break;
    }

    const errorDetail = lastResponseText
      ? `HTTP ${lastStatus}: ${lastResponseText}`
      : `EmailJS request failed with HTTP ${lastStatus}`;
    console.error('EmailJS rejected request:', {
      status: lastStatus,
      response: lastResponseText,
      email: toEmail,
      regCode,
    });

    return { ok: false, status: lastStatus, responseText: lastResponseText, error: errorDetail };
  } catch (err: any) {
    console.error('Email dispatch via EmailJS failed:', err);
    return {
      ok: false,
      status: 0,
      responseText: '',
      error: err?.message || 'Network error sending email via EmailJS',
    };
  }
}

async function enqueueAndRunEmail(
  meta: { email: string; fullName: string; registrationCode: string },
  runner: () => Promise<EmailDispatchResult>
): Promise<EmailDispatchResult> {
  const now = Date.now();
  const itemId = `mail-${now}-${Math.random().toString(36).slice(2, 7)}`;

  const queueItem: QueuedEmailItem = {
    id: itemId,
    email: meta.email.trim(),
    fullName: meta.fullName || 'Participant',
    registrationCode: meta.registrationCode,
    scheduledAt: now,
    status: 'sending',
  };

  emailQueue = [...emailQueue, queueItem];
  notifyEmailQueueListeners();

  const result = await runner();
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

  setTimeout(() => {
    emailQueue = emailQueue.filter((item) => item.id !== itemId || item.status === 'failed');
    notifyEmailQueueListeners();
  }, 10_000);

  return result;
}

function buildTemplateParams(params: {
  email: string;
  fullName: string;
  registrationCode: string;
  day1Event: string;
  day2Event: string;
  day3Event: string;
  studentIdNumber: string;
  institutionName: string;
  eventName: string;
  transactionId: string;
  amountInr: string;
}): Record<string, string> {
  const cleanEmail = params.email.trim();
  const fullName = params.fullName.trim() || 'Festival Delegate';
  const regCode = params.registrationCode.trim();
  const qrCodeUrl = regCode
    ? `https://quickchart.io/qr?text=${encodeURIComponent(regCode)}&size=220&margin=2&format=png`
    : '';

  return {
    to_email: cleanEmail,
    email: cleanEmail,
    user_email: cleanEmail,
    recipient_email: cleanEmail,
    to: cleanEmail,
    name: fullName,
    to_name: fullName,
    full_name: fullName,
    registration_code: regCode,
    day1_event: params.day1Event,
    day2_event: params.day2Event,
    day3_event: params.day3Event,
    student_id_number: params.studentIdNumber,
    institution_name: params.institutionName,
    event_name: params.eventName,
    transaction_id: params.transactionId,
    amount_inr: params.amountInr,
    whatsapp_url: DEFAULT_WHATSAPP_CHANNEL_URL,
    qr_code_url: qrCodeUrl,
  };
}

/**
 * Immediately posts the confirmation email payload to EmailJS REST API.
 */
async function dispatchEmailNow(
  record: RegistrationRecord,
  options?: { forceResend?: boolean }
): Promise<EmailDispatchResult> {
  if (!record.email) {
    return { success: false, error: 'Recipient email is missing' };
  }

  const { serviceId, templateId, publicKey } = getEmailJsConfig();
  if (!serviceId || !templateId || !publicKey) {
    return { success: false, error: 'EmailJS credentials are not configured in environment variables.' };
  }

  const forceResend = Boolean(options?.forceResend);
  const eligibility = await ensureEligibleForEmail(record, forceResend);
  if (!eligibility.eligible) {
    return {
      success: false,
      error: eligibility.reason || 'Registration is not eligible for confirmation email.',
    };
  }

  const cleanEmail = record.email.trim();
  const regCode = (record.registration_code || '').trim();
  if (!forceResend && wasRecentlyEmailed(cleanEmail, regCode)) {
    return {
      success: true,
      message: `Confirmation email already dispatched within 24h for ${cleanEmail}.`,
    };
  }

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

  const templateParams = buildTemplateParams({
    email: cleanEmail,
    fullName: record.full_name || 'Festival Delegate',
    registrationCode: regCode,
    day1Event,
    day2Event,
    day3Event,
    studentIdNumber: (record.student_id_number || 'Registered Delegate').trim(),
    institutionName: (record.institution_name || 'YBN University, Ranchi').trim(),
    eventName: (record.event_name || 'YUNIFEST 2026 Festival Pass').trim(),
    transactionId:
      record.payment_method === 'cash'
        ? 'CASH PAYMENT (VERIFIED)'
        : (record.transaction_id || 'Verified').trim(),
    amountInr: String(
      record.amount_inr || (record.participant_type === 'ybn_student' ? 399 : 499)
    ),
  });

  const res = await postEmailJsTemplate({
    toEmail: cleanEmail,
    regCode,
    templateParams,
  });

  if (res.ok) {
    const sentAt = new Date().toISOString();
    markAsEmailed(cleanEmail, regCode);
    await registrationStore.updateEmailStatus(regCode || record.id, 'sent', sentAt);
    return { success: true, message: `Email sent via EmailJS to ${cleanEmail}` };
  }

  return {
    success: false,
    error: res.error || 'EmailJS request failed',
  };
}

/**
 * Sends a single standalone test email directly via EmailJS without changing
 * any registration record or Supabase email_status.
 */
export async function sendTestConfirmationEmail(
  recipientEmail: string = DEFAULT_TEST_EMAIL
): Promise<EmailDispatchResult> {
  const cleanEmail = (recipientEmail || DEFAULT_TEST_EMAIL).trim();
  if (!isEmailJsConfigured()) {
    return { success: false, error: 'EmailJS credentials are not configured in environment variables.' };
  }

  const testCode = 'YUNIFEST-TEST-2026';

  return await enqueueAndRunEmail(
    {
      email: cleanEmail,
      fullName: 'EmailJS Single Test',
      registrationCode: testCode,
    },
    async () => {
      const res = await postEmailJsTemplate({
        toEmail: cleanEmail,
        regCode: testCode,
        templateParams: buildTemplateParams({
          email: cleanEmail,
          fullName: 'Sachin Vishwakarma (Test)',
          registrationCode: testCode,
          day1Event: 'Technical & Innovation Day',
          day2Event: 'Cultural Day Showcase & Competitions',
          day3Event: 'Grand Runway & EDM DJ Concert',
          studentIdNumber: 'TEST-VERIFY-001',
          institutionName: 'YBN University, Ranchi',
          eventName: 'YUNIFEST 2026 Festival Pass (Test)',
          transactionId: 'TEST-DISPATCH',
          amountInr: '399',
        }),
      });

      if (res.ok) {
        return {
          success: true,
          message: `Test email sent via EmailJS to ${cleanEmail}`,
        };
      }

      return {
        success: false,
        error: res.error || 'EmailJS test dispatch failed',
      };
    }
  );
}

/**
 * Immediately dispatches official confirmation email via EmailJS ONLY for
 * participants whose registration_status is strictly 'confirmed' (and whose
 * email_status is NULL unless forceResend is true).
 */
export async function sendRegistrationConfirmationEmail(
  record: RegistrationRecord,
  options?: { immediate?: boolean; forceResend?: boolean }
): Promise<EmailDispatchResult> {
  if (!record.email) {
    return { success: false, error: 'Recipient email is missing' };
  }

  if (!isEmailJsConfigured()) {
    return { success: false, error: 'EmailJS credentials are not configured in environment variables.' };
  }

  if (String(record.registration_status || '').trim().toLowerCase() !== 'confirmed') {
    return {
      success: false,
      error: `Confirmation email blocked: registration status is "${record.registration_status || 'unknown'}" (only confirmed registrations receive emails).`,
    };
  }

  const cleanEmail = record.email.trim().toLowerCase();
  const code = (record.registration_code || '').trim();

  if (!options?.forceResend && (Boolean(record.email_status && record.email_status.trim() !== '') || wasRecentlyEmailed(cleanEmail, code))) {
    return {
      success: true,
      message: `Confirmation email already sent for ${record.email}.`,
    };
  }

  if (options?.immediate) {
    return await dispatchEmailNow(record, { forceResend: options?.forceResend });
  }

  // Prevent duplicate in-flight sends for the same participant
  const existing = emailQueue.find(
    (item) =>
      item.email.toLowerCase() === cleanEmail &&
      item.registrationCode === code &&
      (item.status === 'queued' || item.status === 'sending')
  );
  if (existing) {
    return {
      success: true,
      message: `Confirmation email is already sending to ${record.email}.`,
    };
  }

  return await enqueueAndRunEmail(
    {
      email: record.email.trim(),
      fullName: record.full_name || 'Participant',
      registrationCode: code,
    },
    () => dispatchEmailNow(record, { forceResend: options?.forceResend })
  );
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

/**
 * Immediately dispatches confirmation emails ONLY for confirmed registrations
 * where email_status is NULL/empty.
 */
const BATCH_SEND_SPACING_MS = 1300;
let isBatchSending = false;
const waitMs = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function sendConfirmedRegistrationsBatch(
  records: RegistrationRecord[],
  options?: { forceResend?: boolean }
): Promise<{ queuedCount: number; skippedCount: number; message: string }> {
  if (isBatchSending) {
    return {
      queuedCount: 0,
      skippedCount: (records || []).length,
      message: 'A batch email send is already in progress. Please wait for it to finish.',
    };
  }

  const forceResend = Boolean(options?.forceResend);
  const eligible = (records || []).filter((r) =>
    forceResend
      ? String(r.registration_status || '').trim().toLowerCase() === 'confirmed' &&
        Boolean(r.email && r.email.trim())
      : isConfirmationEmailPending(r)
  );

  let sentCount = 0;
  isBatchSending = true;
  try {
    for (let i = 0; i < eligible.length; i++) {
      if (i > 0) {
        await waitMs(BATCH_SEND_SPACING_MS);
      }
      const res = await sendRegistrationConfirmationEmail(eligible[i], { forceResend });
      if (res.success) {
        sentCount++;
      }
    }
  } finally {
    isBatchSending = false;
  }

  const skippedCount = Math.max(0, (records?.length || 0) - eligible.length);
  return {
    queuedCount: sentCount,
    skippedCount,
    message:
      sentCount > 0
        ? `Sent ${sentCount} unsent confirmed email(s) via EmailJS (${skippedCount} skipped).`
        : 'All confirmed registrations already have email_status = sent.',
  };
}

// Bind to window for instant invocation from browser console
if (typeof window !== 'undefined') {
  (window as any).sendConfirmationEmailToUser = sendConfirmationEmailByAddress;
  (window as any).sendRegistrationConfirmationEmail = sendRegistrationConfirmationEmail;
  (window as any).sendConfirmedBatchEmails = sendConfirmedRegistrationsBatch;
  (window as any).sendTestEmail = sendTestConfirmationEmail;
}
