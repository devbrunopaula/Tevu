-- Setup reminder email log + per-user opt-out. Emails are sent from /api/cron/setup-reminders when SETUP_EMAIL_REMINDERS_ENABLED=true.

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS setup_email_reminders boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.user_profiles.setup_email_reminders IS
  'When false, skip setup checklist reminder emails (in-app banner/bell may still show).';

CREATE TABLE IF NOT EXISTS public.setup_reminder_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  channel text NOT NULL,
  sequence_number smallint NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  dedupe_key text NOT NULL,
  CONSTRAINT setup_reminder_log_channel_check CHECK (channel IN ('email', 'in_app')),
  CONSTRAINT setup_reminder_log_sequence_check CHECK (sequence_number BETWEEN 1 AND 6),
  CONSTRAINT setup_reminder_log_dedupe_unique UNIQUE (dedupe_key)
);

CREATE INDEX IF NOT EXISTS setup_reminder_log_tenant_user_idx
  ON public.setup_reminder_log (tenant_id, user_id, channel);

COMMENT ON TABLE public.setup_reminder_log IS
  'Idempotent sends for setup checklist reminders (email sequences 1–6; optional in_app rows).';

ALTER TABLE public.setup_reminder_log ENABLE ROW LEVEL SECURITY;

GRANT EXECUTE ON FUNCTION public.send_daily_setup_reminder_notifications(date) TO service_role;