-- Monthly P&L ledger inputs for Settings > Costs (Two-Pane Live Calculator).
-- These columns already exist on the Tevu Dev database (added outside migrations);
-- this file records them in version control so fresh environments match.
-- RLS policies on public.cost_profiles are unchanged (tenant-scoped, already enabled and forced).

ALTER TABLE public.cost_profiles
  ADD COLUMN IF NOT EXISTS monthly_miles numeric(10, 2) DEFAULT 10000,
  ADD COLUMN IF NOT EXISTS license_plates_monthly numeric(10, 2) DEFAULT 154,
  ADD COLUMN IF NOT EXISTS permits_prepass_monthly numeric(10, 2) DEFAULT 25,
  ADD COLUMN IF NOT EXISTS fuel_monthly numeric(10, 2) DEFAULT 2908,
  ADD COLUMN IF NOT EXISTS food_monthly numeric(10, 2) DEFAULT 350,
  ADD COLUMN IF NOT EXISTS freight_costs_monthly numeric(10, 2) DEFAULT 2000,
  ADD COLUMN IF NOT EXISTS maintenance_tires_monthly numeric(10, 2) DEFAULT 628,
  ADD COLUMN IF NOT EXISTS misc_variable_monthly numeric(10, 2) DEFAULT 200;
