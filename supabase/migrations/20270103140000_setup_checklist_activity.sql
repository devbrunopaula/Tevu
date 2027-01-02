-- Post-tenant setup checklist, activity log, and daily in-app setup reminders.

CREATE TABLE IF NOT EXISTS public.activity_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  action text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS activity_log_tenant_created_idx ON public.activity_log (tenant_id, created_at DESC);

COMMENT ON TABLE public.activity_log IS 'Auditable tenant actions (setup checklist, settings, etc.).';

ALTER TABLE public.activity_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY activity_log_tenant_member_select
  ON public.activity_log
  FOR SELECT
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]));

GRANT SELECT ON public.activity_log TO authenticated;

CREATE TABLE IF NOT EXISTS public.setup_checklist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  item text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT setup_checklist_item_check CHECK (
    item IN ('company_address', 'mc_dot', 'truck_equipment', 'notifications')
  ),
  CONSTRAINT setup_checklist_status_check CHECK (
    status IN ('pending', 'done', 'dismissed')
  ),
  CONSTRAINT setup_checklist_tenant_item_unique UNIQUE (tenant_id, item)
);

CREATE INDEX IF NOT EXISTS setup_checklist_tenant_status_idx ON public.setup_checklist (tenant_id, status);

COMMENT ON TABLE public.setup_checklist IS 'Optional post-signup setup items per tenant.';

ALTER TABLE public.setup_checklist ENABLE ROW LEVEL SECURITY;

CREATE POLICY setup_checklist_tenant_member_select
  ON public.setup_checklist
  FOR SELECT
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]));

CREATE POLICY setup_checklist_owner_update
  ON public.setup_checklist
  FOR UPDATE
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']::text[]))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']::text[]));

GRANT SELECT, UPDATE ON public.setup_checklist TO authenticated;

CREATE TABLE IF NOT EXISTS public.setup_checklist_banner_dismissals (
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  dismissed_on date NOT NULL,
  PRIMARY KEY (user_id, dismissed_on)
);

ALTER TABLE public.setup_checklist_banner_dismissals ENABLE ROW LEVEL SECURITY;

CREATE POLICY setup_banner_dismiss_self
  ON public.setup_checklist_banner_dismissals
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

GRANT SELECT, INSERT, DELETE ON public.setup_checklist_banner_dismissals TO authenticated;

CREATE OR REPLACE FUNCTION public.seed_setup_checklist_from_draft(p_tenant_id uuid, p_answers jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_company jsonb := COALESCE(p_answers -> 'company', '{}'::jsonb);
  v_truck jsonb := COALESCE(p_answers -> 'truck', '{}'::jsonb);
  v_notifications text := COALESCE(p_answers #>> '{notifications,status}', '');
BEGIN
  INSERT INTO public.setup_checklist (tenant_id, item, status, completed_at)
  VALUES
    (
      p_tenant_id,
      'company_address',
      CASE
        WHEN pg_catalog.btrim(COALESCE(v_company ->> 'companyAddress', '')) <> ''
          AND pg_catalog.btrim(COALESCE(v_company ->> 'city', '')) <> ''
          AND pg_catalog.btrim(COALESCE(v_company ->> 'baseState', '')) <> ''
          AND pg_catalog.btrim(COALESCE(v_company ->> 'zipCode', '')) <> ''
        THEN 'done' ELSE 'pending'
      END,
      CASE
        WHEN pg_catalog.btrim(COALESCE(v_company ->> 'companyAddress', '')) <> '' THEN pg_catalog.now()
        ELSE NULL
      END
    ),
    (
      p_tenant_id,
      'mc_dot',
      CASE
        WHEN pg_catalog.btrim(COALESCE(v_company ->> 'mcNumber', '')) <> ''
          OR pg_catalog.btrim(COALESCE(v_company ->> 'usdotNumber', '')) <> ''
        THEN 'done' ELSE 'pending'
      END,
      CASE
        WHEN pg_catalog.btrim(COALESCE(v_company ->> 'mcNumber', '')) <> ''
          OR pg_catalog.btrim(COALESCE(v_company ->> 'usdotNumber', '')) <> ''
        THEN pg_catalog.now() ELSE NULL
      END
    ),
    (
      p_tenant_id,
      'truck_equipment',
      CASE
        WHEN pg_catalog.btrim(COALESCE(v_truck ->> 'truckUnitNumber', '')) <> ''
          AND pg_catalog.btrim(COALESCE(v_truck ->> 'equipmentType', '')) <> ''
        THEN 'done' ELSE 'pending'
      END,
      CASE
        WHEN pg_catalog.btrim(COALESCE(v_truck ->> 'truckUnitNumber', '')) <> '' THEN pg_catalog.now()
        ELSE NULL
      END
    ),
    (
      p_tenant_id,
      'notifications',
      CASE WHEN v_notifications = 'granted' THEN 'done' ELSE 'pending' END,
      CASE WHEN v_notifications = 'granted' THEN pg_catalog.now() ELSE NULL END
    )
  ON CONFLICT (tenant_id, item) DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.seed_setup_checklist_from_draft(uuid, jsonb) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.complete_setup_checklist_item(
  p_tenant_id uuid,
  p_item text,
  p_status text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_user_id uuid;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'sign in required' USING ERRCODE = '42501';
  END IF;
  IF NOT public.has_tenant_role(p_tenant_id, ARRAY['tenant_owner']::text[]) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_item NOT IN ('company_address', 'mc_dot', 'truck_equipment', 'notifications') THEN
    RAISE EXCEPTION 'invalid checklist item' USING ERRCODE = '22023';
  END IF;
  IF p_status NOT IN ('pending', 'done', 'dismissed') THEN
    RAISE EXCEPTION 'invalid status' USING ERRCODE = '22023';
  END IF;

  UPDATE public.setup_checklist
  SET
    status = p_status,
    completed_at = CASE WHEN p_status = 'done' THEN pg_catalog.now() ELSE completed_at END,
    updated_at = pg_catalog.now()
  WHERE tenant_id = p_tenant_id AND item = p_item;

  IF p_status = 'done' THEN
    INSERT INTO public.activity_log (tenant_id, user_id, action, metadata)
    VALUES (
      p_tenant_id,
      v_user_id,
      'setup_checklist.completed',
      jsonb_build_object('item', p_item)
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_setup_checklist_item(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_setup_checklist_item(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.send_daily_setup_reminder_notifications(p_day date DEFAULT (pg_catalog.timezone('utc', pg_catalog.now()))::date)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_row record;
  v_count integer := 0;
  v_labels text;
  v_dedupe text;
BEGIN
  FOR v_row IN
    SELECT
      membership.user_id,
      checklist.tenant_id,
      array_agg(checklist.item ORDER BY checklist.item) AS pending_items
    FROM public.setup_checklist AS checklist
    JOIN public.tenant_memberships AS membership
      ON membership.tenant_id = checklist.tenant_id
     AND membership.user_id IS NOT NULL
     AND membership.status = 'active'
     AND membership.role = 'tenant_owner'
    WHERE checklist.status = 'pending'
    GROUP BY membership.user_id, checklist.tenant_id
  LOOP
    SELECT string_agg(
      CASE item
        WHEN 'company_address' THEN 'company address'
        WHEN 'mc_dot' THEN 'MC/DOT'
        WHEN 'truck_equipment' THEN 'trucks & equipment'
        WHEN 'notifications' THEN 'notifications'
        ELSE item
      END,
      ', '
    )
    INTO v_labels
    FROM unnest(v_row.pending_items) AS item;

    v_dedupe := 'setup-reminder:' || v_row.tenant_id::text || ':' || v_row.user_id::text || ':' || p_day::text;

    INSERT INTO public.notifications (
      tenant_id,
      user_id,
      type,
      title,
      body,
      href,
      dedupe_key
    )
    VALUES (
      v_row.tenant_id,
      v_row.user_id,
      'system',
      'Finish your setup',
      'Finish your setup: ' || v_labels || '.',
      '/?setup=checklist',
      v_dedupe
    )
    ON CONFLICT (tenant_id, dedupe_key) DO NOTHING;

    IF FOUND THEN
      v_count := v_count + 1;
    END IF;
  END LOOP;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.send_daily_setup_reminder_notifications(date) FROM PUBLIC;

COMMENT ON FUNCTION public.send_daily_setup_reminder_notifications(date) IS
  'Idempotent daily in-app bell reminders for pending setup_checklist items. Invoke from /api/cron/setup-reminders (documented dev schedule; production when enabled).';