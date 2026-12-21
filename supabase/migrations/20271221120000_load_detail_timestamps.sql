-- Recorded pickup and delivery instants for Load Detail.
--
-- Idempotent. Existing row policies on public.loads already isolate rows by
-- carrier membership, and these columns are covered by those policies.
-- picked_up_at and delivered_at are the instants captured when a driver marks
-- the load, distinct from pickup_at and delivery_at (appointment wall times).

ALTER TABLE public.loads ADD COLUMN IF NOT EXISTS picked_up_at timestamptz;
ALTER TABLE public.loads ADD COLUMN IF NOT EXISTS delivered_at timestamptz;

COMMENT ON COLUMN public.loads.picked_up_at IS
  'Instant recorded when pickup is marked. Null until that action.';

COMMENT ON COLUMN public.loads.delivered_at IS
  'Instant recorded when delivery is marked. Null until that action.';

-- Drivers may update status and the recorded instants, but not billing
-- columns, and they cannot move a load to settled.
CREATE OR REPLACE FUNCTION public.protect_driver_load_billing()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF COALESCE(public.is_platform_super_admin(), false)
     OR public.has_tenant_role(NEW.tenant_id, ARRAY['tenant_owner', 'dispatcher']) THEN
    RETURN NEW;
  END IF;

  IF NOT public.has_tenant_role(NEW.tenant_id, ARRAY['driver']) THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'settled' AND OLD.status IS DISTINCT FROM 'settled' THEN
    RAISE EXCEPTION 'drivers cannot settle a load'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.linehaul_cents IS DISTINCT FROM OLD.linehaul_cents
     OR NEW.fsc_cents IS DISTINCT FROM OLD.fsc_cents
     OR NEW.accessorials_cents IS DISTINCT FROM OLD.accessorials_cents
     OR NEW.bco_share_percent IS DISTINCT FROM OLD.bco_share_percent
     OR NEW.raw_extracted_text IS DISTINCT FROM OLD.raw_extracted_text THEN
    RAISE EXCEPTION 'drivers cannot change load billing fields'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.protect_driver_load_billing() IS
  'Stops a driver from settling a load or rewriting billing columns.';

DROP TRIGGER IF EXISTS trg_loads_protect_driver_billing ON public.loads;

CREATE TRIGGER trg_loads_protect_driver_billing
  BEFORE UPDATE ON public.loads
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_driver_load_billing();

-- Drivers keep operational documents (BOL, POD) and lose rate confirmation rows.
DROP POLICY IF EXISTS load_documents_select_member ON public.load_documents;

CREATE POLICY load_documents_select_member
  ON public.load_documents
  FOR SELECT
  TO authenticated
  USING (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher'])
    OR (
      public.has_tenant_role(tenant_id, ARRAY['driver'])
      AND doc_type IS DISTINCT FROM 'rate_confirmation'
    )
  );

-- Storage delete checks whether a path is already attached. That check has to
-- see rate confirmation rows a driver is not allowed to select.
CREATE OR REPLACE FUNCTION public.load_document_owns_path(object_name text, object_tenant uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.load_documents AS document
    WHERE document.storage_path = object_name
      AND document.tenant_id = object_tenant
  )
  AND (
    COALESCE(public.is_platform_super_admin(), false)
    OR public.has_tenant_role(object_tenant, ARRAY['tenant_owner', 'dispatcher', 'driver'])
  );
$$;

COMMENT ON FUNCTION public.load_document_owns_path(text, uuid) IS
  'True when a stored object is already attached to a document the caller can manage.';

REVOKE ALL ON FUNCTION public.load_document_owns_path(text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.load_document_owns_path(text, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.load_document_owns_path(text, uuid) TO authenticated;

DO $grant_load_document_owns_path$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.load_document_owns_path(text, uuid) TO service_role;
  END IF;
END
$grant_load_document_owns_path$;

-- Signed URLs for rate confirmation objects are denied to drivers. POD and BOL
-- objects in the same private bucket stay available. Carrier isolation is unchanged.
DO $load_detail_storage$
BEGIN
  IF to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL THEN
    RAISE NOTICE 'storage schema is not present; skipping load-documents policy refresh';
    RETURN;
  END IF;

  UPDATE storage.buckets
  SET allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']::text[]
  WHERE id = 'load-documents';

  DROP POLICY IF EXISTS load_documents_storage_select ON storage.objects;
  DROP POLICY IF EXISTS load_documents_storage_insert ON storage.objects;
  DROP POLICY IF EXISTS load_documents_storage_update ON storage.objects;
  DROP POLICY IF EXISTS load_documents_storage_delete ON storage.objects;

  IF to_regproc('storage.allow_any_operation') IS NOT NULL THEN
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
                ARRAY['tenant_owner', 'dispatcher']
              )
            )
            OR (
              (storage.foldername(name))[1] IN (
                SELECT active_tenant.tenant_id::text
                FROM public.user_tenant_ids() AS active_tenant(tenant_id)
              )
              AND public.has_tenant_role(
                public.storage_tenant_id(name),
                ARRAY['driver']
              )
              AND position('/rate-confirmations/' IN name) = 0
            )
          )
          AND storage.allow_any_operation(ARRAY['storage.object.sign', 'storage.object.sign_many', 'storage.object.delete_many']::text[])
        )
    $policy$;
  ELSE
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
                ARRAY['tenant_owner', 'dispatcher']
              )
            )
            OR (
              (storage.foldername(name))[1] IN (
                SELECT active_tenant.tenant_id::text
                FROM public.user_tenant_ids() AS active_tenant(tenant_id)
              )
              AND public.has_tenant_role(
                public.storage_tenant_id(name),
                ARRAY['driver']
              )
              AND position('/rate-confirmations/' IN name) = 0
            )
          )
        )
    $policy$;
  END IF;

  EXECUTE $policy$
    CREATE POLICY load_documents_storage_insert
      ON storage.objects
      FOR INSERT
      TO authenticated
      WITH CHECK (
        bucket_id = 'load-documents'
        AND lower(storage.extension(name)) IN ('pdf', 'jpg', 'jpeg', 'png', 'webp')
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
        AND lower(storage.extension(name)) IN ('pdf', 'jpg', 'jpeg', 'png', 'webp')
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
            AND NOT public.load_document_owns_path(name, public.storage_tenant_id(name))
          )
        )
      )
  $policy$;
END
$load_detail_storage$;
