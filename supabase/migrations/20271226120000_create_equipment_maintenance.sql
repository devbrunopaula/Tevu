-- Equipment & Maintenance: units, repair logs, PM schedules, and DVIR inspections.
--
-- Every table is tenant-scoped with tenant_id and FORCE ROW LEVEL SECURITY.
-- Office roles (tenant_owner, dispatcher) manage the fleet. Drivers read units
-- and PM schedules, submit DVIRs, and log cab repairs. Money is integer US cents.
-- Invoice files live in private tenant-scoped storage under {tenant_id}/equipment/.
--
-- Idempotent: safe to re-apply on Dev.

-- ---------------------------------------------------------------------------
-- Units
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.equipment_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  unit_number text NOT NULL CHECK (char_length(btrim(unit_number)) BETWEEN 1 AND 40),
  unit_type text NOT NULL CHECK (unit_type IN ('tractor', 'trailer_dry_van', 'trailer_reefer', 'trailer_flatbed', 'trailer_step_deck', 'other')),
  make text CHECK (make IS NULL OR char_length(make) <= 80),
  model text CHECK (model IS NULL OR char_length(model) <= 80),
  model_year integer CHECK (model_year IS NULL OR (model_year >= 1980 AND model_year <= 2100)),
  vin text CHECK (vin IS NULL OR char_length(vin) <= 32),
  license_plate text CHECK (license_plate IS NULL OR char_length(license_plate) <= 20),
  plate_state text CHECK (plate_state IS NULL OR plate_state ~ '^[A-Z]{2}$'),
  current_odometer integer NOT NULL DEFAULT 0 CHECK (current_odometer >= 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pm_due_soon', 'in_shop', 'out_of_service', 'inactive')),
  assigned_driver_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  dot_inspection_expires_on date,
  registration_expires_on date,
  notes text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  is_demo boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (tenant_id, unit_number)
);

COMMENT ON TABLE public.equipment_units IS
  'Tractors and trailers for a carrier, including odometer, assignment, and compliance dates.';

CREATE INDEX IF NOT EXISTS equipment_units_tenant_id_idx ON public.equipment_units (tenant_id);
CREATE INDEX IF NOT EXISTS equipment_units_tenant_status_idx ON public.equipment_units (tenant_id, status);
CREATE INDEX IF NOT EXISTS equipment_units_tenant_demo_idx ON public.equipment_units (tenant_id) WHERE is_demo;

DROP TRIGGER IF EXISTS trg_equipment_units_set_updated_at ON public.equipment_units;
CREATE TRIGGER trg_equipment_units_set_updated_at
  BEFORE UPDATE ON public.equipment_units
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Maintenance logs
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.equipment_maintenance_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  unit_id uuid NOT NULL REFERENCES public.equipment_units (id) ON DELETE CASCADE,
  service_date date NOT NULL DEFAULT CURRENT_DATE,
  category text NOT NULL CHECK (category IN ('preventive_maintenance', 'repair', 'tires', 'brakes', 'electrical', 'engine', 'dot_inspection', 'reefer', 'other')),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  vendor_name text CHECK (vendor_name IS NULL OR char_length(vendor_name) <= 160),
  odometer_at_service integer CHECK (odometer_at_service IS NULL OR odometer_at_service >= 0),
  cost_cents integer NOT NULL DEFAULT 0 CHECK (cost_cents >= 0),
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('open', 'in_shop', 'completed')),
  invoice_storage_path text CHECK (
    invoice_storage_path IS NULL
    OR invoice_storage_path LIKE (tenant_id::text || '/equipment/%')
  ),
  invoice_file_name text CHECK (invoice_file_name IS NULL OR char_length(invoice_file_name) <= 180),
  invoice_mime_type text CHECK (invoice_mime_type IS NULL OR char_length(invoice_mime_type) <= 80),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  is_demo boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.equipment_maintenance_logs IS
  'Repair and service records. Invoice files are served only through short-lived signed URLs.';
COMMENT ON COLUMN public.equipment_maintenance_logs.cost_cents IS
  'Service cost in integer US cents.';
COMMENT ON COLUMN public.equipment_maintenance_logs.invoice_storage_path IS
  'Private object key starting with {tenant_id}/equipment/. Never a public URL.';

CREATE INDEX IF NOT EXISTS equipment_maintenance_logs_tenant_id_idx ON public.equipment_maintenance_logs (tenant_id);
CREATE INDEX IF NOT EXISTS equipment_maintenance_logs_unit_id_idx ON public.equipment_maintenance_logs (unit_id, service_date DESC);
CREATE INDEX IF NOT EXISTS equipment_maintenance_logs_tenant_status_idx ON public.equipment_maintenance_logs (tenant_id, status);
CREATE INDEX IF NOT EXISTS equipment_maintenance_logs_tenant_demo_idx ON public.equipment_maintenance_logs (tenant_id) WHERE is_demo;

DROP TRIGGER IF EXISTS trg_equipment_maintenance_logs_set_updated_at ON public.equipment_maintenance_logs;
CREATE TRIGGER trg_equipment_maintenance_logs_set_updated_at
  BEFORE UPDATE ON public.equipment_maintenance_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- PM schedules
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.equipment_pm_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  unit_id uuid NOT NULL REFERENCES public.equipment_units (id) ON DELETE CASCADE,
  service_name text NOT NULL CHECK (char_length(btrim(service_name)) BETWEEN 1 AND 160),
  interval_miles integer CHECK (interval_miles IS NULL OR interval_miles > 0),
  interval_days integer CHECK (interval_days IS NULL OR interval_days > 0),
  due_soon_miles integer NOT NULL DEFAULT 2500 CHECK (due_soon_miles >= 0),
  due_soon_days integer NOT NULL DEFAULT 30 CHECK (due_soon_days >= 0),
  last_performed_odometer integer CHECK (last_performed_odometer IS NULL OR last_performed_odometer >= 0),
  last_performed_on date,
  next_due_odometer integer CHECK (next_due_odometer IS NULL OR next_due_odometer >= 0),
  next_due_on date,
  is_active boolean NOT NULL DEFAULT true,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CHECK (interval_miles IS NOT NULL OR interval_days IS NOT NULL)
);

COMMENT ON TABLE public.equipment_pm_schedules IS
  'Preventive maintenance intervals per unit, due by miles, days, or both.';

CREATE INDEX IF NOT EXISTS equipment_pm_schedules_tenant_id_idx ON public.equipment_pm_schedules (tenant_id);
CREATE INDEX IF NOT EXISTS equipment_pm_schedules_unit_id_idx ON public.equipment_pm_schedules (unit_id);
CREATE INDEX IF NOT EXISTS equipment_pm_schedules_tenant_demo_idx ON public.equipment_pm_schedules (tenant_id) WHERE is_demo;

DROP TRIGGER IF EXISTS trg_equipment_pm_schedules_set_updated_at ON public.equipment_pm_schedules;
CREATE TRIGGER trg_equipment_pm_schedules_set_updated_at
  BEFORE UPDATE ON public.equipment_pm_schedules
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- DVIR inspections
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.equipment_dvirs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  unit_id uuid NOT NULL REFERENCES public.equipment_units (id) ON DELETE CASCADE,
  driver_user_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  inspection_type text NOT NULL CHECK (inspection_type IN ('pre_trip', 'post_trip')),
  inspected_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  odometer integer CHECK (odometer IS NULL OR odometer >= 0),
  status text NOT NULL DEFAULT 'pass' CHECK (status IN ('pass', 'defects_found', 'resolved')),
  defects jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(defects) = 'array'),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.equipment_dvirs IS
  'Pre-trip and post-trip driver vehicle inspection reports.';

CREATE INDEX IF NOT EXISTS equipment_dvirs_tenant_id_idx ON public.equipment_dvirs (tenant_id);
CREATE INDEX IF NOT EXISTS equipment_dvirs_unit_id_idx ON public.equipment_dvirs (unit_id, inspected_at DESC);
CREATE INDEX IF NOT EXISTS equipment_dvirs_tenant_status_idx ON public.equipment_dvirs (tenant_id, status);
CREATE INDEX IF NOT EXISTS equipment_dvirs_tenant_demo_idx ON public.equipment_dvirs (tenant_id) WHERE is_demo;

DROP TRIGGER IF EXISTS trg_equipment_dvirs_set_updated_at ON public.equipment_dvirs;
CREATE TRIGGER trg_equipment_dvirs_set_updated_at
  BEFORE UPDATE ON public.equipment_dvirs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Keep child rows on the same company as the parent unit.
CREATE OR REPLACE FUNCTION public.equipment_child_same_company()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  parent_tenant uuid;
BEGIN
  SELECT tenant_id INTO parent_tenant
  FROM public.equipment_units
  WHERE id = NEW.unit_id;

  IF parent_tenant IS NULL OR parent_tenant IS DISTINCT FROM NEW.tenant_id THEN
    RAISE EXCEPTION 'equipment records must belong to the same company as the unit'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_equipment_maintenance_logs_same_company ON public.equipment_maintenance_logs;
CREATE TRIGGER trg_equipment_maintenance_logs_same_company
  BEFORE INSERT OR UPDATE ON public.equipment_maintenance_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.equipment_child_same_company();

DROP TRIGGER IF EXISTS trg_equipment_pm_schedules_same_company ON public.equipment_pm_schedules;
CREATE TRIGGER trg_equipment_pm_schedules_same_company
  BEFORE INSERT OR UPDATE ON public.equipment_pm_schedules
  FOR EACH ROW
  EXECUTE FUNCTION public.equipment_child_same_company();

DROP TRIGGER IF EXISTS trg_equipment_dvirs_same_company ON public.equipment_dvirs;
CREATE TRIGGER trg_equipment_dvirs_same_company
  BEFORE INSERT OR UPDATE ON public.equipment_dvirs
  FOR EACH ROW
  EXECUTE FUNCTION public.equipment_child_same_company();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

ALTER TABLE public.equipment_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment_units FORCE ROW LEVEL SECURITY;
ALTER TABLE public.equipment_maintenance_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment_maintenance_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.equipment_pm_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment_pm_schedules FORCE ROW LEVEL SECURITY;
ALTER TABLE public.equipment_dvirs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment_dvirs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS equipment_units_select_member ON public.equipment_units;
CREATE POLICY equipment_units_select_member
  ON public.equipment_units FOR SELECT TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

DROP POLICY IF EXISTS equipment_units_write_office ON public.equipment_units;
CREATE POLICY equipment_units_write_office
  ON public.equipment_units FOR ALL TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS equipment_units_platform_admin ON public.equipment_units;
CREATE POLICY equipment_units_platform_admin
  ON public.equipment_units FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

DROP POLICY IF EXISTS equipment_maintenance_logs_select_member ON public.equipment_maintenance_logs;
CREATE POLICY equipment_maintenance_logs_select_member
  ON public.equipment_maintenance_logs FOR SELECT TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

DROP POLICY IF EXISTS equipment_maintenance_logs_insert_member ON public.equipment_maintenance_logs;
CREATE POLICY equipment_maintenance_logs_insert_member
  ON public.equipment_maintenance_logs FOR INSERT TO authenticated
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

DROP POLICY IF EXISTS equipment_maintenance_logs_update_member ON public.equipment_maintenance_logs;
CREATE POLICY equipment_maintenance_logs_update_member
  ON public.equipment_maintenance_logs FOR UPDATE TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

DROP POLICY IF EXISTS equipment_maintenance_logs_delete_office ON public.equipment_maintenance_logs;
CREATE POLICY equipment_maintenance_logs_delete_office
  ON public.equipment_maintenance_logs FOR DELETE TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS equipment_maintenance_logs_platform_admin ON public.equipment_maintenance_logs;
CREATE POLICY equipment_maintenance_logs_platform_admin
  ON public.equipment_maintenance_logs FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

DROP POLICY IF EXISTS equipment_pm_schedules_select_member ON public.equipment_pm_schedules;
CREATE POLICY equipment_pm_schedules_select_member
  ON public.equipment_pm_schedules FOR SELECT TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

DROP POLICY IF EXISTS equipment_pm_schedules_write_office ON public.equipment_pm_schedules;
CREATE POLICY equipment_pm_schedules_write_office
  ON public.equipment_pm_schedules FOR ALL TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS equipment_pm_schedules_platform_admin ON public.equipment_pm_schedules;
CREATE POLICY equipment_pm_schedules_platform_admin
  ON public.equipment_pm_schedules FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

DROP POLICY IF EXISTS equipment_dvirs_select_member ON public.equipment_dvirs;
CREATE POLICY equipment_dvirs_select_member
  ON public.equipment_dvirs FOR SELECT TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

DROP POLICY IF EXISTS equipment_dvirs_insert_member ON public.equipment_dvirs;
CREATE POLICY equipment_dvirs_insert_member
  ON public.equipment_dvirs FOR INSERT TO authenticated
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

DROP POLICY IF EXISTS equipment_dvirs_update_office ON public.equipment_dvirs;
CREATE POLICY equipment_dvirs_update_office
  ON public.equipment_dvirs FOR UPDATE TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS equipment_dvirs_delete_office ON public.equipment_dvirs;
CREATE POLICY equipment_dvirs_delete_office
  ON public.equipment_dvirs FOR DELETE TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS equipment_dvirs_platform_admin ON public.equipment_dvirs;
CREATE POLICY equipment_dvirs_platform_admin
  ON public.equipment_dvirs FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

REVOKE ALL ON TABLE public.equipment_units FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.equipment_maintenance_logs FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.equipment_pm_schedules FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.equipment_dvirs FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.equipment_units TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.equipment_maintenance_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.equipment_pm_schedules TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.equipment_dvirs TO authenticated;

REVOKE ALL ON FUNCTION public.equipment_child_same_company() FROM PUBLIC;

DO $$
BEGIN
  IF to_regproc('supabase_migrations.ensure_grant_on_service_role') IS NOT NULL THEN
    PERFORM supabase_migrations.ensure_grant_on_service_role('public.equipment_units');
    PERFORM supabase_migrations.ensure_grant_on_service_role('public.equipment_maintenance_logs');
    PERFORM supabase_migrations.ensure_grant_on_service_role('public.equipment_pm_schedules');
    PERFORM supabase_migrations.ensure_grant_on_service_role('public.equipment_dvirs');
  ELSE
    GRANT ALL ON TABLE public.equipment_units TO service_role;
    GRANT ALL ON TABLE public.equipment_maintenance_logs TO service_role;
    GRANT ALL ON TABLE public.equipment_pm_schedules TO service_role;
    GRANT ALL ON TABLE public.equipment_dvirs TO service_role;
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- Private Storage bucket for repair invoices
-- Object keys are <tenant_id>/equipment/<uuid>-file. The bucket is not public.
-- Skipped when storage.buckets or storage.objects is absent.
-- ---------------------------------------------------------------------------

DO $storage$
BEGIN
  IF to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL THEN
    RAISE NOTICE 'storage schema is not present; skipping equipment-invoices bucket policies';
    RETURN;
  END IF;

  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES (
    'equipment-invoices',
    'equipment-invoices',
    false,
    10485760,
    ARRAY['application/pdf', 'image/jpeg', 'image/png']::text[]
  )
  ON CONFLICT (id) DO UPDATE
    SET public = false,
        file_size_limit = EXCLUDED.file_size_limit,
        allowed_mime_types = EXCLUDED.allowed_mime_types;

  IF to_regproc('storage.allow_any_operation') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'equipment_invoices_storage_select'
    ) THEN
      EXECUTE $policy$
        CREATE POLICY equipment_invoices_storage_select
          ON storage.objects
          FOR SELECT
          TO authenticated
          USING (
            bucket_id = 'equipment-invoices'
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
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'equipment_invoices_storage_select'
    ) THEN
      EXECUTE $policy$
        CREATE POLICY equipment_invoices_storage_select
          ON storage.objects
          FOR SELECT
          TO authenticated
          USING (
            bucket_id = 'equipment-invoices'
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
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'equipment_invoices_storage_insert'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY equipment_invoices_storage_insert
        ON storage.objects
        FOR INSERT
        TO authenticated
        WITH CHECK (
          bucket_id = 'equipment-invoices'
          AND storage.extension(name) IN ('pdf', 'jpg', 'jpeg', 'png')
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
END
$storage$;

-- ---------------------------------------------------------------------------
-- Public API scopes
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  constraint_name text;
BEGIN
  IF to_regclass('public.api_keys') IS NULL THEN
    RETURN;
  END IF;

  SELECT con.conname INTO constraint_name
  FROM pg_catalog.pg_constraint AS con
  JOIN pg_catalog.pg_class AS rel ON rel.oid = con.conrelid
  JOIN pg_catalog.pg_namespace AS nsp ON nsp.oid = rel.relnamespace
  WHERE nsp.nspname = 'public'
    AND rel.relname = 'api_keys'
    AND con.contype = 'c'
    AND pg_catalog.pg_get_constraintdef(con.oid) ILIKE '%scopes%';

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.api_keys DROP CONSTRAINT %I', constraint_name);
  END IF;

  ALTER TABLE public.api_keys
    ADD CONSTRAINT api_keys_scopes_check CHECK (
      cardinality(scopes) BETWEEN 1 AND 10
      AND scopes <@ ARRAY[
        'loads:read',
        'loads:write',
        'documents:read',
        'documents:write',
        'costs:read',
        'costs:write',
        'settlements:read',
        'settlements:write',
        'equipment:read',
        'equipment:write'
      ]::text[]
    );
END
$$;
