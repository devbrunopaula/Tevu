-- Itemized Cost Per Mile calculator columns for Settings > Costs.
-- Additive and backward compatible: existing monthly ledger columns stay in place.
-- RLS policies on public.cost_profiles are unchanged (tenant-scoped, already enabled and forced).

ALTER TABLE public.cost_profiles
  ADD COLUMN IF NOT EXISTS subscriptions_monthly numeric(10, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS parking_storage_monthly numeric(10, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS accounting_office_monthly numeric(10, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS miscellaneous_fixed_monthly numeric(10, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS maintenance_repairs_monthly numeric(10, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tires_monthly numeric(10, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS def_oil_monthly numeric(10, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tolls_scales_monthly numeric(10, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS food_lodging_monthly numeric(10, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS truck_wash_supplies_monthly numeric(10, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS freight_related_monthly numeric(10, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS miscellaneous_variable_monthly numeric(10, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS monthly_gallons numeric(12, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fuel_price_locked boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS fuel_mpg_locked boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS monthly_gallons_locked boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS break_even_per_mile numeric(8, 4),
  ADD COLUMN IF NOT EXISTS target_rate_per_mile numeric(8, 4);

UPDATE public.cost_profiles
SET
  subscriptions_monthly = CASE WHEN COALESCE(subscriptions_monthly, 0) = 0 THEN COALESCE(eld_software_monthly, 0) ELSE subscriptions_monthly END,
  food_lodging_monthly = CASE WHEN COALESCE(food_lodging_monthly, 0) = 0 THEN COALESCE(food_monthly, 0) ELSE food_lodging_monthly END,
  freight_related_monthly = CASE WHEN COALESCE(freight_related_monthly, 0) = 0 THEN COALESCE(freight_costs_monthly, 0) ELSE freight_related_monthly END,
  maintenance_repairs_monthly = CASE WHEN COALESCE(maintenance_repairs_monthly, 0) = 0 THEN COALESCE(maintenance_tires_monthly, 0) ELSE maintenance_repairs_monthly END,
  miscellaneous_variable_monthly = CASE WHEN COALESCE(miscellaneous_variable_monthly, 0) = 0 THEN COALESCE(misc_variable_monthly, 0) ELSE miscellaneous_variable_monthly END,
  monthly_gallons = CASE
    WHEN COALESCE(monthly_gallons, 0) = 0 AND COALESCE(fuel_mpg, 0) > 0 AND COALESCE(monthly_miles, 0) > 0
      THEN ROUND((monthly_miles / fuel_mpg)::numeric, 2)
    ELSE monthly_gallons
  END,
  fuel_price_locked = COALESCE(fuel_price_locked, true),
  fuel_mpg_locked = COALESCE(fuel_mpg_locked, true),
  monthly_gallons_locked = COALESCE(monthly_gallons_locked, true);

COMMENT ON COLUMN public.cost_profiles.fuel_price_locked IS 'When true, diesel price follows the EIA U.S. average.';
COMMENT ON COLUMN public.cost_profiles.fuel_mpg_locked IS 'When true, fuel economy follows Fuel and IFTA when those figures exist.';
COMMENT ON COLUMN public.cost_profiles.monthly_gallons_locked IS 'When true, monthly gallons are monthly miles divided by fuel economy.';
COMMENT ON COLUMN public.cost_profiles.break_even_per_mile IS 'Saved break-even cost per mile used by Profit Map and dashboard KPIs.';
COMMENT ON COLUMN public.cost_profiles.target_rate_per_mile IS 'Saved target rate per mile at the configured profit margin.';
