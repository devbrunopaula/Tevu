-- Dispatch fields on public.loads.
--
-- Idempotent. Existing tenant RLS stays forced: new columns are covered by
-- the row policies already on public.loads. This migration does not add a
-- policy that can see another tenant.
--
-- agent_code is the 3-letter Landstar agency code (KCH), not the agency name.
-- broker_or_agent still holds the name. dispatch_status is the office handoff
-- (not_sent | confirmed) and defaults to not_sent. pickup_at and delivery_at
-- are appointment wall times without a time zone so 08:00 stays 08:00.
-- Money and rpm stay trigger-owned. The app shows rpm at 2 decimal places.

ALTER TABLE public.loads ADD COLUMN IF NOT EXISTS agent_code text;
ALTER TABLE public.loads ADD COLUMN IF NOT EXISTS driver_name text;
ALTER TABLE public.loads ADD COLUMN IF NOT EXISTS dispatch_status text;
ALTER TABLE public.loads ADD COLUMN IF NOT EXISTS pickup_at timestamp;
ALTER TABLE public.loads ADD COLUMN IF NOT EXISTS delivery_at timestamp;

UPDATE public.loads
SET dispatch_status = 'not_sent'
WHERE dispatch_status IS NULL;

ALTER TABLE public.loads ALTER COLUMN dispatch_status SET DEFAULT 'not_sent';

DO $dispatch_not_null$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'loads'
      AND column_name = 'dispatch_status'
      AND is_nullable = 'YES'
  ) THEN
    ALTER TABLE public.loads ALTER COLUMN dispatch_status SET NOT NULL;
  END IF;
END
$dispatch_not_null$;

DO $dispatch_checks$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint WHERE conname = 'loads_agent_code_check'
  ) THEN
    ALTER TABLE public.loads
      ADD CONSTRAINT loads_agent_code_check
      CHECK (agent_code IS NULL OR agent_code ~ '^[A-Z]{3}$');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint WHERE conname = 'loads_driver_name_check'
  ) THEN
    ALTER TABLE public.loads
      ADD CONSTRAINT loads_driver_name_check
      CHECK (driver_name IS NULL OR char_length(driver_name) BETWEEN 1 AND 120);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint WHERE conname = 'loads_dispatch_status_check'
  ) THEN
    ALTER TABLE public.loads
      ADD CONSTRAINT loads_dispatch_status_check
      CHECK (dispatch_status IN ('not_sent', 'confirmed'));
  END IF;
END
$dispatch_checks$;

COMMENT ON COLUMN public.loads.agent_code IS
  'Three-letter Landstar agency code, for example KCH. Null when the rate confirmation did not include one.';

COMMENT ON COLUMN public.loads.driver_name IS
  'Assigned driver display name. Null means unassigned.';

COMMENT ON COLUMN public.loads.dispatch_status IS
  'Office-to-driver handoff. not_sent until a dispatcher confirms the load was sent.';

COMMENT ON COLUMN public.loads.pickup_at IS
  'Pickup appointment as a wall-clock timestamp without time zone. Null when the PDF had a date only.';

COMMENT ON COLUMN public.loads.delivery_at IS
  'Delivery appointment as a wall-clock timestamp without time zone. Null when the PDF had a date only.';

CREATE INDEX IF NOT EXISTS loads_tenant_delivery_date_idx ON public.loads (tenant_id, delivery_date DESC);

ALTER TABLE public.loads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loads FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- Import RPC
-- Same signature and SECURITY INVOKER behavior. Extra JSON keys fill the
-- dispatch columns. A missing or invalid agency code is stored as null.
-- Status stays booked and dispatch_status stays the column default.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.save_imported_load(
  p_tenant_id uuid,
  p_load jsonb,
  p_document jsonb DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  new_id uuid;
  actor uuid;
  payload jsonb;
  storage_path text;
  v_agent_code text;
  v_driver_name text;
  v_pickup timestamp;
  v_delivery timestamp;
BEGIN
  actor := auth.uid();
  IF actor IS NULL OR p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'sign in and an active tenant are required'
      USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.has_tenant_role(p_tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver'])
    OR COALESCE(public.is_platform_super_admin(), false)
  ) THEN
    RAISE EXCEPTION 'tenant access denied'
      USING ERRCODE = '42501';
  END IF;

  IF p_load IS NULL OR pg_catalog.jsonb_typeof(p_load) <> 'object' THEN
    RAISE EXCEPTION 'load payload must be a json object'
      USING ERRCODE = '22023';
  END IF;

  payload := COALESCE(p_load -> 'parsed_payload', '{}'::jsonb);
  IF pg_catalog.jsonb_typeof(payload) <> 'object' THEN
    RAISE EXCEPTION 'parsed_payload must be a json object'
      USING ERRCODE = '22023';
  END IF;

  v_agent_code := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_load ->> 'agent_code', '')));
  IF v_agent_code = '' OR v_agent_code !~ '^[A-Z]{3}$' THEN
    v_agent_code := NULL;
  END IF;

  v_driver_name := NULLIF(pg_catalog.btrim(COALESCE(p_load ->> 'driver_name', '')), '');
  IF v_driver_name IS NOT NULL AND pg_catalog.char_length(v_driver_name) > 120 THEN
    v_driver_name := pg_catalog.left(v_driver_name, 120);
  END IF;

  v_pickup := NULL;
  IF COALESCE(p_load ->> 'pickup_at', '') ~ '^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$' THEN
    BEGIN
      v_pickup := pg_catalog.btrim(p_load ->> 'pickup_at')::timestamp;
    EXCEPTION
      WHEN data_exception THEN
        v_pickup := NULL;
    END;
  END IF;

  v_delivery := NULL;
  IF COALESCE(p_load ->> 'delivery_at', '') ~ '^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$' THEN
    BEGIN
      v_delivery := pg_catalog.btrim(p_load ->> 'delivery_at')::timestamp;
    EXCEPTION
      WHEN data_exception THEN
        v_delivery := NULL;
    END;
  END IF;

  INSERT INTO public.loads (
    tenant_id,
    created_by,
    load_number,
    status,
    origin_city,
    origin_state,
    destination_city,
    destination_state,
    pickup_date,
    delivery_date,
    pickup_at,
    delivery_at,
    broker_or_agent,
    agent_code,
    driver_name,
    loaded_miles,
    linehaul_cents,
    fsc_cents,
    accessorials_cents,
    bco_share_percent,
    raw_extracted_text,
    parsed_payload
  )
  VALUES (
    p_tenant_id,
    actor,
    NULLIF(pg_catalog.btrim(COALESCE(p_load ->> 'load_number', '')), ''),
    'booked',
    NULLIF(pg_catalog.btrim(COALESCE(p_load ->> 'origin_city', '')), ''),
    NULLIF(pg_catalog.upper(pg_catalog.btrim(COALESCE(p_load ->> 'origin_state', ''))), ''),
    NULLIF(pg_catalog.btrim(COALESCE(p_load ->> 'destination_city', '')), ''),
    NULLIF(pg_catalog.upper(pg_catalog.btrim(COALESCE(p_load ->> 'destination_state', ''))), ''),
    COALESCE(NULLIF(p_load ->> 'pickup_date', '')::date, v_pickup::date),
    COALESCE(NULLIF(p_load ->> 'delivery_date', '')::date, v_delivery::date),
    v_pickup,
    v_delivery,
    NULLIF(pg_catalog.btrim(COALESCE(p_load ->> 'broker_or_agent', '')), ''),
    v_agent_code,
    v_driver_name,
    NULLIF(p_load ->> 'loaded_miles', '')::numeric,
    NULLIF(p_load ->> 'linehaul_cents', '')::bigint,
    NULLIF(p_load ->> 'fsc_cents', '')::bigint,
    NULLIF(p_load ->> 'accessorials_cents', '')::bigint,
    NULLIF(p_load ->> 'bco_share_percent', '')::numeric,
    NULLIF(p_load ->> 'raw_extracted_text', ''),
    payload
  )
  RETURNING id INTO new_id;

  IF p_document IS NULL THEN
    RETURN new_id;
  END IF;

  IF pg_catalog.jsonb_typeof(p_document) <> 'object' THEN
    RAISE EXCEPTION 'document payload must be a json object'
      USING ERRCODE = '22023';
  END IF;

  storage_path := p_document ->> 'storage_path';
  IF storage_path IS NULL OR position(p_tenant_id::text || '/' IN storage_path) <> 1 THEN
    RAISE EXCEPTION 'storage path must stay inside the tenant folder'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.load_documents (
    tenant_id,
    load_id,
    doc_type,
    storage_path,
    file_name,
    mime_type,
    file_size_bytes,
    uploaded_by
  )
  VALUES (
    p_tenant_id,
    new_id,
    'rate_confirmation',
    storage_path,
    p_document ->> 'file_name',
    'application/pdf',
    (p_document ->> 'file_size_bytes')::bigint,
    actor
  );

  RETURN new_id;
END;
$$;

COMMENT ON FUNCTION public.save_imported_load(uuid, jsonb, jsonb) IS
  'Inserts a booked load and optional rate-confirmation row in one transaction for the signed-in user.';

REVOKE ALL ON FUNCTION public.save_imported_load(uuid, jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.save_imported_load(uuid, jsonb, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.save_imported_load(uuid, jsonb, jsonb) TO authenticated;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.save_imported_load(uuid, jsonb, jsonb) TO service_role;
  END IF;
END
$grants$;
