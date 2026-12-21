-- Billing amounts stored on each load: when payment is due, what was invoiced, and what has been received.

ALTER TABLE public.loads
  ADD COLUMN IF NOT EXISTS payment_due date,
  ADD COLUMN IF NOT EXISTS invoice_amount_cents bigint,
  ADD COLUMN IF NOT EXISTS amount_received_cents bigint;

DO $loads_billing_checks$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint WHERE conname = 'loads_invoice_amount_cents_check'
  ) THEN
    ALTER TABLE public.loads
      ADD CONSTRAINT loads_invoice_amount_cents_check
      CHECK (invoice_amount_cents IS NULL OR invoice_amount_cents >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint WHERE conname = 'loads_amount_received_cents_check'
  ) THEN
    ALTER TABLE public.loads
      ADD CONSTRAINT loads_amount_received_cents_check
      CHECK (amount_received_cents IS NULL OR amount_received_cents >= 0);
  END IF;
END
$loads_billing_checks$;

COMMENT ON COLUMN public.loads.payment_due IS
  'Date payment is due for this load. Null until an invoice is created.';

COMMENT ON COLUMN public.loads.invoice_amount_cents IS
  'Invoiced amount in integer US cents. Null uses the load gross.';

COMMENT ON COLUMN public.loads.amount_received_cents IS
  'Amount received in integer US cents. Null until a settlement is imported.';
