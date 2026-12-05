-- =========================================================================
-- YUNIFEST 2026 — Track Confirmation Email Delivery Status in Database
-- Run this SQL once in Supabase Dashboard -> SQL Editor -> New Query
-- =========================================================================

ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS email_status VARCHAR(50) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS email_sent_at TIMESTAMPTZ DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_reg_email_status
  ON public.registrations(registration_status, email_status);
