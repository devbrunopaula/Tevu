-- In-app tenant billing. public.tenant_billing becomes the billing table.
-- public.tenants keeps its Stripe columns for one release so the currently
-- deployed app can keep reading and writing them until this change is live.
-- Triggers copy billing state both ways. Authenticated sessions never write
-- billing rows.
-- Apply on Tevu Dev only. Never apply to production from this change.

CREATE TABLE IF NOT EXISTS public.processed_events (
  event_id text PRIMARY KEY,
  event_type text,
  processed_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.processed_events IS
  'Stripe webhook event ids already applied. Inserts are service-role only.';

ALTER TABLE public.processed_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.processed_events FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.processed_events FROM PUBLIC;
REVOKE ALL ON TABLE public.processed_events FROM anon;
REVOKE ALL ON TABLE public.processed_events FROM authenticated;

DROP VIEW IF EXISTS public.tenant_billing;

CREATE TABLE public.tenant_billing (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants (id) ON DELETE CASCADE,
  stripe_customer_id text UNIQUE,
  stripe_subscription_id text UNIQUE,
  stripe_price_id text,
  plan text CHECK (plan IS NULL OR plan IN ('solo', 'fleet', 'enterprise')),
  status text CHECK (
    status IS NULL
    OR status IN (
      'trialing',
      'active',
      'past_due',
      'canceled',
      'unpaid',
      'incomplete',
      'incomplete_expired',
      'paused'
    )
  ),
  current_period_end timestamptz,
  trial_end timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  default_payment_method_brand text,
  default_payment_method_last4 text,
  default_payment_method_exp_month integer,
  default_payment_method_exp_year integer,
  billing_email text,
  billing_company text,
  billing_address text,
  billing_address_line1 text,
  billing_address_city text,
  billing_address_state text,
  billing_address_postal text,
  billing_address_country text,
  tax_id text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  id uuid GENERATED ALWAYS AS (tenant_id) STORED,
  plan_tier text GENERATED ALWAYS AS (plan) STORED,
  subscription_status text GENERATED ALWAYS AS (status) STORED,
  trial_ends_at timestamptz GENERATED ALWAYS AS (trial_end) STORED
);

COMMENT ON TABLE public.tenant_billing IS
  'One Stripe customer and subscription per tenant. Readable by the Account Owner and platform admins. Writable only by the service role.';

INSERT INTO public.tenant_billing (
  tenant_id,
  stripe_customer_id,
  stripe_subscription_id,
  stripe_price_id,
  plan,
  status,
  current_period_end,
  trial_end,
  cancel_at_period_end
)
SELECT
  tenants.id,
  tenants.stripe_customer_id,
  tenants.stripe_subscription_id,
  tenants.stripe_price_id,
  tenants.plan_tier,
  tenants.subscription_status,
  tenants.current_period_end,
  tenants.trial_ends_at,
  COALESCE(tenants.cancel_at_period_end, false)
FROM public.tenants AS tenants
ON CONFLICT (tenant_id) DO NOTHING;

INSERT INTO public.tenant_billing (tenant_id, plan)
SELECT tenants.id, tenants.plan_tier
FROM public.tenants AS tenants
ON CONFLICT (tenant_id) DO NOTHING;

ALTER TABLE public.tenant_billing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_billing FORCE ROW LEVEL SECURITY;

CREATE FUNCTION public.tenant_billing_can_read(p_tenant_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  allowed boolean := false;
BEGIN
  IF public.has_tenant_role(p_tenant_id, ARRAY['tenant_owner']::text[]) THEN
    RETURN true;
  END IF;
  IF COALESCE(public.is_platform_super_admin(), false) THEN
    RETURN true;
  END IF;
  IF to_regprocedure('public.platform_has_permission(text)') IS NOT NULL THEN
    EXECUTE 'SELECT COALESCE(public.platform_has_permission($1), false)'
      INTO allowed
      USING 'billing.view';
  END IF;
  RETURN COALESCE(allowed, false);
END;
$$;

REVOKE ALL ON FUNCTION public.tenant_billing_can_read(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tenant_billing_can_read(uuid) TO authenticated;

CREATE POLICY tenant_billing_select_billing_roles
  ON public.tenant_billing
  FOR SELECT
  TO authenticated
  USING (public.tenant_billing_can_read(tenant_id));

REVOKE ALL ON TABLE public.tenant_billing FROM PUBLIC;
REVOKE ALL ON TABLE public.tenant_billing FROM anon;
GRANT SELECT ON TABLE public.tenant_billing TO authenticated;

CREATE FUNCTION public.protect_tenant_billing_writes()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  privileged boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_roles
    WHERE rolname = current_user
      AND (rolsuper OR rolbypassrls)
  )
  INTO privileged;

  IF privileged THEN
    IF TG_OP <> 'DELETE' THEN
      NEW.updated_at := now();
    END IF;
    RETURN COALESCE(NEW, OLD);
  END IF;

  RAISE EXCEPTION 'only the service role can update Stripe billing state'
    USING ERRCODE = '42501';
END;
$$;

CREATE TRIGGER trg_tenant_billing_protect_writes
  BEFORE INSERT OR UPDATE OR DELETE ON public.tenant_billing
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_tenant_billing_writes();

CREATE FUNCTION public.ensure_tenant_billing_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.tenant_billing (tenant_id, plan)
  VALUES (NEW.id, NEW.plan_tier)
  ON CONFLICT (tenant_id) DO UPDATE
    SET plan = COALESCE(EXCLUDED.plan, public.tenant_billing.plan),
        updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_tenants_ensure_billing
  AFTER INSERT OR UPDATE OF plan_tier ON public.tenants
  FOR EACH ROW
  EXECUTE FUNCTION public.ensure_tenant_billing_row();

-- Keep tenants Stripe columns until the in-app billing deploy is live.
-- Copy writes in both directions so the current app and this change stay aligned.
CREATE FUNCTION public.sync_tenant_billing_to_tenants()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  UPDATE public.tenants
  SET
    stripe_customer_id = NEW.stripe_customer_id,
    stripe_subscription_id = NEW.stripe_subscription_id,
    stripe_price_id = NEW.stripe_price_id,
    subscription_status = NEW.status,
    trial_ends_at = NEW.trial_end,
    current_period_end = NEW.current_period_end,
    cancel_at_period_end = NEW.cancel_at_period_end,
    plan_tier = COALESCE(NEW.plan, plan_tier)
  WHERE id = NEW.tenant_id
    AND (
      stripe_customer_id IS DISTINCT FROM NEW.stripe_customer_id
      OR stripe_subscription_id IS DISTINCT FROM NEW.stripe_subscription_id
      OR stripe_price_id IS DISTINCT FROM NEW.stripe_price_id
      OR subscription_status IS DISTINCT FROM NEW.status
      OR trial_ends_at IS DISTINCT FROM NEW.trial_end
      OR current_period_end IS DISTINCT FROM NEW.current_period_end
      OR cancel_at_period_end IS DISTINCT FROM NEW.cancel_at_period_end
      OR (NEW.plan IS NOT NULL AND plan_tier IS DISTINCT FROM NEW.plan)
    );
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_tenant_billing_sync_tenants
  AFTER INSERT OR UPDATE ON public.tenant_billing
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_tenant_billing_to_tenants();

CREATE FUNCTION public.sync_tenants_billing_to_tenant_billing()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.tenant_billing (
    tenant_id,
    stripe_customer_id,
    stripe_subscription_id,
    stripe_price_id,
    plan,
    status,
    trial_end,
    current_period_end,
    cancel_at_period_end
  )
  VALUES (
    NEW.id,
    NEW.stripe_customer_id,
    NEW.stripe_subscription_id,
    NEW.stripe_price_id,
    NEW.plan_tier,
    NEW.subscription_status,
    NEW.trial_ends_at,
    NEW.current_period_end,
    COALESCE(NEW.cancel_at_period_end, false)
  )
  ON CONFLICT (tenant_id) DO UPDATE
  SET
    stripe_customer_id = EXCLUDED.stripe_customer_id,
    stripe_subscription_id = EXCLUDED.stripe_subscription_id,
    stripe_price_id = EXCLUDED.stripe_price_id,
    plan = COALESCE(EXCLUDED.plan, public.tenant_billing.plan),
    status = EXCLUDED.status,
    trial_end = EXCLUDED.trial_end,
    current_period_end = EXCLUDED.current_period_end,
    cancel_at_period_end = EXCLUDED.cancel_at_period_end,
    updated_at = now()
  WHERE
    public.tenant_billing.stripe_customer_id IS DISTINCT FROM EXCLUDED.stripe_customer_id
    OR public.tenant_billing.stripe_subscription_id IS DISTINCT FROM EXCLUDED.stripe_subscription_id
    OR public.tenant_billing.stripe_price_id IS DISTINCT FROM EXCLUDED.stripe_price_id
    OR public.tenant_billing.plan IS DISTINCT FROM COALESCE(EXCLUDED.plan, public.tenant_billing.plan)
    OR public.tenant_billing.status IS DISTINCT FROM EXCLUDED.status
    OR public.tenant_billing.trial_end IS DISTINCT FROM EXCLUDED.trial_end
    OR public.tenant_billing.current_period_end IS DISTINCT FROM EXCLUDED.current_period_end
    OR public.tenant_billing.cancel_at_period_end IS DISTINCT FROM EXCLUDED.cancel_at_period_end;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_tenants_sync_billing
  AFTER INSERT OR UPDATE OF
    stripe_customer_id,
    stripe_subscription_id,
    stripe_price_id,
    subscription_status,
    trial_ends_at,
    current_period_end,
    cancel_at_period_end,
    plan_tier
  ON public.tenants
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_tenants_billing_to_tenant_billing();

REVOKE ALL ON FUNCTION public.sync_tenant_billing_to_tenants() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_tenants_billing_to_tenant_billing() FROM PUBLIC;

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

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tenants' AND column_name = 'signup_source'
  ) THEN
    INSERT INTO public.tenants (name, slug, plan_tier, status, signup_source)
    VALUES (v_name, v_slug, p_plan_tier, 'trialing', 'self_serve')
    RETURNING id INTO v_tenant_id;
  ELSE
    INSERT INTO public.tenants (name, slug, plan_tier, status)
    VALUES (v_name, v_slug, p_plan_tier, 'trialing')
    RETURNING id INTO v_tenant_id;
  END IF;

  INSERT INTO public.tenant_billing (tenant_id, plan, status, trial_end)
  VALUES (v_tenant_id, p_plan_tier, 'trialing', v_trial_end)
  ON CONFLICT (tenant_id) DO UPDATE
    SET plan = EXCLUDED.plan,
        status = EXCLUDED.status,
        trial_end = EXCLUDED.trial_end,
        updated_at = now();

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

  IF to_regprocedure('public.log_activity(uuid,uuid,text,text,text,text,text,text,text,text,text,jsonb,jsonb,text,text,text,text)') IS NOT NULL THEN
    PERFORM public.log_activity(
      v_tenant_id, v_user_id, 'tenant_user', 'tenant_owner', 'tenant', 'accounts',
      'tenant', v_tenant_id::text, 'account.created_self_serve',
      'Account created',
      v_name, NULL, jsonb_build_object('signup_source', 'self_serve'),
      'Self-serve signup', NULL, NULL, NULL
    );
  END IF;

  RETURN v_tenant_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_additional_workspace(
  p_name text,
  p_slug text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_user_id uuid;
  v_plan text;
  v_name text;
  v_slug text;
  v_tenant_id uuid;
  v_trial_end timestamptz;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'sign in required' USING ERRCODE = '42501';
  END IF;

  SELECT tenant.plan_tier
  INTO v_plan
  FROM public.tenant_memberships AS membership
  INNER JOIN public.tenants AS tenant ON tenant.id = membership.tenant_id
  WHERE membership.user_id = v_user_id
    AND membership.status = 'active'
  ORDER BY membership.created_at ASC
  LIMIT 1;

  IF v_plan IS DISTINCT FROM 'enterprise' THEN
    RAISE EXCEPTION 'enterprise plan required' USING ERRCODE = '42501';
  END IF;

  v_name := trim(p_name);
  v_slug := lower(trim(p_slug));
  IF char_length(v_name) < 2 OR char_length(v_name) > 160 THEN
    RAISE EXCEPTION 'invalid company name' USING ERRCODE = '22023';
  END IF;
  IF NOT public.check_workspace_slug_available(v_slug) THEN
    RAISE EXCEPTION 'workspace url unavailable' USING ERRCODE = '23505';
  END IF;

  v_trial_end := pg_catalog.now() + interval '14 days';

  INSERT INTO public.tenants (name, slug, plan_tier, status)
  VALUES (v_name, v_slug, 'enterprise', 'trialing')
  RETURNING id INTO v_tenant_id;

  INSERT INTO public.tenant_billing (tenant_id, plan, status, trial_end)
  VALUES (v_tenant_id, 'enterprise', 'trialing', v_trial_end)
  ON CONFLICT (tenant_id) DO UPDATE
    SET plan = EXCLUDED.plan,
        status = EXCLUDED.status,
        trial_end = EXCLUDED.trial_end,
        updated_at = now();

  INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status, onboarding_launch_completed_at)
  VALUES (v_tenant_id, v_user_id, 'tenant_owner', 'active', pg_catalog.now());

  UPDATE public.user_profiles SET active_tenant_id = v_tenant_id WHERE id = v_user_id;

  INSERT INTO public.tenant_truck_setup (tenant_id) VALUES (v_tenant_id) ON CONFLICT DO NOTHING;

  RETURN v_tenant_id;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_tenant_billing_writes() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ensure_tenant_billing_row() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.tenant_billing_can_read(uuid) FROM PUBLIC;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.tenant_billing TO service_role;
    GRANT SELECT, INSERT ON TABLE public.processed_events TO service_role;
  END IF;
END
$grants$;

-- API scopes lookup, same shape as PR #228. Either merge order is safe.
-- Insert billing:read only. Do not recreate api_keys_scopes_check.
CREATE TABLE IF NOT EXISTS public.api_scopes (
  scope text PRIMARY KEY CHECK (char_length(scope) BETWEEN 3 AND 64),
  description text
);

COMMENT ON TABLE public.api_scopes IS
  'Allowed Tevu Public API key scopes. Feature migrations insert new rows; api_keys validate against this table.';

ALTER TABLE public.api_scopes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_scopes FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS api_scopes_select_authenticated ON public.api_scopes;
CREATE POLICY api_scopes_select_authenticated
  ON public.api_scopes
  FOR SELECT
  TO authenticated
  USING (true);

REVOKE ALL ON TABLE public.api_scopes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.api_scopes TO authenticated;
GRANT ALL ON TABLE public.api_scopes TO service_role;

-- Keep scopes already allowed or already stored, so dropping the legacy check
-- does not reject keys that #228 has not seeded yet.
DO $api_scopes_keep_existing$
DECLARE
  constraint_def text;
  scope_name text;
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

  IF constraint_def IS NOT NULL THEN
    FOR scope_name IN
      SELECT match[1]
      FROM regexp_matches(constraint_def, '([a-z][a-z0-9_]*:[a-z][a-z0-9_]*)', 'g') AS match
    LOOP
      IF char_length(scope_name) BETWEEN 3 AND 64 THEN
        INSERT INTO public.api_scopes (scope)
        VALUES (scope_name)
        ON CONFLICT (scope) DO NOTHING;
      END IF;
    END LOOP;
  END IF;

  FOR scope_name IN
    SELECT DISTINCT stored.scope
    FROM public.api_keys AS keys
    CROSS JOIN LATERAL unnest(keys.scopes) AS stored(scope)
  LOOP
    IF scope_name IS NOT NULL AND char_length(scope_name) BETWEEN 3 AND 64 THEN
      INSERT INTO public.api_scopes (scope)
      VALUES (scope_name)
      ON CONFLICT (scope) DO NOTHING;
    END IF;
  END LOOP;
END
$api_scopes_keep_existing$;

INSERT INTO public.api_scopes (scope, description)
VALUES ('billing:read', 'Read subscription, invoices, and payment methods')
ON CONFLICT (scope) DO NOTHING;

-- Same validator as PR #228, so dropping the legacy check still rejects unknown scopes.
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

REVOKE ALL ON FUNCTION public.validate_api_key_scopes() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_api_key_scopes() TO authenticated, service_role;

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
    AND pg_catalog.pg_get_constraintdef(con.oid) ILIKE '%scopes%'
  LIMIT 1;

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

-- Keep the Tevu Dev admin console reading billing from public.tenant_billing.
DO $admin_billing$
BEGIN
  IF to_regprocedure('public.admin_create_account(text,text,text,text,text,text,integer,text,text,text)') IS NOT NULL THEN
    EXECUTE $fn$
CREATE OR REPLACE FUNCTION public.admin_create_account(p_name text, p_slug text, p_plan_tier text, p_operating_mode text, p_owner_email text, p_owner_name text, p_trial_days integer, p_ip text, p_user_agent text, p_request_id text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $body$
DECLARE
  v_tenant_id uuid;
  v_trial integer;
  v_trial_end timestamptz;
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
  v_trial_end := pg_catalog.now() + make_interval(days => v_trial);

  INSERT INTO public.tenants (
    name, slug, plan_tier, status, operating_mode, signup_source
  )
  VALUES (
    trim(p_name), lower(trim(p_slug)), p_plan_tier, 'trialing', p_operating_mode, 'admin_invite'
  )
  RETURNING id INTO v_tenant_id;

  INSERT INTO public.tenant_billing (tenant_id, plan, status, trial_end)
  VALUES (v_tenant_id, p_plan_tier, 'trialing', v_trial_end)
  ON CONFLICT (tenant_id) DO UPDATE
    SET plan = EXCLUDED.plan,
        status = EXCLUDED.status,
        trial_end = EXCLUDED.trial_end,
        updated_at = now();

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
$body$;
    $fn$;
  END IF;

  IF to_regprocedure('public.admin_get_account(uuid)') IS NOT NULL THEN
    EXECUTE $fn$
CREATE OR REPLACE FUNCTION public.admin_get_account(p_tenant_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $body$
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
    'trial_ends_at', billing.trial_end,
    'last_active_at', tenant.last_active_at,
    'admin_seen_at', tenant.admin_seen_at,
    'created_at', tenant.created_at,
    'deactivated_at', tenant.deactivated_at,
    'deactivation_reason', tenant.deactivation_reason,
    'deactivation_note', tenant.deactivation_note,
    'mrr_cents', public.admin_plan_mrr_cents(tenant.plan_tier, tenant.status),
    'stripe_customer_id', CASE WHEN public.platform_has_permission('billing.view') THEN billing.stripe_customer_id ELSE NULL END,
    'stripe_subscription_id', CASE WHEN public.platform_has_permission('billing.view') THEN billing.stripe_subscription_id ELSE NULL END,
    'subscription_status', CASE WHEN public.platform_has_permission('billing.view') THEN billing.status ELSE NULL END,
    'current_period_end', CASE WHEN public.platform_has_permission('billing.view') THEN billing.current_period_end ELSE NULL END,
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
  LEFT JOIN public.tenant_billing AS billing ON billing.tenant_id = tenant.id
  WHERE tenant.id = p_tenant_id;

  RETURN v_row;
END;
$body$;
    $fn$;
  END IF;

  IF to_regprocedure('public.admin_extend_trial(uuid,integer,text,text,text)') IS NOT NULL THEN
    EXECUTE $fn$
CREATE OR REPLACE FUNCTION public.admin_extend_trial(p_tenant_id uuid, p_days integer, p_ip text, p_user_agent text, p_request_id text)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $body$
DECLARE
  v_end timestamptz;
  v_name text;
  v_before timestamptz;
BEGIN
  PERFORM public.admin_require('accounts.extend_trial');
  IF p_days IS NULL OR p_days < 1 OR p_days > 90 THEN
    RAISE EXCEPTION 'invalid days' USING ERRCODE = '22023';
  END IF;

  SELECT tenant.name, billing.trial_end
  INTO v_name, v_before
  FROM public.tenants AS tenant
  LEFT JOIN public.tenant_billing AS billing ON billing.tenant_id = tenant.id
  WHERE tenant.id = p_tenant_id;
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'account not found' USING ERRCODE = 'P0002';
  END IF;

  v_end := GREATEST(COALESCE(v_before, pg_catalog.now()), pg_catalog.now()) + make_interval(days => p_days);

  INSERT INTO public.tenant_billing (tenant_id, trial_end, status)
  VALUES (p_tenant_id, v_end, 'trialing')
  ON CONFLICT (tenant_id) DO UPDATE
    SET trial_end = EXCLUDED.trial_end,
        status = CASE WHEN public.tenant_billing.status = 'canceled' THEN public.tenant_billing.status ELSE 'trialing' END,
        updated_at = now();

  UPDATE public.tenants
  SET status = CASE WHEN status = 'deactivated' THEN status ELSE 'trialing' END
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
$body$;
    $fn$;
  END IF;

  IF to_regprocedure('public.admin_list_accounts()') IS NOT NULL THEN
    EXECUTE $fn$
CREATE OR REPLACE FUNCTION public.admin_list_accounts()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $body$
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
        billing.trial_end AS trial_ends_at,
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
      LEFT JOIN public.tenant_billing AS billing ON billing.tenant_id = tenant.id
    ) AS listed
  ), '[]'::jsonb);
END;
$body$;
    $fn$;
  END IF;

  IF to_regprocedure('public.admin_overview()') IS NOT NULL THEN
    EXECUTE $fn$
CREATE OR REPLACE FUNCTION public.admin_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $body$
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
  FROM public.tenants AS tenant
  LEFT JOIN public.tenant_billing AS billing ON billing.tenant_id = tenant.id
  WHERE tenant.status = 'trialing'
    AND billing.trial_end IS NOT NULL
    AND billing.trial_end <= pg_catalog.now() + interval '3 days';
  SELECT count(*)::int INTO v_new
  FROM public.tenants
  WHERE created_at >= pg_catalog.now() - interval '7 days';
  SELECT count(*)::int INTO v_churned
  FROM public.tenants
  WHERE status IN ('deactivated', 'canceled', 'suspended')
    AND COALESCE(deactivated_at, updated_at) >= pg_catalog.now() - interval '30 days';
  SELECT count(*)::int INTO v_past_due
  FROM public.tenant_billing
  WHERE status = 'past_due';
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
$body$;
    $fn$;
  END IF;
END
$admin_billing$;
