-- Defer tenant creation until onboarding completes. Drafts hold wizard answers per user.

CREATE TABLE IF NOT EXISTS public.onboarding_drafts (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  current_step text NOT NULL DEFAULT 'workspace',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days')
);

COMMENT ON TABLE public.onboarding_drafts IS
  'Pre-tenant onboarding progress. Deleted when complete_onboarding_from_draft succeeds.';

COMMENT ON COLUMN public.onboarding_drafts.current_step IS
  'Last wizard segment: workspace, setup, or launch.';

ALTER TABLE public.onboarding_drafts ENABLE ROW LEVEL SECURITY;

CREATE POLICY onboarding_drafts_self_all
  ON public.onboarding_drafts
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY onboarding_drafts_platform_read
  ON public.onboarding_drafts
  FOR SELECT
  TO authenticated
  USING (public.is_platform_super_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.onboarding_drafts TO authenticated;

CREATE OR REPLACE FUNCTION public.touch_onboarding_draft_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := pg_catalog.now();
  NEW.expires_at := pg_catalog.now() + interval '30 days';
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_onboarding_drafts_touch
  BEFORE UPDATE ON public.onboarding_drafts
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_onboarding_draft_updated_at();

ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS signup_source text NOT NULL DEFAULT 'self_serve';

COMMENT ON COLUMN public.tenants.signup_source IS
  'How the workspace was created: self_serve, invite, admin, etc.';

ALTER TABLE public.user_profiles
  ALTER COLUMN navigation_position SET DEFAULT 'auto-close';

-- ---------------------------------------------------------------------------
-- Complete onboarding once: create tenant + seed data from draft, delete draft.
-- Idempotent when the user already has an active membership.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.complete_onboarding_from_draft()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_user_id uuid;
  v_tenant_id uuid;
  v_draft public.onboarding_drafts%ROWTYPE;
  v_name text;
  v_slug text;
  v_plan text;
  v_trial_end timestamptz;
  v_raw_meta_phone text;
  v_meta_phone text;
  v_company jsonb;
  v_truck jsonb;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'sign in required' USING ERRCODE = '42501';
  END IF;

  SELECT membership.tenant_id
  INTO v_tenant_id
  FROM public.tenant_memberships AS membership
  WHERE membership.user_id = v_user_id
    AND membership.status = 'active'
  ORDER BY membership.created_at
  LIMIT 1;

  IF v_tenant_id IS NOT NULL THEN
    DELETE FROM public.onboarding_drafts WHERE user_id = v_user_id;
    RETURN v_tenant_id;
  END IF;

  SELECT *
  INTO v_draft
  FROM public.onboarding_drafts AS d
  WHERE d.user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'no onboarding draft' USING ERRCODE = 'P0002';
  END IF;

  v_name := pg_catalog.btrim(COALESCE(v_draft.answers #>> '{workspace,name}', ''));
  v_slug := lower(pg_catalog.btrim(COALESCE(v_draft.answers #>> '{workspace,slug}', '')));
  v_plan := pg_catalog.btrim(COALESCE(v_draft.answers #>> '{workspace,planTier}', ''));

  IF char_length(v_name) < 2 OR char_length(v_name) > 160 THEN
    RAISE EXCEPTION 'invalid company name' USING ERRCODE = '22023';
  END IF;
  IF NOT public.check_workspace_slug_available(v_slug) THEN
    RAISE EXCEPTION 'workspace url unavailable' USING ERRCODE = '23505';
  END IF;
  IF v_plan IS NULL OR v_plan NOT IN ('solo', 'fleet', 'enterprise') THEN
    RAISE EXCEPTION 'invalid plan' USING ERRCODE = '22023';
  END IF;

  v_company := COALESCE(v_draft.answers -> 'company', '{}'::jsonb);
  v_truck := COALESCE(v_draft.answers -> 'truck', '{}'::jsonb);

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
    name,
    slug,
    plan_tier,
    status,
    subscription_status,
    trial_ends_at,
    signup_source
  )
  VALUES (
    v_name,
    v_slug,
    v_plan,
    'trialing',
    'trialing',
    v_trial_end,
    'self_serve'
  )
  RETURNING id INTO v_tenant_id;

  INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status, onboarding_launch_completed_at)
  VALUES (v_tenant_id, v_user_id, 'tenant_owner', 'active', pg_catalog.now());

  UPDATE public.user_profiles
  SET
    active_tenant_id = v_tenant_id,
    company_name = COALESCE(NULLIF(pg_catalog.btrim(company_name), ''), v_name),
    phone = COALESCE(NULLIF(pg_catalog.btrim(phone), ''), v_meta_phone),
    navigation_position = COALESCE(NULLIF(pg_catalog.btrim(navigation_position), ''), 'auto-close')
  WHERE id = v_user_id;

  INSERT INTO public.tenant_truck_setup (
    tenant_id,
    company_address,
    city,
    base_state,
    zip_code,
    mc_number,
    usdot_number,
    truck_unit_number,
    trailer_mode,
    trailer_number,
    equipment_type,
    revenue_share_percent,
    setup_completed_at
  )
  VALUES (
    v_tenant_id,
    NULLIF(pg_catalog.btrim(COALESCE(v_company ->> 'companyAddress', '')), ''),
    NULLIF(pg_catalog.btrim(COALESCE(v_company ->> 'city', '')), ''),
    NULLIF(pg_catalog.btrim(COALESCE(v_company ->> 'baseState', '')), ''),
    NULLIF(pg_catalog.btrim(COALESCE(v_company ->> 'zipCode', '')), ''),
    NULLIF(pg_catalog.btrim(COALESCE(v_company ->> 'mcNumber', '')), ''),
    NULLIF(pg_catalog.btrim(COALESCE(v_company ->> 'usdotNumber', '')), ''),
    NULLIF(pg_catalog.btrim(COALESCE(v_truck ->> 'truckUnitNumber', '')), ''),
    COALESCE(NULLIF(v_truck ->> 'trailerMode', ''), 'company_pool'),
    NULLIF(pg_catalog.btrim(COALESCE(v_truck ->> 'trailerNumber', '')), ''),
    NULLIF(pg_catalog.btrim(COALESCE(v_truck ->> 'equipmentType', '')), ''),
    NULLIF(v_truck ->> 'revenueSharePercent', '')::numeric,
    NULL
  )
  ON CONFLICT (tenant_id) DO UPDATE SET
    company_address = EXCLUDED.company_address,
    city = EXCLUDED.city,
    base_state = EXCLUDED.base_state,
    zip_code = EXCLUDED.zip_code,
    mc_number = EXCLUDED.mc_number,
    usdot_number = EXCLUDED.usdot_number,
    truck_unit_number = EXCLUDED.truck_unit_number,
    trailer_mode = EXCLUDED.trailer_mode,
    trailer_number = EXCLUDED.trailer_number,
    equipment_type = EXCLUDED.equipment_type,
    revenue_share_percent = EXCLUDED.revenue_share_percent;

  DELETE FROM public.onboarding_drafts WHERE user_id = v_user_id;

  RETURN v_tenant_id;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_onboarding_from_draft() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_onboarding_from_draft() TO authenticated;

COMMENT ON FUNCTION public.complete_onboarding_from_draft() IS
  'Creates the first workspace from onboarding_drafts answers once. Idempotent if a membership already exists.';

-- ---------------------------------------------------------------------------
-- Admin: abandoned signups (draft holders without tenants)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE VIEW public.admin_incomplete_signups
WITH (security_invoker = true) AS
SELECT
  profile.email,
  draft.created_at AS started_at,
  draft.current_step,
  draft.updated_at AS last_activity,
  draft.user_id
FROM public.onboarding_drafts AS draft
JOIN public.user_profiles AS profile ON profile.id = draft.user_id;

COMMENT ON VIEW public.admin_incomplete_signups IS
  'Platform staff: users who started self-serve onboarding but have not created a tenant yet.';

GRANT SELECT ON public.admin_incomplete_signups TO authenticated;

-- ---------------------------------------------------------------------------
-- Manual cleanup (not scheduled): expired drafts + stale unconfirmed auth users.
-- Run in SQL editor or ops scripts only.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cleanup_stale_onboarding_and_auth()
RETURNS TABLE(drafts_deleted bigint, auth_users_deleted bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_drafts bigint;
  v_users bigint;
BEGIN
  DELETE FROM public.onboarding_drafts AS d
  WHERE d.expires_at < pg_catalog.now();
  GET DIAGNOSTICS v_drafts = ROW_COUNT;

  DELETE FROM auth.users AS u
  WHERE u.email_confirmed_at IS NULL
    AND u.created_at < (pg_catalog.now() - interval '30 days')
    AND NOT EXISTS (
      SELECT 1 FROM public.tenant_memberships AS m WHERE m.user_id = u.id AND m.status = 'active'
    );
  GET DIAGNOSTICS v_users = ROW_COUNT;

  RETURN QUERY SELECT v_drafts, v_users;
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_stale_onboarding_and_auth() FROM PUBLIC;
COMMENT ON FUNCTION public.cleanup_stale_onboarding_and_auth() IS
  'Deletes expired onboarding_drafts and unconfirmed auth users older than 30 days with no tenant. Not scheduled — run manually.';