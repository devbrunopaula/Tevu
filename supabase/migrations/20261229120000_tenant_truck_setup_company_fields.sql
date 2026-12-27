-- Extend tenant_truck_setup for first-visit Quick Setup (company, truck, trailer).
-- Idempotent column adds; RLS unchanged (tenant_id scoped).

ALTER TABLE public.tenant_truck_setup
  ADD COLUMN IF NOT EXISTS company_address text,
  ADD COLUMN IF NOT EXISTS city text,
  ADD COLUMN IF NOT EXISTS base_state text,
  ADD COLUMN IF NOT EXISTS zip_code text,
  ADD COLUMN IF NOT EXISTS mc_number text,
  ADD COLUMN IF NOT EXISTS usdot_number text,
  ADD COLUMN IF NOT EXISTS truck_unit_number text,
  ADD COLUMN IF NOT EXISTS trailer_mode text DEFAULT 'company_pool',
  ADD COLUMN IF NOT EXISTS trailer_number text;

ALTER TABLE public.tenant_truck_setup
  DROP CONSTRAINT IF EXISTS tenant_truck_setup_trailer_mode_check;

ALTER TABLE public.tenant_truck_setup
  ADD CONSTRAINT tenant_truck_setup_trailer_mode_check
  CHECK (trailer_mode IS NULL OR trailer_mode IN ('company_pool', 'own'));

COMMENT ON COLUMN public.tenant_truck_setup.company_address IS 'Company street address from Quick Setup.';
COMMENT ON COLUMN public.tenant_truck_setup.base_state IS 'Home base US state (full name).';
COMMENT ON COLUMN public.tenant_truck_setup.trailer_mode IS 'company_pool or own trailer for revenue setup.';
COMMENT ON COLUMN public.tenant_truck_setup.truck_unit_number IS 'Truck or unit number for the owner operator setup.';