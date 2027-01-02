-- Tenant display timezone for the audit log.
-- Default America/New_York when an account has not set one.
-- Apply on Dev only.

ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'America/New_York';

COMMENT ON COLUMN public.tenants.timezone IS
  'IANA timezone used to display account activity. Defaults to America/New_York.';
