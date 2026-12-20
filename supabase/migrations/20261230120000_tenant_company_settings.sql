-- Company settings on tenant_truck_setup, tenant name sync, and private company logos bucket.

ALTER TABLE public.tenant_truck_setup
  ADD COLUMN IF NOT EXISTS company_phone text,
  ADD COLUMN IF NOT EXISTS company_email text,
  ADD COLUMN IF NOT EXISTS logo_path text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conname = 'tenant_truck_setup_logo_path_check'
      AND conrelid = 'public.tenant_truck_setup'::regclass
  ) THEN
    ALTER TABLE public.tenant_truck_setup
      ADD CONSTRAINT tenant_truck_setup_logo_path_check
      CHECK (
        logo_path IS NULL
        OR logo_path = tenant_id::text || '/logo.jpg'
        OR logo_path = tenant_id::text || '/logo.jpeg'
        OR logo_path = tenant_id::text || '/logo.png'
        OR logo_path = tenant_id::text || '/logo.webp'
      );
  END IF;
END
$$;

COMMENT ON COLUMN public.tenant_truck_setup.company_phone IS 'Company phone from Account Settings Company tab.';
COMMENT ON COLUMN public.tenant_truck_setup.company_email IS 'Company email from Account Settings Company tab.';
COMMENT ON COLUMN public.tenant_truck_setup.logo_path IS 'Private company logo object path: {tenant_id}/logo.{ext}. Never a public URL.';

-- Update workspace display name; owner-only via has_tenant_role inside the function.
CREATE OR REPLACE FUNCTION public.update_workspace_company_name(p_tenant_id uuid, p_name text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text := NULLIF(pg_catalog.btrim(p_name), '');
BEGIN
  IF p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'missing_workspace';
  END IF;
  IF v_name IS NULL OR char_length(v_name) > 160 THEN
    RAISE EXCEPTION 'invalid_company_name';
  END IF;
  IF NOT public.has_tenant_role(p_tenant_id, ARRAY['tenant_owner']::text[]) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  UPDATE public.tenants SET name = v_name WHERE id = p_tenant_id;

  UPDATE public.user_profiles up
  SET company_name = v_name
  FROM public.tenant_memberships tm
  WHERE tm.tenant_id = p_tenant_id
    AND tm.user_id = up.id
    AND tm.role = 'tenant_owner'
    AND tm.status = 'active';
END;
$$;

REVOKE ALL ON FUNCTION public.update_workspace_company_name(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_workspace_company_name(uuid, text) TO authenticated;

DO $storage$
BEGIN
  IF to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL THEN
    RAISE NOTICE 'storage schema is not present; skipping company-logos bucket policies';
    RETURN;
  END IF;

  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES (
    'company-logos',
    'company-logos',
    false,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
  )
  ON CONFLICT (id) DO UPDATE
    SET name = EXCLUDED.name,
        public = false,
        file_size_limit = EXCLUDED.file_size_limit,
        allowed_mime_types = EXCLUDED.allowed_mime_types;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'company_logos_storage_select'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY company_logos_storage_select
        ON storage.objects
        FOR SELECT
        TO authenticated
        USING (
          bucket_id = 'company-logos'
          AND (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
          AND public.has_tenant_role(((storage.foldername(name))[1])::uuid, ARRAY['tenant_owner']::text[])
          AND name = (storage.foldername(name))[1] || '/logo.' || storage.extension(name)
          AND storage.extension(name) IN ('jpg', 'jpeg', 'png', 'webp')
        )
    $policy$;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'company_logos_storage_insert'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY company_logos_storage_insert
        ON storage.objects
        FOR INSERT
        TO authenticated
        WITH CHECK (
          bucket_id = 'company-logos'
          AND (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
          AND public.has_tenant_role(((storage.foldername(name))[1])::uuid, ARRAY['tenant_owner']::text[])
          AND name = (storage.foldername(name))[1] || '/logo.' || storage.extension(name)
          AND storage.extension(name) IN ('jpg', 'jpeg', 'png', 'webp')
        )
    $policy$;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'company_logos_storage_update'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY company_logos_storage_update
        ON storage.objects
        FOR UPDATE
        TO authenticated
        USING (
          bucket_id = 'company-logos'
          AND public.has_tenant_role(((storage.foldername(name))[1])::uuid, ARRAY['tenant_owner']::text[])
        )
        WITH CHECK (
          bucket_id = 'company-logos'
          AND public.has_tenant_role(((storage.foldername(name))[1])::uuid, ARRAY['tenant_owner']::text[])
          AND name = (storage.foldername(name))[1] || '/logo.' || storage.extension(name)
          AND storage.extension(name) IN ('jpg', 'jpeg', 'png', 'webp')
        )
    $policy$;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'company_logos_storage_delete'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY company_logos_storage_delete
        ON storage.objects
        FOR DELETE
        TO authenticated
        USING (
          bucket_id = 'company-logos'
          AND public.has_tenant_role(((storage.foldername(name))[1])::uuid, ARRAY['tenant_owner']::text[])
          AND name = (storage.foldername(name))[1] || '/logo.' || storage.extension(name)
          AND storage.extension(name) IN ('jpg', 'jpeg', 'png', 'webp')
        )
    $policy$;
  END IF;
END
$storage$;