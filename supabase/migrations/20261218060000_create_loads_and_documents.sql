-- Migration: loads, rate-confirmation documents, and private storage.
--
-- Money is integer US cents (bigint), never fractional dollars:
--   linehaul_cents, fsc_cents, accessorials_cents, bco_gross_cents
--
-- BCO gross keeps the carrier's share of linehaul and passes fuel and
-- accessorials through at 100 percent:
--   bco_gross_cents = round(linehaul_cents * bco_share_percent / 100)
--                     + coalesce(fsc_cents, 0)
--                     + coalesce(accessorials_cents, 0)
--   rpm             = round((bco_gross_cents / 100) / loaded_miles, 4)
--
-- A BEFORE INSERT OR UPDATE trigger overwrites bco_gross_cents and rpm.
-- Null linehaul or null share leaves both null. Null miles, or zero miles,
-- leaves rpm null. A client-supplied gross is not stored.
-- bco_share_percent has no default. The importer uses 65 when a PDF omits
-- the split and records that choice in parsed_payload.
--
-- Reads of load_documents files go through short-lived signed URLs. On
-- current Supabase Storage the SELECT policy allows signing and orphan
-- delete, and refuses direct download and folder listing. Older Storage
-- builds without storage.allow_any_operation() keep a tenant-scoped SELECT.

-- ---------------------------------------------------------------------------
-- Loads
-- ---------------------------------------------------------------------------

CREATE TABLE public.loads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  created_by uuid REFERENCES auth.users (id),
  load_number text CHECK (load_number IS NULL OR char_length(load_number) BETWEEN 1 AND 64),
  status text NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'picked_up', 'in_route', 'delivered', 'settled')),
  origin_city text CHECK (origin_city IS NULL OR char_length(origin_city) <= 80),
  origin_state text CHECK (origin_state IS NULL OR origin_state ~ '^[A-Z]{2}$'),
  destination_city text CHECK (destination_city IS NULL OR char_length(destination_city) <= 80),
  destination_state text CHECK (destination_state IS NULL OR destination_state ~ '^[A-Z]{2}$'),
  pickup_date date,
  delivery_date date,
  broker_or_agent text CHECK (broker_or_agent IS NULL OR char_length(broker_or_agent) <= 120),
  loaded_miles numeric(10, 2) CHECK (loaded_miles IS NULL OR loaded_miles >= 0),
  linehaul_cents bigint CHECK (linehaul_cents IS NULL OR linehaul_cents >= 0),
  fsc_cents bigint CHECK (fsc_cents IS NULL OR fsc_cents >= 0),
  accessorials_cents bigint CHECK (accessorials_cents IS NULL OR accessorials_cents >= 0),
  bco_share_percent numeric(5, 2) CHECK (bco_share_percent IS NULL OR (bco_share_percent >= 0 AND bco_share_percent <= 100)),
  bco_gross_cents bigint CHECK (bco_gross_cents IS NULL OR bco_gross_cents >= 0),
  rpm numeric(8, 4) CHECK (rpm IS NULL OR rpm >= 0),
  raw_extracted_text text CHECK (raw_extracted_text IS NULL OR char_length(raw_extracted_text) <= 200000),
  parsed_payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(parsed_payload) = 'object'),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.loads IS
  'One freight bill for a carrier tenant. Money columns are integer US cents.';

COMMENT ON COLUMN public.loads.linehaul_cents IS
  'Linehaul in integer US cents. Null when the rate confirmation did not include a readable amount.';

COMMENT ON COLUMN public.loads.fsc_cents IS
  'Fuel surcharge in integer US cents. Null means the PDF did not state one; BCO gross then treats it as zero.';

COMMENT ON COLUMN public.loads.accessorials_cents IS
  'Accessorials in integer US cents. Null means none were stated; BCO gross then treats them as zero.';

COMMENT ON COLUMN public.loads.bco_share_percent IS
  'Percent of linehaul kept by the BCO, from 0 to 100. Nullable. The app stores 65 when the PDF omits it.';

COMMENT ON COLUMN public.loads.bco_gross_cents IS
  'Trigger-owned. round(linehaul_cents * bco_share_percent / 100) + coalesce(fsc_cents, 0) + coalesce(accessorials_cents, 0).';

COMMENT ON COLUMN public.loads.rpm IS
  'Trigger-owned BCO gross dollars per loaded mile, 4 decimal places. Null when miles are missing or zero.';

COMMENT ON COLUMN public.loads.parsed_payload IS
  'Parser field sources plus the values saved after review. Raw PDF text lives in raw_extracted_text.';

CREATE INDEX loads_tenant_id_idx ON public.loads (tenant_id);

CREATE INDEX loads_tenant_created_at_idx ON public.loads (tenant_id, created_at DESC);

CREATE INDEX loads_tenant_load_number_idx ON public.loads (tenant_id, load_number);

CREATE TRIGGER trg_loads_set_updated_at
  BEFORE UPDATE ON public.loads
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE FUNCTION public.set_load_pay_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  share_cents bigint;
BEGIN
  IF NEW.linehaul_cents IS NULL OR NEW.bco_share_percent IS NULL THEN
    NEW.bco_gross_cents := NULL;
    NEW.rpm := NULL;
    RETURN NEW;
  END IF;

  share_cents := pg_catalog.round(NEW.linehaul_cents::numeric * NEW.bco_share_percent / 100::numeric)::bigint;
  NEW.bco_gross_cents := share_cents + COALESCE(NEW.fsc_cents, 0) + COALESCE(NEW.accessorials_cents, 0);

  IF NEW.loaded_miles IS NULL OR NEW.loaded_miles = 0 THEN
    NEW.rpm := NULL;
  ELSE
    NEW.rpm := pg_catalog.round((NEW.bco_gross_cents::numeric / 100::numeric) / NEW.loaded_miles, 4);
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.set_load_pay_fields() IS
  'BEFORE INSERT OR UPDATE. Recomputes bco_gross_cents and rpm from linehaul, share, FSC, accessorials, and miles.';

CREATE TRIGGER trg_loads_set_pay_fields
  BEFORE INSERT OR UPDATE ON public.loads
  FOR EACH ROW
  EXECUTE FUNCTION public.set_load_pay_fields();

CREATE FUNCTION public.protect_load_tenant()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  privileged boolean;
BEGIN
  IF NEW.tenant_id IS NOT DISTINCT FROM OLD.tenant_id
     AND NEW.created_by IS NOT DISTINCT FROM OLD.created_by THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_roles
    WHERE rolname = current_user
      AND (rolsuper OR rolbypassrls)
  )
  INTO privileged;

  IF privileged THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'cannot move a load to another tenant or creator'
    USING ERRCODE = '42501';
END;
$$;

COMMENT ON FUNCTION public.protect_load_tenant() IS
  'Keeps loads.tenant_id and loads.created_by fixed unless the invoker bypasses RLS.';

CREATE TRIGGER trg_loads_protect_tenant
  BEFORE UPDATE ON public.loads
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_load_tenant();

-- ---------------------------------------------------------------------------
-- Documents
-- ---------------------------------------------------------------------------

CREATE TABLE public.load_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  load_id uuid REFERENCES public.loads (id) ON DELETE CASCADE,
  doc_type text NOT NULL DEFAULT 'rate_confirmation' CHECK (doc_type IN ('rate_confirmation', 'bol', 'pod', 'other')),
  storage_path text NOT NULL CHECK (
    char_length(storage_path) BETWEEN 3 AND 512
    AND storage_path LIKE tenant_id::text || '/%'
    AND storage_path !~ '\.\.'
    AND position(chr(92) IN storage_path) = 0
    AND position('//' IN storage_path) = 0
  ),
  file_name text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 180),
  mime_type text NOT NULL CHECK (char_length(mime_type) BETWEEN 1 AND 120),
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes >= 0 AND file_size_bytes <= 10485760),
  uploaded_by uuid REFERENCES auth.users (id),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT load_documents_rate_confirmation_pdf CHECK (
    doc_type <> 'rate_confirmation' OR mime_type = 'application/pdf'
  )
);

COMMENT ON TABLE public.load_documents IS
  'Files for a load. storage_path always starts with the owning tenant id. Downloads use short-lived signed URLs.';

COMMENT ON COLUMN public.load_documents.storage_path IS
  'Private load-documents object key. First segment is tenant_id, for example <tenant_id>/rate-confirmations/<uuid>-file.pdf.';

CREATE UNIQUE INDEX load_documents_storage_path_key ON public.load_documents (storage_path);

CREATE INDEX load_documents_tenant_id_idx ON public.load_documents (tenant_id);

CREATE INDEX load_documents_load_id_idx ON public.load_documents (load_id);

CREATE FUNCTION public.protect_load_document_tenant()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  privileged boolean;
BEGIN
  IF NEW.tenant_id IS NOT DISTINCT FROM OLD.tenant_id
     AND NEW.uploaded_by IS NOT DISTINCT FROM OLD.uploaded_by THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_roles
    WHERE rolname = current_user
      AND (rolsuper OR rolbypassrls)
  )
  INTO privileged;

  IF privileged THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'cannot move a load document to another tenant or uploader'
    USING ERRCODE = '42501';
END;
$$;

COMMENT ON FUNCTION public.protect_load_document_tenant() IS
  'Keeps load_documents.tenant_id and uploaded_by fixed unless the invoker bypasses RLS.';

CREATE TRIGGER trg_load_documents_protect_tenant
  BEFORE UPDATE ON public.load_documents
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_load_document_tenant();

CREATE FUNCTION public.load_documents_same_tenant()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  load_tenant uuid;
BEGIN
  IF NEW.load_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT load.tenant_id
  INTO load_tenant
  FROM public.loads AS load
  WHERE load.id = NEW.load_id;

  IF load_tenant IS DISTINCT FROM NEW.tenant_id THEN
    RAISE EXCEPTION 'load document tenant must match the load'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.load_documents_same_tenant() IS
  'Rejects a document whose load_id belongs to a different tenant. Runs as the invoker so RLS still applies.';

CREATE TRIGGER trg_load_documents_same_tenant
  BEFORE INSERT OR UPDATE ON public.load_documents
  FOR EACH ROW
  EXECUTE FUNCTION public.load_documents_same_tenant();

-- ---------------------------------------------------------------------------
-- Import transaction
--
-- SECURITY INVOKER. Inserts the load and optional document in one transaction
-- so a document failure rolls the load back. RLS still applies. created_by
-- and uploaded_by are the signed-in user, never the JSON payload.
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.save_imported_load(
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
    broker_or_agent,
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
    NULLIF(p_load ->> 'pickup_date', '')::date,
    NULLIF(p_load ->> 'delivery_date', '')::date,
    NULLIF(pg_catalog.btrim(COALESCE(p_load ->> 'broker_or_agent', '')), ''),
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

CREATE FUNCTION public.storage_tenant_id(object_name text)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
  segment text;
BEGIN
  segment := pg_catalog.split_part(COALESCE(object_name, ''), '/', 1);
  IF segment ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN segment::uuid;
  END IF;
  RETURN NULL;
END;
$$;

COMMENT ON FUNCTION public.storage_tenant_id(text) IS
  'First storage path segment when it is a uuid, otherwise NULL. Used by load-documents storage policies.';

REVOKE ALL ON FUNCTION public.set_load_pay_fields() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.protect_load_tenant() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.protect_load_document_tenant() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.load_documents_same_tenant() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.save_imported_load(uuid, jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.save_imported_load(uuid, jsonb, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.save_imported_load(uuid, jsonb, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.storage_tenant_id(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.storage_tenant_id(text) FROM anon;
GRANT EXECUTE ON FUNCTION public.storage_tenant_id(text) TO authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- UPDATE policies include SELECT visibility. Members of the active tenant
-- can read and write. Delete stays with tenant owners and platform admins.
-- ---------------------------------------------------------------------------

ALTER TABLE public.loads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loads FORCE ROW LEVEL SECURITY;

ALTER TABLE public.load_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.load_documents FORCE ROW LEVEL SECURITY;

CREATE POLICY loads_select_member
  ON public.loads
  FOR SELECT
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

CREATE POLICY loads_select_platform_admin
  ON public.loads
  FOR SELECT
  TO authenticated
  USING (public.is_platform_super_admin());

CREATE POLICY loads_insert_member
  ON public.loads
  FOR INSERT
  TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver'])
  );

CREATE POLICY loads_insert_platform_admin
  ON public.loads
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_platform_super_admin()
    AND created_by = auth.uid()
  );

CREATE POLICY loads_update_member
  ON public.loads
  FOR UPDATE
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

CREATE POLICY loads_update_platform_admin
  ON public.loads
  FOR UPDATE
  TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

CREATE POLICY loads_delete_tenant_owner
  ON public.loads
  FOR DELETE
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']));

CREATE POLICY loads_delete_platform_admin
  ON public.loads
  FOR DELETE
  TO authenticated
  USING (public.is_platform_super_admin());

CREATE POLICY load_documents_select_member
  ON public.load_documents
  FOR SELECT
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

CREATE POLICY load_documents_select_platform_admin
  ON public.load_documents
  FOR SELECT
  TO authenticated
  USING (public.is_platform_super_admin());

CREATE POLICY load_documents_insert_member
  ON public.load_documents
  FOR INSERT
  TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver'])
  );

CREATE POLICY load_documents_insert_platform_admin
  ON public.load_documents
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_platform_super_admin()
    AND uploaded_by = auth.uid()
  );

CREATE POLICY load_documents_update_member
  ON public.load_documents
  FOR UPDATE
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

CREATE POLICY load_documents_update_platform_admin
  ON public.load_documents
  FOR UPDATE
  TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

CREATE POLICY load_documents_delete_tenant_owner
  ON public.load_documents
  FOR DELETE
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']));

CREATE POLICY load_documents_delete_platform_admin
  ON public.load_documents
  FOR DELETE
  TO authenticated
  USING (public.is_platform_super_admin());

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

REVOKE ALL ON TABLE public.loads FROM PUBLIC;
REVOKE ALL ON TABLE public.loads FROM anon;
REVOKE ALL ON TABLE public.loads FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.loads TO authenticated;

REVOKE ALL ON TABLE public.load_documents FROM PUBLIC;
REVOKE ALL ON TABLE public.load_documents FROM anon;
REVOKE ALL ON TABLE public.load_documents FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.load_documents TO authenticated;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.loads TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.load_documents TO service_role;
    GRANT EXECUTE ON FUNCTION public.save_imported_load(uuid, jsonb, jsonb) TO service_role;
    GRANT EXECUTE ON FUNCTION public.storage_tenant_id(text) TO service_role;
  END IF;
END
$grants$;

-- ---------------------------------------------------------------------------
-- Private Storage bucket.
-- Skipped when storage.buckets or storage.objects is absent (PGlite unit tests
-- that do not install the Storage stub).
-- ---------------------------------------------------------------------------

DO $storage$
BEGIN
  IF to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL THEN
    RAISE NOTICE 'storage schema is not present; skipping load-documents bucket policies';
    RETURN;
  END IF;

  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES ('load-documents', 'load-documents', false, 10485760, ARRAY['application/pdf']::text[])
  ON CONFLICT (id) DO UPDATE
    SET public = false,
        file_size_limit = EXCLUDED.file_size_limit,
        allowed_mime_types = EXCLUDED.allowed_mime_types;

  IF to_regproc('storage.allow_any_operation') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'load_documents_storage_select'
    ) THEN
      EXECUTE $policy$
        CREATE POLICY load_documents_storage_select
          ON storage.objects
          FOR SELECT
          TO authenticated
          USING (
            bucket_id = 'load-documents'
            AND (
              public.is_platform_super_admin()
              OR (
                (storage.foldername(name))[1] IN (
                  SELECT active_tenant.tenant_id::text
                  FROM public.user_tenant_ids() AS active_tenant(tenant_id)
                )
                AND public.has_tenant_role(
                  public.storage_tenant_id(name),
                  ARRAY['tenant_owner', 'dispatcher', 'driver']
                )
              )
            )
            AND storage.allow_any_operation(ARRAY['storage.object.sign', 'storage.object.sign_many', 'storage.object.delete_many']::text[])
          )
      $policy$;
    END IF;
  ELSE
    RAISE NOTICE 'storage.allow_any_operation is missing; load-documents SELECT is tenant-scoped but not limited to signed URLs';
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'load_documents_storage_select'
    ) THEN
      EXECUTE $policy$
        CREATE POLICY load_documents_storage_select
          ON storage.objects
          FOR SELECT
          TO authenticated
          USING (
            bucket_id = 'load-documents'
            AND (
              public.is_platform_super_admin()
              OR (
                (storage.foldername(name))[1] IN (
                  SELECT active_tenant.tenant_id::text
                  FROM public.user_tenant_ids() AS active_tenant(tenant_id)
                )
                AND public.has_tenant_role(
                  public.storage_tenant_id(name),
                  ARRAY['tenant_owner', 'dispatcher', 'driver']
                )
              )
            )
          )
      $policy$;
    END IF;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'load_documents_storage_insert'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY load_documents_storage_insert
        ON storage.objects
        FOR INSERT
        TO authenticated
        WITH CHECK (
          bucket_id = 'load-documents'
          AND storage.extension(name) = 'pdf'
          AND (
            owner_id IS NULL
            OR owner_id = (SELECT auth.uid()::text)
          )
          AND (
            public.is_platform_super_admin()
            OR (
              (storage.foldername(name))[1] IN (
                SELECT active_tenant.tenant_id::text
                FROM public.user_tenant_ids() AS active_tenant(tenant_id)
              )
              AND public.has_tenant_role(
                public.storage_tenant_id(name),
                ARRAY['tenant_owner', 'dispatcher', 'driver']
              )
            )
          )
        )
    $policy$;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'load_documents_storage_update'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY load_documents_storage_update
        ON storage.objects
        FOR UPDATE
        TO authenticated
        USING (
          bucket_id = 'load-documents'
          AND (
            public.is_platform_super_admin()
            OR public.has_tenant_role(
              public.storage_tenant_id(name),
              ARRAY['tenant_owner', 'dispatcher', 'driver']
            )
          )
        )
        WITH CHECK (
          bucket_id = 'load-documents'
          AND storage.extension(name) = 'pdf'
          AND (
            public.is_platform_super_admin()
            OR (
              (storage.foldername(name))[1] IN (
                SELECT active_tenant.tenant_id::text
                FROM public.user_tenant_ids() AS active_tenant(tenant_id)
              )
              AND public.has_tenant_role(
                public.storage_tenant_id(name),
                ARRAY['tenant_owner', 'dispatcher', 'driver']
              )
            )
          )
        )
    $policy$;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'load_documents_storage_delete'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY load_documents_storage_delete
        ON storage.objects
        FOR DELETE
        TO authenticated
        USING (
          bucket_id = 'load-documents'
          AND (
            public.is_platform_super_admin()
            OR public.has_tenant_role(public.storage_tenant_id(name), ARRAY['tenant_owner'])
            OR (
              owner_id = (SELECT auth.uid()::text)
              AND public.has_tenant_role(
                public.storage_tenant_id(name),
                ARRAY['tenant_owner', 'dispatcher', 'driver']
              )
              AND NOT EXISTS (
                SELECT 1
                FROM public.load_documents AS document
                WHERE document.storage_path = storage.objects.name
                  AND document.tenant_id = public.storage_tenant_id(storage.objects.name)
              )
            )
          )
        )
    $policy$;
  END IF;
END
$storage$;
