-- Allow factoring advances to be stored as QuickBooks deposits.
-- Idempotent. Apply on Dev only.

ALTER TABLE public.quickbooks_entity_links
  DROP CONSTRAINT IF EXISTS quickbooks_entity_links_kind_check;

ALTER TABLE public.quickbooks_entity_links
  ADD CONSTRAINT quickbooks_entity_links_kind_check
  CHECK (kind IN ('customer', 'invoice', 'payment', 'purchase', 'bill', 'vendor', 'class', 'attachable', 'account', 'item', 'deposit'));
