-- Required workspace only at launch; optional setup becomes setup_checklist rows.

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

  PERFORM public.seed_setup_checklist_from_draft(v_tenant_id, v_draft.answers);

  DELETE FROM public.onboarding_drafts WHERE user_id = v_user_id;

  RETURN v_tenant_id;
END;
$$;