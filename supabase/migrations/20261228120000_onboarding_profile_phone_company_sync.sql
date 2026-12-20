-- Sync signup phone into user_profiles and backfill company/phone during onboarding.
-- Expose tenants.plan_tier on tenant_billing for no-card trial subscription UI.

-- ---------------------------------------------------------------------------
-- Phone from auth metadata (10-digit US -> (XXX) XXX-XXXX)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_raw_phone text;
  v_phone text;
BEGIN
  v_raw_phone := NULLIF(pg_catalog.btrim(COALESCE(NEW.raw_user_meta_data ->> 'phone', '')), '');
  v_phone := NULL;
  IF v_raw_phone IS NOT NULL THEN
    IF v_raw_phone ~ '^[0-9]{10}$' THEN
      v_phone :=
        '(' || pg_catalog.substring(v_raw_phone FROM 1 FOR 3) || ') '
        || pg_catalog.substring(v_raw_phone FROM 4 FOR 3) || '-'
        || pg_catalog.substring(v_raw_phone FROM 7 FOR 4);
    ELSE
      v_phone := v_raw_phone;
    END IF;
  END IF;

  INSERT INTO public.user_profiles (id, email, full_name, phone, is_platform_super_admin)
  VALUES (
    NEW.id,
    NEW.email,
    NULLIF(pg_catalog.btrim(COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')), ''),
    v_phone,
    false
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.handle_new_user() IS
  'AFTER INSERT on auth.users. Creates a profile with is_platform_super_admin = false, copies formatted phone from user metadata when present, and ignores any admin flag in user metadata.';

-- ---------------------------------------------------------------------------
-- Onboarding workspace: sync company_name and phone on profile
-- ---------------------------------------------------------------------------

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
        '(' || pg_catalog.substring(v_raw_meta_phone FROM 1 FOR 3) || ') '
        || pg_catalog.substring(v_raw_meta_phone FROM 4 FOR 3) || '-'
        || pg_catalog.substring(v_raw_meta_phone FROM 7 FOR 4);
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
    trial_ends_at
  )
  VALUES (
    v_name,
    v_slug,
    p_plan_tier,
    'trialing',
    'trialing',
    v_trial_end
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

  RETURN v_tenant_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- Billing read model includes plan_tier (no-card trials before Stripe price id)
-- ---------------------------------------------------------------------------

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
   OR COALESCE(public.is_platform_super_admin(), false);

COMMENT ON VIEW public.tenant_billing IS
  'Billing columns for tenant owners and platform super admins. Drivers, dispatchers, and other tenants see no rows. Stripe writes still go through the service role, not this view.';

REVOKE ALL ON TABLE public.tenant_billing FROM PUBLIC;
REVOKE ALL ON TABLE public.tenant_billing FROM anon;
GRANT SELECT ON TABLE public.tenant_billing TO authenticated;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT ON TABLE public.tenant_billing TO service_role;
  END IF;
END
$grants$;