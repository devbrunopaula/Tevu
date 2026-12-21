-- Private fuel-receipt files and a second duplicate key for receipts that have
-- no station receipt number. Receipt-number duplicates stay on
-- fuel_purchases_tenant_receipt_dedup_idx.

CREATE UNIQUE INDEX IF NOT EXISTS fuel_purchases_tenant_auth_purchased_dedup_idx
  ON public.fuel_purchases (tenant_id, auth_code, purchased_at, fuel_type)
  WHERE receipt_number IS NULL AND auth_code IS NOT NULL;

COMMENT ON INDEX public.fuel_purchases_tenant_auth_purchased_dedup_idx IS
  'Ignores a re-forwarded fuel line that has no receipt number when tenant, auth code, purchase timestamp, and fuel type already match.';

-- ---------------------------------------------------------------------------
-- Private Storage bucket for fuel receipt PDFs and images.
-- Object keys are <tenant_id>/fuel-receipts/<uuid>-file. The bucket is not public.
-- Skipped when storage.buckets or storage.objects is absent.
-- ---------------------------------------------------------------------------

DO $storage$
BEGIN
  IF to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL THEN
    RAISE NOTICE 'storage schema is not present; skipping fuel-receipts bucket policies';
    RETURN;
  END IF;

  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES (
    'fuel-receipts',
    'fuel-receipts',
    false,
    10485760,
    ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']::text[]
  )
  ON CONFLICT (id) DO UPDATE
    SET public = false,
        file_size_limit = EXCLUDED.file_size_limit,
        allowed_mime_types = EXCLUDED.allowed_mime_types;

  IF to_regproc('storage.allow_any_operation') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'fuel_receipts_storage_select'
    ) THEN
      EXECUTE $policy$
        CREATE POLICY fuel_receipts_storage_select
          ON storage.objects
          FOR SELECT
          TO authenticated
          USING (
            bucket_id = 'fuel-receipts'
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
    RAISE NOTICE 'storage.allow_any_operation is missing; fuel-receipts SELECT is tenant-scoped but not limited to signed URLs';
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'fuel_receipts_storage_select'
    ) THEN
      EXECUTE $policy$
        CREATE POLICY fuel_receipts_storage_select
          ON storage.objects
          FOR SELECT
          TO authenticated
          USING (
            bucket_id = 'fuel-receipts'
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
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'fuel_receipts_storage_insert'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY fuel_receipts_storage_insert
        ON storage.objects
        FOR INSERT
        TO authenticated
        WITH CHECK (
          bucket_id = 'fuel-receipts'
          AND storage.extension(name) IN ('pdf', 'jpg', 'jpeg', 'png', 'webp')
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
                ARRAY['tenant_owner', 'dispatcher']
              )
            )
          )
        )
    $policy$;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'fuel_receipts_storage_update'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY fuel_receipts_storage_update
        ON storage.objects
        FOR UPDATE
        TO authenticated
        USING (
          bucket_id = 'fuel-receipts'
          AND (
            public.is_platform_super_admin()
            OR public.has_tenant_role(
              public.storage_tenant_id(name),
              ARRAY['tenant_owner', 'dispatcher']
            )
          )
        )
        WITH CHECK (
          bucket_id = 'fuel-receipts'
          AND storage.extension(name) IN ('pdf', 'jpg', 'jpeg', 'png', 'webp')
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
          )
        )
    $policy$;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'fuel_receipts_storage_delete'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY fuel_receipts_storage_delete
        ON storage.objects
        FOR DELETE
        TO authenticated
        USING (
          bucket_id = 'fuel-receipts'
          AND (
            public.is_platform_super_admin()
            OR public.has_tenant_role(public.storage_tenant_id(name), ARRAY['tenant_owner'])
          )
        )
    $policy$;
  END IF;
END
$storage$;
