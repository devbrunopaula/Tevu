-- Receipt and station metadata for truck-stop fuel card imports (diesel, DEF, etc.).
-- No truck_id FK: fleet vehicles live on tenant_truck_setup only until a public.trucks table exists.

ALTER TABLE public.fuel_purchases
  ADD COLUMN IF NOT EXISTS vehicle_external_id text
    CHECK (vehicle_external_id IS NULL OR char_length(vehicle_external_id) <= 64);

ALTER TABLE public.fuel_purchases
  ADD COLUMN IF NOT EXISTS receipt_number text
    CHECK (receipt_number IS NULL OR char_length(receipt_number) <= 80);

ALTER TABLE public.fuel_purchases
  ADD COLUMN IF NOT EXISTS invoice_number text
    CHECK (invoice_number IS NULL OR char_length(invoice_number) <= 80);

ALTER TABLE public.fuel_purchases
  ADD COLUMN IF NOT EXISTS auth_code text
    CHECK (auth_code IS NULL OR char_length(auth_code) <= 64);

ALTER TABLE public.fuel_purchases
  ADD COLUMN IF NOT EXISTS pump_price_per_gallon numeric(8, 4)
    CHECK (pump_price_per_gallon IS NULL OR pump_price_per_gallon > 0);

ALTER TABLE public.fuel_purchases
  ADD COLUMN IF NOT EXISTS carrier_discount_price_per_gallon numeric(8, 4)
    CHECK (carrier_discount_price_per_gallon IS NULL OR carrier_discount_price_per_gallon > 0);

ALTER TABLE public.fuel_purchases
  ADD COLUMN IF NOT EXISTS discount_cents bigint
    CHECK (discount_cents IS NULL OR discount_cents >= 0);

ALTER TABLE public.fuel_purchases
  ADD COLUMN IF NOT EXISTS payment_method text
    CHECK (payment_method IS NULL OR char_length(payment_method) <= 40);

ALTER TABLE public.fuel_purchases
  ADD COLUMN IF NOT EXISTS station_city text
    CHECK (station_city IS NULL OR char_length(station_city) <= 100);

ALTER TABLE public.fuel_purchases
  ADD COLUMN IF NOT EXISTS station_address text
    CHECK (station_address IS NULL OR char_length(station_address) <= 200);

ALTER TABLE public.fuel_purchases
  ADD COLUMN IF NOT EXISTS receipt_storage_path text
    CHECK (receipt_storage_path IS NULL OR char_length(receipt_storage_path) <= 500);

ALTER TABLE public.fuel_purchases
  ADD COLUMN IF NOT EXISTS odometer integer
    CHECK (odometer IS NULL OR odometer >= 0);

COMMENT ON COLUMN public.fuel_purchases.vehicle_external_id IS
  'External fleet card or telematics vehicle identifier from the fuel receipt (not necessarily a Tevu truck row).';
COMMENT ON COLUMN public.fuel_purchases.receipt_number IS
  'Station receipt number; ties diesel and DEF lines from the same stop when re-importing.';
COMMENT ON COLUMN public.fuel_purchases.invoice_number IS
  'Fleet card or merchant invoice number printed on the receipt.';
COMMENT ON COLUMN public.fuel_purchases.auth_code IS
  'Card authorization code from the receipt.';
COMMENT ON COLUMN public.fuel_purchases.pump_price_per_gallon IS
  'Retail pump price per gallon before fleet discounts, as printed on the receipt.';
COMMENT ON COLUMN public.fuel_purchases.carrier_discount_price_per_gallon IS
  'Net price per gallon paid after the carrier fuel program discount is applied.';
COMMENT ON COLUMN public.fuel_purchases.discount_cents IS
  'Optional total line discount in integer US cents from the receipt.';
COMMENT ON COLUMN public.fuel_purchases.payment_method IS
  'Payment or card program label from the receipt (e.g. fleet fuel card brand).';
COMMENT ON COLUMN public.fuel_purchases.station_city IS
  'City of the fuel stop from the receipt address block.';
COMMENT ON COLUMN public.fuel_purchases.station_address IS
  'Street address of the fuel stop from the receipt.';
COMMENT ON COLUMN public.fuel_purchases.receipt_storage_path IS
  'Tenant-scoped object path in Supabase Storage for the uploaded receipt PDF.';
COMMENT ON COLUMN public.fuel_purchases.odometer IS
  'Optional odometer reading in miles at time of purchase.';

CREATE UNIQUE INDEX IF NOT EXISTS fuel_purchases_tenant_receipt_dedup_idx
  ON public.fuel_purchases (tenant_id, receipt_number, fuel_type)
  WHERE receipt_number IS NOT NULL;