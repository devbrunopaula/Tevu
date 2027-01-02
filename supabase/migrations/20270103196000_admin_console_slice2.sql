-- Admin Console slice 2: plans, billing actions, health, settings, notifications.
-- Slice 2 adds no new API scopes. Keep api_scopes in place and never recreate api_keys_scopes_check.

-- Add audit:read through public.api_scopes.
-- Same table shape as PR #228. Inserts are additive. The legacy
-- api_keys_scopes_check is dropped when present and is never recreated.
-- Apply on Dev only.

CREATE TABLE IF NOT EXISTS public.api_scopes (
  scope text PRIMARY KEY CHECK (char_length(scope) BETWEEN 3 AND 64),
  description text
);

COMMENT ON TABLE public.api_scopes IS
  'Allowed Tevu Public API key scopes. Feature migrations insert new rows; api_keys validate against this table.';

INSERT INTO public.api_scopes (scope, description)
VALUES
  ('loads:read', 'Read loads'),
  ('loads:write', 'Create and update loads'),
  ('documents:read', 'Read load documents'),
  ('documents:write', 'Upload load documents'),
  ('costs:read', 'Read Cost Per Mile'),
  ('costs:write', 'Update Cost Per Mile'),
  ('settlements:read', 'Read settlements'),
  ('settlements:write', 'Create and update settlements'),
  ('equipment:read', 'Read equipment and maintenance'),
  ('equipment:write', 'Create and update equipment and maintenance'),
  ('ifta:read', 'Read IFTA reports and smart fuel optimization'),
  ('eld:write', 'Import ELD logs'),
  ('telematics:write', 'Post GPS breadcrumbs'),
  ('freight_intel:read', 'Read Freight Intel snapshots'),
  ('freight_intel:write', 'Calculate Freight Intel verdicts'),
  ('integrations:read', 'Read marketplace integration status'),
  ('reports:read', 'Read company reports and exports'),
  ('audit:read', 'Read company audit log activity')
ON CONFLICT (scope) DO NOTHING;

-- Keep scopes already allowed by the live check or already stored on keys,
-- including scopes added by other open pull requests.
DO $$
DECLARE
  constraint_def text;
BEGIN
  IF to_regclass('public.api_keys') IS NULL THEN
    RETURN;
  END IF;

  SELECT pg_catalog.pg_get_constraintdef(con.oid)
    INTO constraint_def
  FROM pg_catalog.pg_constraint AS con
  JOIN pg_catalog.pg_class AS rel ON rel.oid = con.conrelid
  JOIN pg_catalog.pg_namespace AS nsp ON nsp.oid = rel.relnamespace
  WHERE nsp.nspname = 'public'
    AND rel.relname = 'api_keys'
    AND con.contype = 'c'
    AND pg_catalog.pg_get_constraintdef(con.oid) ILIKE '%scopes%'
  LIMIT 1;

  INSERT INTO public.api_scopes (scope)
  SELECT DISTINCT matched.scope[1]
  FROM regexp_matches(COALESCE(constraint_def, ''), '''([a-z][a-z0-9_]*:[a-z][a-z0-9_]*)''', 'g') AS matched(scope)
  ON CONFLICT (scope) DO NOTHING;

  INSERT INTO public.api_scopes (scope)
  SELECT DISTINCT scope
  FROM public.api_keys, unnest(scopes) AS scope
  ON CONFLICT (scope) DO NOTHING;
END
$$;

CREATE OR REPLACE FUNCTION public.validate_api_key_scopes()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  allowed text[];
  unknown text[];
BEGIN
  IF NEW.scopes IS NULL OR cardinality(NEW.scopes) < 1 THEN
    RAISE EXCEPTION 'api key must include at least one scope'
      USING ERRCODE = '23514';
  END IF;

  SELECT coalesce(array_agg(s.scope), ARRAY[]::text[])
  INTO allowed
  FROM public.api_scopes AS s;

  SELECT coalesce(array_agg(distinct u), ARRAY[]::text[])
  INTO unknown
  FROM unnest(NEW.scopes) AS u
  WHERE NOT (u = ANY (allowed));

  IF cardinality(unknown) > 0 THEN
    RAISE EXCEPTION 'unknown api key scope(s): %', array_to_string(unknown, ', ')
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.validate_api_key_scopes() IS
  'Ensures api_keys.scopes is non-empty and each entry exists in public.api_scopes.';

DO $api_keys_scopes_trigger$
DECLARE
  constraint_name text;
BEGIN
  IF to_regclass('public.api_keys') IS NULL THEN
    RETURN;
  END IF;

  SELECT con.conname
  INTO constraint_name
  FROM pg_catalog.pg_constraint AS con
  JOIN pg_catalog.pg_class AS rel ON rel.oid = con.conrelid
  JOIN pg_catalog.pg_namespace AS nsp ON nsp.oid = rel.relnamespace
  WHERE nsp.nspname = 'public'
    AND rel.relname = 'api_keys'
    AND con.contype = 'c'
    AND pg_catalog.pg_get_constraintdef(con.oid) ILIKE '%scopes%';

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.api_keys DROP CONSTRAINT %I', constraint_name);
  END IF;

  DROP TRIGGER IF EXISTS trg_api_keys_validate_scopes ON public.api_keys;

  CREATE TRIGGER trg_api_keys_validate_scopes
    BEFORE INSERT OR UPDATE OF scopes ON public.api_keys
    FOR EACH ROW
    EXECUTE FUNCTION public.validate_api_key_scopes();
END
$api_keys_scopes_trigger$;

-- Apply on Dev only.
--
-- tenant_billing reconciliation:
-- PR #226 (in-app billing) also replaces the slice 1 tenant_billing view with a table.
-- Dev already has that table. This migration drops the view only when it is still a view,
-- creates the table only when it is missing, and adds any columns this slice reads.
-- It does not drop an existing tenant_billing table.

CREATE TABLE IF NOT EXISTS public.platform_plans (
  plan text PRIMARY KEY CHECK (plan IN ('solo', 'fleet', 'enterprise')),
  monthly_cents integer NOT NULL CHECK (monthly_cents >= 0),
  yearly_cents integer CHECK (yearly_cents IS NULL OR yearly_cents >= 0),
  trial_days integer NOT NULL DEFAULT 14 CHECK (trial_days >= 0),
  truck_limit integer,
  user_limit integer,
  storage_gb integer,
  public_api boolean NOT NULL DEFAULT false,
  integrations text NOT NULL DEFAULT '',
  stripe_price_id text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_plans ADD COLUMN IF NOT EXISTS storage_gb integer;
ALTER TABLE public.platform_plans ADD COLUMN IF NOT EXISTS public_api boolean NOT NULL DEFAULT false;
ALTER TABLE public.platform_plans ADD COLUMN IF NOT EXISTS integrations text NOT NULL DEFAULT '';
ALTER TABLE public.platform_plans ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';

INSERT INTO public.platform_plans (plan, monthly_cents, yearly_cents, trial_days, truck_limit, user_limit, storage_gb, public_api, integrations)
VALUES
  ('solo', 999, NULL, 14, 1, 2, 5, false, 'QuickBooks'),
  ('fleet', 3999, NULL, 14, 15, 10, 50, true, 'QuickBooks, Motive'),
  ('enterprise', 9900, NULL, 14, NULL, NULL, 250, true, 'All integrations')
ON CONFLICT (plan) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.platform_coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  discount_label text NOT NULL,
  duration_label text NOT NULL,
  stripe_coupon_id text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS signup_approval_required boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS trial_end_behavior text NOT NULL DEFAULT 'read_only',
  ADD COLUMN IF NOT EXISTS default_trial_days integer NOT NULL DEFAULT 14,
  ADD COLUMN IF NOT EXISTS view_as_minutes integer NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS allow_extend_trial boolean NOT NULL DEFAULT true;

ALTER TABLE public.tenants DROP CONSTRAINT IF EXISTS tenants_status_check;
ALTER TABLE public.tenants
  ADD CONSTRAINT tenants_status_check
  CHECK (status IN ('active', 'trialing', 'past_due', 'suspended', 'canceled', 'deactivated', 'pending'));

CREATE TABLE IF NOT EXISTS public.admin_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('signup', 'failed_payment', 'error_spike', 'trial_ending', 'pending_approval')),
  title text NOT NULL,
  body text NOT NULL,
  tenant_id uuid REFERENCES public.tenants (id),
  dedupe_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS rel
    JOIN pg_catalog.pg_namespace AS nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'tenant_billing'
      AND rel.relkind = 'v'
  ) THEN
    DROP VIEW public.tenant_billing;
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.tenant_billing (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants (id) ON DELETE CASCADE,
  stripe_customer_id text,
  stripe_subscription_id text,
  stripe_price_id text,
  plan text CHECK (plan IS NULL OR plan IN ('solo', 'fleet', 'enterprise')),
  status text,
  current_period_end timestamptz,
  trial_end timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  default_payment_method_brand text,
  default_payment_method_last4 text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tenant_billing ADD COLUMN IF NOT EXISTS stripe_price_id text;
ALTER TABLE public.tenant_billing ADD COLUMN IF NOT EXISTS default_payment_method_brand text;
ALTER TABLE public.tenant_billing ADD COLUMN IF NOT EXISTS default_payment_method_last4 text;
ALTER TABLE public.tenant_billing ADD COLUMN IF NOT EXISTS id uuid GENERATED ALWAYS AS (tenant_id) STORED;
ALTER TABLE public.tenant_billing ADD COLUMN IF NOT EXISTS plan_tier text GENERATED ALWAYS AS (plan) STORED;
ALTER TABLE public.tenant_billing ADD COLUMN IF NOT EXISTS subscription_status text GENERATED ALWAYS AS (status) STORED;
ALTER TABLE public.tenant_billing ADD COLUMN IF NOT EXISTS trial_ends_at timestamptz GENERATED ALWAYS AS (trial_end) STORED;

INSERT INTO public.tenant_billing (
  tenant_id, stripe_customer_id, stripe_subscription_id, stripe_price_id, plan, status,
  current_period_end, trial_end, cancel_at_period_end
)
SELECT
  id, stripe_customer_id, stripe_subscription_id, stripe_price_id, plan_tier, subscription_status,
  current_period_end, trial_ends_at, COALESCE(cancel_at_period_end, false)
FROM public.tenants
ON CONFLICT (tenant_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.sync_tenant_billing_from_tenant()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.tenant_billing (
    tenant_id, stripe_customer_id, stripe_subscription_id, stripe_price_id, plan, status,
    current_period_end, trial_end, cancel_at_period_end, updated_at
  ) VALUES (
    NEW.id, NEW.stripe_customer_id, NEW.stripe_subscription_id, NEW.stripe_price_id, NEW.plan_tier, NEW.subscription_status,
    NEW.current_period_end, NEW.trial_ends_at, COALESCE(NEW.cancel_at_period_end, false), now()
  )
  ON CONFLICT (tenant_id) DO UPDATE SET
    stripe_customer_id = EXCLUDED.stripe_customer_id,
    stripe_subscription_id = EXCLUDED.stripe_subscription_id,
    stripe_price_id = EXCLUDED.stripe_price_id,
    plan = EXCLUDED.plan,
    status = EXCLUDED.status,
    current_period_end = EXCLUDED.current_period_end,
    trial_end = EXCLUDED.trial_end,
    cancel_at_period_end = EXCLUDED.cancel_at_period_end,
    updated_at = now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_tenant_billing_from_tenant() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tenants_sync_tenant_billing ON public.tenants;
CREATE TRIGGER tenants_sync_tenant_billing
AFTER INSERT OR UPDATE OF stripe_customer_id, stripe_subscription_id, stripe_price_id, plan_tier, subscription_status, current_period_end, trial_ends_at, cancel_at_period_end
ON public.tenants
FOR EACH ROW
EXECUTE FUNCTION public.sync_tenant_billing_from_tenant();

ALTER TABLE public.platform_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_plans FORCE ROW LEVEL SECURITY;
ALTER TABLE public.platform_coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_coupons FORCE ROW LEVEL SECURITY;
ALTER TABLE public.admin_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_notifications FORCE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_billing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_billing FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS platform_plans_select ON public.platform_plans;
CREATE POLICY platform_plans_select ON public.platform_plans
  FOR SELECT TO authenticated
  USING (public.platform_has_permission('accounts.view'));

DROP POLICY IF EXISTS platform_coupons_select ON public.platform_coupons;
CREATE POLICY platform_coupons_select ON public.platform_coupons
  FOR SELECT TO authenticated
  USING (public.platform_has_permission('billing.view'));

DROP POLICY IF EXISTS admin_notifications_select ON public.admin_notifications;
CREATE POLICY admin_notifications_select ON public.admin_notifications
  FOR SELECT TO authenticated
  USING (public.platform_has_permission('accounts.view'));

DROP POLICY IF EXISTS tenant_billing_select ON public.tenant_billing;
CREATE POLICY tenant_billing_select ON public.tenant_billing
  FOR SELECT TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner']::text[])
    OR public.platform_has_permission('billing.view')
  );

REVOKE ALL ON TABLE public.platform_plans FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.platform_coupons FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.admin_notifications FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.tenant_billing FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.platform_plans TO authenticated;
GRANT SELECT ON TABLE public.platform_coupons TO authenticated;
GRANT SELECT ON TABLE public.admin_notifications TO authenticated;
GRANT SELECT ON TABLE public.tenant_billing TO authenticated;
GRANT ALL ON TABLE public.platform_plans TO service_role;
GRANT ALL ON TABLE public.platform_coupons TO service_role;
GRANT ALL ON TABLE public.admin_notifications TO service_role;
GRANT ALL ON TABLE public.tenant_billing TO service_role;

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

  IF perm IN ('accounts.view', 'audit.view', 'activity.view', 'errors.view', 'staff.view', 'billing.view') THEN
    RETURN true;
  END IF;

  IF v_role = 'manager' AND perm IN (
    'accounts.create', 'accounts.deactivate', 'accounts.reactivate', 'accounts.change_plan',
    'accounts.extend_trial', 'accounts.edit', 'accounts.notes', 'accounts.view_as',
    'accounts.resend_invite', 'billing.edit', 'errors.stack', 'errors.resolve'
  ) THEN
    RETURN true;
  END IF;

  IF v_role = 'support' AND perm IN ('accounts.notes', 'accounts.view_as', 'accounts.resend_invite') THEN
    RETURN true;
  END IF;

  IF v_role = 'billing' AND perm IN ('billing.edit', 'billing.refund', 'accounts.change_plan', 'accounts.extend_trial') THEN
    RETURN true;
  END IF;

  RETURN false;
END;
$$;
