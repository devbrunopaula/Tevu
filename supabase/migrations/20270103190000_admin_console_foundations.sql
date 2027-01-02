-- Admin Console slice 1 foundations.
--
-- Platform staff roles, permission checks, deactivate-only account lifecycle,
-- shared activity_log (admin console now, tenant Settings > Activity later),
-- and self-hosted app_error_log / app_error_groups.
--
-- Accounts are never hard-deleted. Deactivation sets tenants.status to
-- 'deactivated', stores the previous status, and is reversed by Reactivate.
--
-- activity_log and app_error_log are append-only. Inserts go through
-- SECURITY DEFINER functions. Authenticated clients have no UPDATE or DELETE.
--
-- app_error_log retention is 90 days. Call public.cleanup_app_error_log()
-- to purge older rows. This migration does not schedule that job.
--
-- Apply to the Dev project only. Do not apply to production from this change.

-- ---------------------------------------------------------------------------
-- Tenant lifecycle columns
-- ---------------------------------------------------------------------------

ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS operating_mode text NOT NULL DEFAULT 'leased_on',
  ADD COLUMN IF NOT EXISTS signup_source text NOT NULL DEFAULT 'self_serve',
  ADD COLUMN IF NOT EXISTS last_active_at timestamptz,
  ADD COLUMN IF NOT EXISTS admin_seen_at timestamptz,
  ADD COLUMN IF NOT EXISTS deactivated_at timestamptz,
  ADD COLUMN IF NOT EXISTS deactivation_reason text,
  ADD COLUMN IF NOT EXISTS deactivation_note text,
  ADD COLUMN IF NOT EXISTS status_before_deactivation text;

UPDATE public.tenants
SET signup_source = 'self_serve'
WHERE signup_source IS NULL OR signup_source NOT IN ('self_serve', 'admin_invite');

ALTER TABLE public.tenants DROP CONSTRAINT IF EXISTS tenants_signup_source_check;
ALTER TABLE public.tenants
  ADD CONSTRAINT tenants_signup_source_check
  CHECK (signup_source IN ('self_serve', 'admin_invite'));

ALTER TABLE public.tenants DROP CONSTRAINT IF EXISTS tenants_status_check;
ALTER TABLE public.tenants
  ADD CONSTRAINT tenants_status_check
  CHECK (status IN ('active', 'trialing', 'past_due', 'suspended', 'canceled', 'deactivated'));

ALTER TABLE public.tenants DROP CONSTRAINT IF EXISTS tenants_deactivation_reason_check;
ALTER TABLE public.tenants
  ADD CONSTRAINT tenants_deactivation_reason_check
  CHECK (
    deactivation_reason IS NULL
    OR deactivation_reason IN ('trial_ended', 'non_payment', 'customer_request', 'other')
  );

COMMENT ON COLUMN public.tenants.signup_source IS
  'self_serve when the owner created the workspace, admin_invite when Tevu staff created it.';
COMMENT ON COLUMN public.tenants.last_active_at IS
  'Last time a member of this account used the product.';
COMMENT ON COLUMN public.tenants.admin_seen_at IS
  'When platform staff first opened this account in the Admin Console. Null means unseen.';
COMMENT ON COLUMN public.tenants.status IS
  'Lifecycle: active, trialing, past_due, suspended, canceled, or deactivated. Deactivated keeps all data and is reversible.';

GRANT SELECT (operating_mode, signup_source, last_active_at, admin_seen_at) ON TABLE public.tenants TO authenticated;

-- ---------------------------------------------------------------------------
-- Platform staff
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_type WHERE typname = 'platform_staff_role') THEN
    CREATE TYPE public.platform_staff_role AS ENUM ('owner', 'manager', 'support', 'billing', 'readonly');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.platform_staff (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  role public.platform_staff_role NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  invited_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  last_active_at timestamptz
);

COMMENT ON TABLE public.platform_staff IS
  'Tevu internal staff who can open the Admin Console. Rows are disabled, never deleted.';

CREATE TABLE IF NOT EXISTS public.platform_staff_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  role public.platform_staff_role NOT NULL,
  invited_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked')),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  accepted_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS platform_staff_invites_pending_email_idx
  ON public.platform_staff_invites (lower(email))
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS public.platform_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  anonymize_accounts_enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

INSERT INTO public.platform_settings (id, anonymize_accounts_enabled)
VALUES (true, false)
ON CONFLICT (id) DO NOTHING;

COMMENT ON TABLE public.platform_settings IS
  'Singleton platform flags. anonymize_accounts_enabled stays false until a later legal-erasure slice.';

-- Existing Platform Super Admins become owners.
INSERT INTO public.platform_staff (user_id, role, status)
SELECT profile.id, 'owner', 'active'
FROM public.user_profiles AS profile
WHERE profile.is_platform_super_admin
ON CONFLICT (user_id) DO UPDATE
SET role = 'owner',
    status = 'active';

-- ---------------------------------------------------------------------------
-- Permission helpers
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.platform_staff_role()
RETURNS public.platform_staff_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT staff.role
  FROM public.platform_staff AS staff
  WHERE staff.user_id = auth.uid()
    AND staff.status = 'active';
$$;

CREATE OR REPLACE FUNCTION public.is_platform_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT public.platform_staff_role() IS NOT NULL;
$$;

CREATE OR REPLACE FUNCTION public.platform_has_permission(perm text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_role public.platform_staff_role;
BEGIN
  v_role := public.platform_staff_role();
  IF v_role IS NULL OR perm IS NULL OR length(trim(perm)) = 0 THEN
    RETURN false;
  END IF;

  IF v_role = 'owner' THEN
    RETURN true;
  END IF;

  IF perm IN ('accounts.view', 'audit.view', 'activity.view', 'errors.view', 'staff.view') THEN
    RETURN true;
  END IF;

  IF v_role = 'manager' AND perm IN (
    'accounts.create',
    'accounts.deactivate',
    'accounts.reactivate',
    'accounts.change_plan',
    'accounts.extend_trial',
    'accounts.edit',
    'accounts.notes',
    'accounts.view_as',
    'accounts.resend_invite',
    'billing.view',
    'errors.stack',
    'errors.resolve'
  ) THEN
    RETURN true;
  END IF;

  IF v_role = 'support' AND perm IN (
    'accounts.notes',
    'accounts.view_as',
    'accounts.resend_invite'
  ) THEN
    RETURN true;
  END IF;

  IF v_role = 'billing' AND perm IN ('billing.view') THEN
    RETURN true;
  END IF;

  RETURN false;
END;
$$;

COMMENT ON FUNCTION public.platform_has_permission(text) IS
  'Single source of truth for Admin Console permissions. Owner has every permission.';

REVOKE ALL ON FUNCTION public.platform_staff_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.platform_staff_role() FROM anon;
GRANT EXECUTE ON FUNCTION public.platform_staff_role() TO authenticated;

REVOKE ALL ON FUNCTION public.is_platform_staff() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_platform_staff() FROM anon;
GRANT EXECUTE ON FUNCTION public.is_platform_staff() TO authenticated;

REVOKE ALL ON FUNCTION public.platform_has_permission(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.platform_has_permission(text) FROM anon;
GRANT EXECUTE ON FUNCTION public.platform_has_permission(text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Shared activity log
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.activity_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES public.tenants (id) ON DELETE SET NULL,
  actor_id uuid,
  actor_type text NOT NULL CHECK (actor_type IN ('tenant_user', 'platform_staff', 'system', 'api_key')),
  actor_role text,
  visibility text NOT NULL CHECK (visibility IN ('tenant', 'platform_only')),
  area text NOT NULL DEFAULT 'admin',
  entity_type text,
  entity_id text,
  action text NOT NULL,
  summary text NOT NULL,
  target text,
  before jsonb,
  after jsonb,
  reason text,
  ip text,
  user_agent text,
  request_id text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS activity_log_created_at_idx ON public.activity_log (created_at DESC);
CREATE INDEX IF NOT EXISTS activity_log_tenant_id_idx ON public.activity_log (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS activity_log_actor_id_idx ON public.activity_log (actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS activity_log_action_idx ON public.activity_log (action);

COMMENT ON TABLE public.activity_log IS
  'Append-only activity for the Admin Console and the later tenant Settings Activity page. Staff names stay off tenant-visible summaries.';

CREATE OR REPLACE FUNCTION public.log_activity(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_actor_type text,
  p_actor_role text,
  p_visibility text,
  p_area text,
  p_entity_type text,
  p_entity_id text,
  p_action text,
  p_summary text,
  p_target text,
  p_before jsonb,
  p_after jsonb,
  p_reason text,
  p_ip text,
  p_user_agent text,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF p_actor_type IS NULL OR p_actor_type NOT IN ('tenant_user', 'platform_staff', 'system', 'api_key') THEN
    RAISE EXCEPTION 'invalid actor_type' USING ERRCODE = '22023';
  END IF;
  IF p_visibility IS NULL OR p_visibility NOT IN ('tenant', 'platform_only') THEN
    RAISE EXCEPTION 'invalid visibility' USING ERRCODE = '22023';
  END IF;
  IF p_action IS NULL OR length(trim(p_action)) = 0 OR p_summary IS NULL OR length(trim(p_summary)) = 0 THEN
    RAISE EXCEPTION 'action and summary are required' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.activity_log (
    tenant_id, actor_id, actor_type, actor_role, visibility, area,
    entity_type, entity_id, action, summary, target, before, after,
    reason, ip, user_agent, request_id
  )
  VALUES (
    p_tenant_id, p_actor_id, p_actor_type, p_actor_role, p_visibility, COALESCE(NULLIF(trim(p_area), ''), 'admin'),
    p_entity_type, p_entity_id, trim(p_action), trim(p_summary), p_target, p_before, p_after,
    p_reason, p_ip, p_user_agent, p_request_id
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.log_activity(uuid, uuid, text, text, text, text, text, text, text, text, text, jsonb, jsonb, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.log_activity(uuid, uuid, text, text, text, text, text, text, text, text, text, jsonb, jsonb, text, text, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.log_activity(uuid, uuid, text, text, text, text, text, text, text, text, text, jsonb, jsonb, text, text, text, text) TO service_role;

-- ---------------------------------------------------------------------------
-- Account notes
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.admin_account_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  body text NOT NULL CHECK (char_length(trim(body)) > 0),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS admin_account_notes_tenant_idx
  ON public.admin_account_notes (tenant_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Error log
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.app_error_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES public.tenants (id) ON DELETE SET NULL,
  user_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  source text NOT NULL CHECK (source IN ('server', 'client', 'api', 'edge')),
  route text,
  http_method text,
  status_code integer,
  error_name text,
  message text,
  stack text,
  request_id text NOT NULL,
  app_version text,
  user_agent text,
  device text,
  browser text,
  fingerprint text NOT NULL,
  context jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS app_error_log_occurred_at_idx ON public.app_error_log (occurred_at DESC);
CREATE INDEX IF NOT EXISTS app_error_log_tenant_idx ON public.app_error_log (tenant_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS app_error_log_fingerprint_idx ON public.app_error_log (fingerprint, occurred_at DESC);
CREATE INDEX IF NOT EXISTS app_error_log_request_id_idx ON public.app_error_log (request_id);
CREATE INDEX IF NOT EXISTS app_error_log_user_idx ON public.app_error_log (user_id, occurred_at DESC);

COMMENT ON TABLE public.app_error_log IS
  'Self-hosted application errors. Platform staff only. Retention is 90 days via cleanup_app_error_log(). Tenants see only the Error ID.';

CREATE TABLE IF NOT EXISTS public.app_error_groups (
  fingerprint text PRIMARY KEY,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'ignored')),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  note text
);

COMMENT ON TABLE public.app_error_groups IS
  'Resolved or ignored state for an error fingerprint. Status changes are written to activity_log.';

CREATE OR REPLACE FUNCTION public.redact_error_text(p_value text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v text;
BEGIN
  IF p_value IS NULL THEN
    RETURN NULL;
  END IF;
  v := p_value;
  v := pg_catalog.regexp_replace(v, '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}', '[redacted-email]', 'gi');
  v := pg_catalog.regexp_replace(v, '(\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}', '[redacted-phone]', 'g');
  v := pg_catalog.regexp_replace(v, '(password|passwd|secret|token|authorization|api[_-]?key)\s*[:=]\s*\S+', '\1=[redacted]', 'gi');
  RETURN left(v, 2000);
END;
$$;

CREATE OR REPLACE FUNCTION public.log_app_error(
  p_tenant_id uuid,
  p_user_id uuid,
  p_source text,
  p_route text,
  p_http_method text,
  p_status_code integer,
  p_error_name text,
  p_message text,
  p_stack text,
  p_request_id text,
  p_app_version text,
  p_user_agent text,
  p_device text,
  p_browser text,
  p_fingerprint text,
  p_context jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_id uuid;
  v_request_id text;
  v_fingerprint text;
BEGIN
  IF p_source IS NULL OR p_source NOT IN ('server', 'client', 'api', 'edge') THEN
    RAISE EXCEPTION 'invalid source' USING ERRCODE = '22023';
  END IF;

  v_request_id := COALESCE(NULLIF(trim(p_request_id), ''), pg_catalog.gen_random_uuid()::text);
  v_fingerprint := COALESCE(NULLIF(trim(p_fingerprint), ''), md5(COALESCE(p_error_name, '') || '|' || COALESCE(p_route, '') || '|' || COALESCE(p_message, '')));

  INSERT INTO public.app_error_log (
    tenant_id, user_id, source, route, http_method, status_code, error_name,
    message, stack, request_id, app_version, user_agent, device, browser,
    fingerprint, context
  )
  VALUES (
    p_tenant_id,
    p_user_id,
    p_source,
    left(p_route, 500),
    left(p_http_method, 16),
    p_status_code,
    left(p_error_name, 200),
    public.redact_error_text(p_message),
    CASE WHEN p_source = 'client' THEN NULL ELSE left(p_stack, 8000) END,
    v_request_id,
    left(p_app_version, 40),
    left(p_user_agent, 400),
    left(p_device, 80),
    left(p_browser, 80),
    v_fingerprint,
    COALESCE(p_context, '{}'::jsonb)
  )
  RETURNING id INTO v_id;

  INSERT INTO public.app_error_groups (fingerprint, status)
  VALUES (v_fingerprint, 'open')
  ON CONFLICT (fingerprint) DO NOTHING;

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.cleanup_app_error_log()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_deleted integer;
BEGIN
  DELETE FROM public.app_error_log
  WHERE occurred_at < pg_catalog.now() - interval '90 days';
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.redact_error_text(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redact_error_text(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.redact_error_text(text) TO service_role;

REVOKE ALL ON FUNCTION public.log_app_error(uuid, uuid, text, text, text, integer, text, text, text, text, text, text, text, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.log_app_error(uuid, uuid, text, text, text, integer, text, text, text, text, text, text, text, text, text, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.log_app_error(uuid, uuid, text, text, text, integer, text, text, text, text, text, text, text, text, text, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.cleanup_app_error_log() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cleanup_app_error_log() FROM anon;
REVOKE ALL ON FUNCTION public.cleanup_app_error_log() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_app_error_log() TO service_role;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

ALTER TABLE public.platform_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_staff FORCE ROW LEVEL SECURITY;
ALTER TABLE public.platform_staff_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_staff_invites FORCE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE public.activity_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_log FORCE ROW LEVEL SECURITY;
ALTER TABLE public.admin_account_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_account_notes FORCE ROW LEVEL SECURITY;
ALTER TABLE public.app_error_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_error_log FORCE ROW LEVEL SECURITY;
ALTER TABLE public.app_error_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_error_groups FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS platform_staff_select ON public.platform_staff;
CREATE POLICY platform_staff_select
  ON public.platform_staff FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.platform_has_permission('staff.view'));

DROP POLICY IF EXISTS platform_staff_invites_select ON public.platform_staff_invites;
CREATE POLICY platform_staff_invites_select
  ON public.platform_staff_invites FOR SELECT TO authenticated
  USING (public.platform_has_permission('staff.view'));

DROP POLICY IF EXISTS platform_settings_select ON public.platform_settings;
CREATE POLICY platform_settings_select
  ON public.platform_settings FOR SELECT TO authenticated
  USING (public.is_platform_staff());

DROP POLICY IF EXISTS activity_log_select_staff ON public.activity_log;
CREATE POLICY activity_log_select_staff
  ON public.activity_log FOR SELECT TO authenticated
  USING (public.platform_has_permission('audit.view'));

DROP POLICY IF EXISTS activity_log_select_tenant ON public.activity_log;
CREATE POLICY activity_log_select_tenant
  ON public.activity_log FOR SELECT TO authenticated
  USING (
    visibility = 'tenant'
    AND tenant_id IS NOT NULL
    AND tenant_id IN (SELECT public.user_tenant_ids())
    AND public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']::text[])
  );

DROP POLICY IF EXISTS admin_account_notes_select ON public.admin_account_notes;
CREATE POLICY admin_account_notes_select
  ON public.admin_account_notes FOR SELECT TO authenticated
  USING (public.platform_has_permission('accounts.view'));

DROP POLICY IF EXISTS app_error_log_select ON public.app_error_log;
CREATE POLICY app_error_log_select
  ON public.app_error_log FOR SELECT TO authenticated
  USING (public.platform_has_permission('errors.view'));

DROP POLICY IF EXISTS app_error_groups_select ON public.app_error_groups;
CREATE POLICY app_error_groups_select
  ON public.app_error_groups FOR SELECT TO authenticated
  USING (public.platform_has_permission('errors.view'));

DROP POLICY IF EXISTS tenants_platform_staff_select ON public.tenants;
CREATE POLICY tenants_platform_staff_select
  ON public.tenants FOR SELECT TO authenticated
  USING (public.platform_has_permission('accounts.view'));

REVOKE ALL ON TABLE public.platform_staff FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.platform_staff_invites FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.platform_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.activity_log FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.admin_account_notes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.app_error_log FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.app_error_groups FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.platform_staff TO authenticated;
GRANT SELECT ON TABLE public.platform_staff_invites TO authenticated;
GRANT SELECT ON TABLE public.platform_settings TO authenticated;
GRANT SELECT ON TABLE public.activity_log TO authenticated;
GRANT SELECT ON TABLE public.admin_account_notes TO authenticated;
GRANT SELECT ON TABLE public.app_error_log TO authenticated;
GRANT SELECT ON TABLE public.app_error_groups TO authenticated;

GRANT ALL ON TABLE public.platform_staff TO service_role;
GRANT ALL ON TABLE public.platform_staff_invites TO service_role;
GRANT ALL ON TABLE public.platform_settings TO service_role;
GRANT SELECT, INSERT ON TABLE public.activity_log TO service_role;
GRANT ALL ON TABLE public.admin_account_notes TO service_role;
GRANT SELECT, INSERT ON TABLE public.app_error_log TO service_role;
GRANT ALL ON TABLE public.app_error_groups TO service_role;

-- No UPDATE/DELETE grants on activity_log or app_error_log for any client role.
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.activity_log FROM PUBLIC, anon, authenticated, service_role;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.app_error_log FROM PUBLIC, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Admin read / write RPCs
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_require(perm text)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
BEGIN
  IF NOT COALESCE(public.platform_has_permission(perm), false) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_plan_mrr_cents(p_plan text, p_status text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_status IN ('active', 'past_due') AND p_plan = 'solo' THEN 999
    WHEN p_status IN ('active', 'past_due') AND p_plan = 'fleet' THEN 3999
    WHEN p_status IN ('active', 'past_due') AND p_plan = 'enterprise' THEN 9900
    ELSE 0
  END;
$$;

CREATE OR REPLACE FUNCTION public.admin_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_mrr integer;
  v_active integer;
  v_trials integer;
  v_ending integer;
  v_new integer;
  v_churned integer;
  v_past_due integer;
  v_converted integer;
  v_trial_starts integer;
BEGIN
  PERFORM public.admin_require('accounts.view');

  SELECT COALESCE(SUM(public.admin_plan_mrr_cents(plan_tier, status)), 0)
  INTO v_mrr
  FROM public.tenants;

  SELECT count(*)::int INTO v_active FROM public.tenants WHERE status = 'active';
  SELECT count(*)::int INTO v_trials FROM public.tenants WHERE status = 'trialing';
  SELECT count(*)::int INTO v_ending
  FROM public.tenants
  WHERE status = 'trialing'
    AND trial_ends_at IS NOT NULL
    AND trial_ends_at <= pg_catalog.now() + interval '3 days';
  SELECT count(*)::int INTO v_new
  FROM public.tenants
  WHERE created_at >= pg_catalog.now() - interval '7 days';
  SELECT count(*)::int INTO v_churned
  FROM public.tenants
  WHERE status IN ('deactivated', 'canceled', 'suspended')
    AND COALESCE(deactivated_at, updated_at) >= pg_catalog.now() - interval '30 days';
  SELECT count(*)::int INTO v_past_due FROM public.tenants WHERE status = 'past_due';
  SELECT count(*)::int INTO v_converted
  FROM public.tenants
  WHERE status = 'active'
    AND created_at >= pg_catalog.now() - interval '90 days';
  SELECT count(*)::int INTO v_trial_starts
  FROM public.tenants
  WHERE created_at >= pg_catalog.now() - interval '90 days';

  RETURN jsonb_build_object(
    'mrr_cents', v_mrr,
    'arr_cents', v_mrr * 12,
    'active_tenants', v_active,
    'trials', v_trials,
    'trials_ending_soon', v_ending,
    'new_signups_7d', v_new,
    'churned_30d', v_churned,
    'past_due', v_past_due,
    'trial_to_paid_pct', CASE WHEN v_trial_starts = 0 THEN 0 ELSE round((v_converted::numeric / v_trial_starts::numeric) * 100) END
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_accounts()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
BEGIN
  PERFORM public.admin_require('accounts.view');

  RETURN COALESCE((
    SELECT jsonb_agg(row_to_json(listed)::jsonb ORDER BY listed.created_at DESC)
    FROM (
      SELECT
        tenant.id,
        tenant.name,
        tenant.slug,
        tenant.plan_tier,
        tenant.status,
        tenant.operating_mode,
        tenant.signup_source,
        tenant.trial_ends_at,
        tenant.last_active_at,
        tenant.admin_seen_at,
        tenant.created_at,
        tenant.deactivation_reason,
        public.admin_plan_mrr_cents(tenant.plan_tier, tenant.status) AS mrr_cents,
        (
          SELECT profile.full_name
          FROM public.tenant_memberships AS membership
          JOIN public.user_profiles AS profile ON profile.id = membership.user_id
          WHERE membership.tenant_id = tenant.id
            AND membership.role = 'tenant_owner'
          ORDER BY membership.created_at
          LIMIT 1
        ) AS owner_name,
        (
          SELECT profile.email
          FROM public.tenant_memberships AS membership
          JOIN public.user_profiles AS profile ON profile.id = membership.user_id
          WHERE membership.tenant_id = tenant.id
            AND membership.role = 'tenant_owner'
          ORDER BY membership.created_at
          LIMIT 1
        ) AS owner_email,
        (
          SELECT count(*)::int
          FROM public.tenant_memberships AS membership
          WHERE membership.tenant_id = tenant.id
            AND membership.status = 'active'
        ) AS user_count,
        CASE
          WHEN to_regclass('public.equipment_units') IS NULL THEN 0
          ELSE (SELECT count(*)::int FROM public.equipment_units AS unit WHERE unit.tenant_id = tenant.id)
        END AS truck_count
      FROM public.tenants AS tenant
    ) AS listed
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_account(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_row jsonb;
BEGIN
  PERFORM public.admin_require('accounts.view');

  UPDATE public.tenants
  SET admin_seen_at = COALESCE(admin_seen_at, pg_catalog.now())
  WHERE id = p_tenant_id;

  SELECT jsonb_build_object(
    'id', tenant.id,
    'name', tenant.name,
    'slug', tenant.slug,
    'plan_tier', tenant.plan_tier,
    'status', tenant.status,
    'operating_mode', tenant.operating_mode,
    'signup_source', tenant.signup_source,
    'trial_ends_at', tenant.trial_ends_at,
    'last_active_at', tenant.last_active_at,
    'admin_seen_at', tenant.admin_seen_at,
    'created_at', tenant.created_at,
    'deactivated_at', tenant.deactivated_at,
    'deactivation_reason', tenant.deactivation_reason,
    'deactivation_note', tenant.deactivation_note,
    'mrr_cents', public.admin_plan_mrr_cents(tenant.plan_tier, tenant.status),
    'stripe_customer_id', CASE WHEN public.platform_has_permission('billing.view') THEN tenant.stripe_customer_id ELSE NULL END,
    'stripe_subscription_id', CASE WHEN public.platform_has_permission('billing.view') THEN tenant.stripe_subscription_id ELSE NULL END,
    'subscription_status', CASE WHEN public.platform_has_permission('billing.view') THEN tenant.subscription_status ELSE NULL END,
    'current_period_end', CASE WHEN public.platform_has_permission('billing.view') THEN tenant.current_period_end ELSE NULL END,
    'user_count', (SELECT count(*) FROM public.tenant_memberships WHERE tenant_id = tenant.id AND status = 'active'),
    'truck_count', CASE WHEN to_regclass('public.equipment_units') IS NULL THEN 0 ELSE (SELECT count(*) FROM public.equipment_units WHERE tenant_id = tenant.id) END,
    'load_count', CASE WHEN to_regclass('public.loads') IS NULL THEN 0 ELSE (SELECT count(*) FROM public.loads WHERE tenant_id = tenant.id) END,
    'error_count_7d', (
      SELECT count(*) FROM public.app_error_log
      WHERE tenant_id = tenant.id AND occurred_at >= pg_catalog.now() - interval '7 days'
    )
  )
  INTO v_row
  FROM public.tenants AS tenant
  WHERE tenant.id = p_tenant_id;

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_account_users(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
BEGIN
  PERFORM public.admin_require('accounts.view');
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'user_id', membership.user_id,
      'role', membership.role,
      'status', membership.status,
      'created_at', membership.created_at,
      'name', profile.full_name,
      'email', profile.email
    ) ORDER BY membership.created_at)
    FROM public.tenant_memberships AS membership
    LEFT JOIN public.user_profiles AS profile ON profile.id = membership.user_id
    WHERE membership.tenant_id = p_tenant_id
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_search(p_query text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_q text;
BEGIN
  PERFORM public.admin_require('accounts.view');
  v_q := trim(COALESCE(p_query, ''));
  IF length(v_q) < 2 THEN
    RETURN jsonb_build_object('accounts', '[]'::jsonb, 'errors', '[]'::jsonb);
  END IF;

  RETURN jsonb_build_object(
    'accounts', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', tenant.id, 'name', tenant.name, 'slug', tenant.slug, 'status', tenant.status))
      FROM public.tenants AS tenant
      WHERE tenant.name ILIKE '%' || v_q || '%'
         OR tenant.slug ILIKE '%' || v_q || '%'
         OR EXISTS (
           SELECT 1
           FROM public.tenant_memberships AS membership
           JOIN public.user_profiles AS profile ON profile.id = membership.user_id
           WHERE membership.tenant_id = tenant.id
             AND (profile.email ILIKE '%' || v_q || '%' OR profile.full_name ILIKE '%' || v_q || '%')
         )
      LIMIT 8
    ), '[]'::jsonb),
    'errors', CASE WHEN public.platform_has_permission('errors.view') THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', err.id,
        'request_id', err.request_id,
        'message', err.message,
        'tenant_id', err.tenant_id,
        'fingerprint', err.fingerprint
      ))
      FROM public.app_error_log AS err
      WHERE err.request_id ILIKE v_q || '%'
         OR err.request_id ILIKE '%' || v_q || '%'
      LIMIT 8
    ), '[]'::jsonb) ELSE '[]'::jsonb END
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_deactivate_account(
  p_tenant_id uuid,
  p_reason text,
  p_note text,
  p_ip text,
  p_user_agent text,
  p_request_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_before jsonb;
  v_name text;
BEGIN
  PERFORM public.admin_require('accounts.deactivate');
  IF p_reason IS NULL OR p_reason NOT IN ('trial_ended', 'non_payment', 'customer_request', 'other') THEN
    RAISE EXCEPTION 'reason required' USING ERRCODE = '22023';
  END IF;
  IF p_reason = 'other' AND (p_note IS NULL OR length(trim(p_note)) = 0) THEN
    RAISE EXCEPTION 'note required' USING ERRCODE = '22023';
  END IF;

  SELECT jsonb_build_object('status', status, 'name', name), name
  INTO v_before, v_name
  FROM public.tenants
  WHERE id = p_tenant_id;

  IF v_name IS NULL THEN
    RAISE EXCEPTION 'account not found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.tenants
  SET status_before_deactivation = CASE WHEN status = 'deactivated' THEN status_before_deactivation ELSE status END,
      status = 'deactivated',
      deactivated_at = pg_catalog.now(),
      deactivation_reason = p_reason,
      deactivation_note = NULLIF(trim(p_note), '')
  WHERE id = p_tenant_id;

  PERFORM public.log_activity(
    p_tenant_id, auth.uid(), 'platform_staff', public.platform_staff_role()::text, 'tenant', 'accounts',
    'tenant', p_tenant_id::text, 'account.deactivated',
    'Tevu Support deactivated this account',
    v_name, v_before, jsonb_build_object('status', 'deactivated', 'reason', p_reason),
    COALESCE(p_note, p_reason), p_ip, p_user_agent, p_request_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reactivate_account(
  p_tenant_id uuid,
  p_ip text,
  p_user_agent text,
  p_request_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_restore text;
  v_name text;
BEGIN
  PERFORM public.admin_require('accounts.reactivate');

  SELECT COALESCE(status_before_deactivation, 'active'), name
  INTO v_restore, v_name
  FROM public.tenants
  WHERE id = p_tenant_id;

  IF v_name IS NULL THEN
    RAISE EXCEPTION 'account not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_restore NOT IN ('active', 'trialing', 'past_due', 'suspended', 'canceled') THEN
    v_restore := 'active';
  END IF;

  UPDATE public.tenants
  SET status = v_restore,
      deactivated_at = NULL,
      deactivation_reason = NULL,
      deactivation_note = NULL,
      status_before_deactivation = NULL
  WHERE id = p_tenant_id;

  PERFORM public.log_activity(
    p_tenant_id, auth.uid(), 'platform_staff', public.platform_staff_role()::text, 'tenant', 'accounts',
    'tenant', p_tenant_id::text, 'account.reactivated',
    'Tevu Support reactivated this account',
    v_name, jsonb_build_object('status', 'deactivated'), jsonb_build_object('status', v_restore),
    NULL, p_ip, p_user_agent, p_request_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_extend_trial(
  p_tenant_id uuid,
  p_days integer,
  p_ip text,
  p_user_agent text,
  p_request_id text
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_end timestamptz;
  v_name text;
  v_before timestamptz;
BEGIN
  PERFORM public.admin_require('accounts.extend_trial');
  IF p_days IS NULL OR p_days < 1 OR p_days > 90 THEN
    RAISE EXCEPTION 'invalid days' USING ERRCODE = '22023';
  END IF;

  SELECT trial_ends_at, name INTO v_before, v_name FROM public.tenants WHERE id = p_tenant_id;
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'account not found' USING ERRCODE = 'P0002';
  END IF;

  v_end := GREATEST(COALESCE(v_before, pg_catalog.now()), pg_catalog.now()) + make_interval(days => p_days);

  UPDATE public.tenants
  SET trial_ends_at = v_end,
      status = CASE WHEN status = 'deactivated' THEN status ELSE 'trialing' END
  WHERE id = p_tenant_id;

  PERFORM public.log_activity(
    p_tenant_id, auth.uid(), 'platform_staff', public.platform_staff_role()::text, 'tenant', 'accounts',
    'tenant', p_tenant_id::text, 'account.trial_extended',
    'Tevu Support extended this trial',
    v_name, jsonb_build_object('trial_ends_at', v_before), jsonb_build_object('trial_ends_at', v_end, 'days', p_days),
    p_days::text || ' days', p_ip, p_user_agent, p_request_id
  );

  RETURN v_end;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_change_plan(
  p_tenant_id uuid,
  p_plan text,
  p_ip text,
  p_user_agent text,
  p_request_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_before text;
  v_name text;
BEGIN
  PERFORM public.admin_require('accounts.change_plan');
  IF p_plan IS NULL OR p_plan NOT IN ('solo', 'fleet', 'enterprise') THEN
    RAISE EXCEPTION 'invalid plan' USING ERRCODE = '22023';
  END IF;

  SELECT plan_tier, name INTO v_before, v_name FROM public.tenants WHERE id = p_tenant_id;
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'account not found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.tenants SET plan_tier = p_plan WHERE id = p_tenant_id;

  PERFORM public.log_activity(
    p_tenant_id, auth.uid(), 'platform_staff', public.platform_staff_role()::text, 'tenant', 'accounts',
    'tenant', p_tenant_id::text, 'account.plan_changed',
    'Tevu Support changed your plan',
    v_name, jsonb_build_object('plan_tier', v_before), jsonb_build_object('plan_tier', p_plan),
    NULL, p_ip, p_user_agent, p_request_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_add_note(
  p_tenant_id uuid,
  p_body text,
  p_ip text,
  p_user_agent text,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_id uuid;
BEGIN
  PERFORM public.admin_require('accounts.notes');
  IF p_body IS NULL OR length(trim(p_body)) = 0 THEN
    RAISE EXCEPTION 'note required' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.admin_account_notes (tenant_id, author_id, body)
  VALUES (p_tenant_id, auth.uid(), trim(p_body))
  RETURNING id INTO v_id;

  PERFORM public.log_activity(
    p_tenant_id, auth.uid(), 'platform_staff', public.platform_staff_role()::text, 'platform_only', 'accounts',
    'note', v_id::text, 'account.note_added',
    'Added an internal note',
    p_tenant_id::text, NULL, jsonb_build_object('note_id', v_id),
    NULL, p_ip, p_user_agent, p_request_id
  );

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_create_account(
  p_name text,
  p_slug text,
  p_plan_tier text,
  p_operating_mode text,
  p_owner_email text,
  p_owner_name text,
  p_trial_days integer,
  p_ip text,
  p_user_agent text,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_tenant_id uuid;
  v_trial integer;
BEGIN
  PERFORM public.admin_require('accounts.create');
  IF p_name IS NULL OR char_length(trim(p_name)) < 2 THEN
    RAISE EXCEPTION 'invalid company name' USING ERRCODE = '22023';
  END IF;
  IF p_slug IS NULL OR p_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' THEN
    RAISE EXCEPTION 'invalid slug' USING ERRCODE = '22023';
  END IF;
  IF p_plan_tier IS NULL OR p_plan_tier NOT IN ('solo', 'fleet', 'enterprise') THEN
    RAISE EXCEPTION 'invalid plan' USING ERRCODE = '22023';
  END IF;
  IF p_operating_mode IS NULL OR p_operating_mode NOT IN ('own_authority', 'leased_on') THEN
    RAISE EXCEPTION 'invalid operating mode' USING ERRCODE = '22023';
  END IF;

  v_trial := COALESCE(p_trial_days, 14);
  IF v_trial < 0 OR v_trial > 90 THEN
    RAISE EXCEPTION 'invalid trial' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.tenants (
    name, slug, plan_tier, status, operating_mode, signup_source,
    subscription_status, trial_ends_at
  )
  VALUES (
    trim(p_name), lower(trim(p_slug)), p_plan_tier, 'trialing', p_operating_mode, 'admin_invite',
    'trialing', pg_catalog.now() + make_interval(days => v_trial)
  )
  RETURNING id INTO v_tenant_id;

  INSERT INTO public.tenant_truck_setup (tenant_id)
  VALUES (v_tenant_id)
  ON CONFLICT (tenant_id) DO NOTHING;

  IF p_owner_email IS NOT NULL AND length(trim(p_owner_email)) > 0 THEN
    INSERT INTO public.tenant_invites (tenant_id, created_by, invited_email, invite_role, status)
    VALUES (v_tenant_id, auth.uid(), lower(trim(p_owner_email)), 'admin', 'pending');
  END IF;

  PERFORM public.log_activity(
    v_tenant_id, auth.uid(), 'platform_staff', public.platform_staff_role()::text, 'tenant', 'accounts',
    'tenant', v_tenant_id::text, 'account.created_admin_invite',
    'Tevu Support created this account',
    trim(p_name), NULL,
    jsonb_build_object('signup_source', 'admin_invite', 'owner_email', lower(trim(COALESCE(p_owner_email, ''))), 'owner_name', p_owner_name),
    'Admin invite', p_ip, p_user_agent, p_request_id
  );

  RETURN v_tenant_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_error_group_status(
  p_fingerprint text,
  p_status text,
  p_note text,
  p_ip text,
  p_user_agent text,
  p_request_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_before text;
BEGIN
  PERFORM public.admin_require('errors.resolve');
  IF p_status IS NULL OR p_status NOT IN ('open', 'resolved', 'ignored') THEN
    RAISE EXCEPTION 'invalid status' USING ERRCODE = '22023';
  END IF;

  SELECT status INTO v_before FROM public.app_error_groups WHERE fingerprint = p_fingerprint;

  INSERT INTO public.app_error_groups (fingerprint, status, updated_by, updated_at, note)
  VALUES (p_fingerprint, p_status, auth.uid(), pg_catalog.now(), p_note)
  ON CONFLICT (fingerprint) DO UPDATE
  SET status = EXCLUDED.status,
      updated_by = EXCLUDED.updated_by,
      updated_at = EXCLUDED.updated_at,
      note = EXCLUDED.note;

  PERFORM public.log_activity(
    NULL, auth.uid(), 'platform_staff', public.platform_staff_role()::text, 'platform_only', 'errors',
    'error_group', p_fingerprint, 'error_group.status_changed',
    'Updated error group status',
    p_fingerprint, jsonb_build_object('status', v_before), jsonb_build_object('status', p_status),
    p_note, p_ip, p_user_agent, p_request_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_staff(
  p_user_id uuid,
  p_role public.platform_staff_role,
  p_status text,
  p_ip text,
  p_user_agent text,
  p_request_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_before jsonb;
BEGIN
  PERFORM public.admin_require('staff.manage');
  IF p_status IS NOT NULL AND p_status NOT IN ('active', 'disabled') THEN
    RAISE EXCEPTION 'invalid status' USING ERRCODE = '22023';
  END IF;

  SELECT jsonb_build_object('role', role, 'status', status) INTO v_before
  FROM public.platform_staff WHERE user_id = p_user_id;

  UPDATE public.platform_staff
  SET role = COALESCE(p_role, role),
      status = COALESCE(p_status, status)
  WHERE user_id = p_user_id;

  PERFORM public.log_activity(
    NULL, auth.uid(), 'platform_staff', public.platform_staff_role()::text, 'platform_only', 'staff',
    'staff', p_user_id::text, 'staff.updated',
    'Updated a staff member',
    p_user_id::text, v_before, jsonb_build_object('role', p_role, 'status', p_status),
    NULL, p_ip, p_user_agent, p_request_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.touch_tenant_last_active()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
BEGIN
  UPDATE public.tenants
  SET last_active_at = pg_catalog.now()
  WHERE id IN (SELECT public.user_tenant_ids());

  UPDATE public.platform_staff
  SET last_active_at = pg_catalog.now()
  WHERE user_id = auth.uid()
    AND status = 'active';
END;
$$;

-- Self-serve signup marks the source and writes an activity row.
CREATE OR REPLACE FUNCTION public.create_onboarding_workspace(
  p_name text,
  p_slug text,
  p_plan_tier text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_user_id uuid;
  v_name text;
  v_slug text;
  v_tenant_id uuid;
  v_trial_end timestamptz;
  v_raw_meta_phone text;
  v_meta_phone text;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'sign in required' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.tenant_memberships AS membership
    WHERE membership.user_id = v_user_id
      AND membership.status = 'active'
  ) THEN
    RAISE EXCEPTION 'workspace already exists for this account' USING ERRCODE = '42501';
  END IF;

  v_name := trim(p_name);
  v_slug := lower(trim(p_slug));
  IF char_length(v_name) < 2 OR char_length(v_name) > 160 THEN
    RAISE EXCEPTION 'invalid company name' USING ERRCODE = '22023';
  END IF;
  IF NOT public.check_workspace_slug_available(v_slug) THEN
    RAISE EXCEPTION 'workspace url unavailable' USING ERRCODE = '23505';
  END IF;
  IF p_plan_tier IS NULL OR p_plan_tier NOT IN ('solo', 'fleet', 'enterprise') THEN
    RAISE EXCEPTION 'invalid plan' USING ERRCODE = '22023';
  END IF;

  SELECT NULLIF(pg_catalog.btrim(COALESCE(auth_user.raw_user_meta_data ->> 'phone', '')), '')
  INTO v_raw_meta_phone
  FROM auth.users AS auth_user
  WHERE auth_user.id = v_user_id;

  v_meta_phone := NULL;
  IF v_raw_meta_phone IS NOT NULL THEN
    IF v_raw_meta_phone ~ '^[0-9]{10}$' THEN
      v_meta_phone :=
        '(' || pg_catalog.substr(v_raw_meta_phone, 1, 3) || ') '
        || pg_catalog.substr(v_raw_meta_phone, 4, 3) || '-'
        || pg_catalog.substr(v_raw_meta_phone, 7, 4);
    ELSE
      v_meta_phone := v_raw_meta_phone;
    END IF;
  END IF;

  v_trial_end := pg_catalog.now() + interval '14 days';

  INSERT INTO public.tenants (
    name, slug, plan_tier, status, subscription_status, trial_ends_at, signup_source
  )
  VALUES (
    v_name, v_slug, p_plan_tier, 'trialing', 'trialing', v_trial_end, 'self_serve'
  )
  RETURNING id INTO v_tenant_id;

  INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status)
  VALUES (v_tenant_id, v_user_id, 'tenant_owner', 'active');

  UPDATE public.user_profiles
  SET
    active_tenant_id = v_tenant_id,
    company_name = COALESCE(NULLIF(pg_catalog.btrim(company_name), ''), v_name),
    phone = COALESCE(NULLIF(pg_catalog.btrim(phone), ''), v_meta_phone)
  WHERE id = v_user_id;

  INSERT INTO public.tenant_truck_setup (tenant_id)
  VALUES (v_tenant_id)
  ON CONFLICT (tenant_id) DO NOTHING;

  PERFORM public.log_activity(
    v_tenant_id, v_user_id, 'tenant_user', 'tenant_owner', 'tenant', 'accounts',
    'tenant', v_tenant_id::text, 'account.created_self_serve',
    'Account created',
    v_name, NULL, jsonb_build_object('signup_source', 'self_serve'),
    'Self-serve signup', NULL, NULL, NULL
  );

  RETURN v_tenant_id;
END;
$$;

-- Block deactivated accounts from tenant reads used by the product shell.
CREATE OR REPLACE FUNCTION public.tenant_is_accessible(p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tenants AS tenant
    WHERE tenant.id = p_tenant_id
      AND tenant.status NOT IN ('deactivated', 'suspended', 'canceled')
  );
$$;

REVOKE ALL ON FUNCTION public.admin_require(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_overview() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_list_accounts() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_get_account(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_account_users(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_search(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_deactivate_account(uuid, text, text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_reactivate_account(uuid, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_extend_trial(uuid, integer, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_change_plan(uuid, text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_add_note(uuid, text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_create_account(text, text, text, text, text, text, integer, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_set_error_group_status(text, text, text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_update_staff(uuid, public.platform_staff_role, text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.touch_tenant_last_active() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.tenant_is_accessible(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.admin_overview() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_accounts() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_account(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_account_users(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_search(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_deactivate_account(uuid, text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reactivate_account(uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_extend_trial(uuid, integer, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_change_plan(uuid, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_add_note(uuid, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_account(text, text, text, text, text, text, integer, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_error_group_status(text, text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_staff(uuid, public.platform_staff_role, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.touch_tenant_last_active() TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenant_is_accessible(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenant_is_accessible(uuid) TO service_role;

-- tenant_billing: platform staff with billing.view can read billing columns.
-- In-app billing (20270103180000) replaces this view with a table. Do not
-- recreate the view when that table is already present.
DO $tenant_billing_view$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS rel
    JOIN pg_catalog.pg_namespace AS nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'tenant_billing'
      AND rel.relkind = 'r'
  ) THEN
    RETURN;
  END IF;

  EXECUTE $view$
CREATE OR REPLACE VIEW public.tenant_billing
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  tenants.id,
  tenants.stripe_customer_id,
  tenants.stripe_subscription_id,
  tenants.stripe_price_id,
  tenants.subscription_status,
  tenants.trial_ends_at,
  tenants.current_period_end,
  tenants.cancel_at_period_end,
  tenants.plan_tier
FROM public.tenants AS tenants
WHERE public.has_tenant_role(tenants.id, ARRAY['tenant_owner']::text[])
   OR COALESCE(public.is_platform_super_admin(), false)
   OR COALESCE(public.platform_has_permission('billing.view'), false)
$view$;
END
$tenant_billing_view$;

-- Backfill signup activity for existing tenants so Overview recent activity is not empty.
INSERT INTO public.activity_log (
  tenant_id, actor_type, visibility, area, entity_type, entity_id, action, summary, target, reason
)
SELECT
  tenant.id,
  'system',
  'tenant',
  'accounts',
  'tenant',
  tenant.id::text,
  CASE WHEN tenant.signup_source = 'admin_invite' THEN 'account.created_admin_invite' ELSE 'account.created_self_serve' END,
  'Account created',
  tenant.name,
  CASE WHEN tenant.signup_source = 'admin_invite' THEN 'Admin invite' ELSE 'Self-serve signup' END
FROM public.tenants AS tenant
WHERE NOT EXISTS (
  SELECT 1 FROM public.activity_log AS log
  WHERE log.tenant_id = tenant.id
    AND log.action IN ('account.created_self_serve', 'account.created_admin_invite')
);
