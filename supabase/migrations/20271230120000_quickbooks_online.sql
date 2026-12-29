-- QuickBooks Online: entity links, cached chart of accounts, error queue,
-- sync history rows, and invoice payment status pulled back from QBO.
-- Idempotent. Apply on Dev only. Never apply to production from this repo.

GRANT SELECT (feed_status, sync_cursors) ON TABLE public.tenant_integrations TO authenticated;

ALTER TABLE public.loads
  ADD COLUMN IF NOT EXISTS invoice_payment_status text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint WHERE conname = 'loads_invoice_payment_status_check'
  ) THEN
    ALTER TABLE public.loads
      ADD CONSTRAINT loads_invoice_payment_status_check
      CHECK (
        invoice_payment_status IS NULL
        OR invoice_payment_status IN ('unpaid', 'partially_paid', 'paid', 'overdue')
      );
  END IF;
END
$$;

COMMENT ON COLUMN public.loads.invoice_payment_status IS
  'Invoice payment status pulled back from QuickBooks: unpaid, partially_paid, paid, or overdue.';

-- ---------------------------------------------------------------------------
-- Entity links (idempotent QBO ids + SyncToken)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.quickbooks_entity_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('customer', 'invoice', 'payment', 'purchase', 'bill', 'vendor', 'class', 'attachable', 'account', 'item', 'deposit')),
  tevu_id text NOT NULL CHECK (char_length(btrim(tevu_id)) BETWEEN 1 AND 80),
  qbo_id text NOT NULL CHECK (char_length(btrim(qbo_id)) BETWEEN 1 AND 40),
  sync_token text CHECK (sync_token IS NULL OR char_length(sync_token) <= 20),
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (tenant_id, kind, tevu_id)
);

COMMENT ON TABLE public.quickbooks_entity_links IS
  'Maps a Tevu record to a QuickBooks Online id and SyncToken. Isolated by tenant_id.';

CREATE INDEX IF NOT EXISTS quickbooks_entity_links_tenant_kind_idx
  ON public.quickbooks_entity_links (tenant_id, kind);
CREATE INDEX IF NOT EXISTS quickbooks_entity_links_qbo_idx
  ON public.quickbooks_entity_links (tenant_id, kind, qbo_id);

DROP TRIGGER IF EXISTS trg_quickbooks_entity_links_set_updated_at ON public.quickbooks_entity_links;
CREATE TRIGGER trg_quickbooks_entity_links_set_updated_at
  BEFORE UPDATE ON public.quickbooks_entity_links
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.quickbooks_entity_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quickbooks_entity_links FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS quickbooks_entity_links_select_office ON public.quickbooks_entity_links;
CREATE POLICY quickbooks_entity_links_select_office
  ON public.quickbooks_entity_links FOR SELECT TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS quickbooks_entity_links_write_owner ON public.quickbooks_entity_links;
CREATE POLICY quickbooks_entity_links_write_owner
  ON public.quickbooks_entity_links FOR ALL TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']));

DROP POLICY IF EXISTS quickbooks_entity_links_platform_admin ON public.quickbooks_entity_links;
CREATE POLICY quickbooks_entity_links_platform_admin
  ON public.quickbooks_entity_links FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

REVOKE ALL ON TABLE public.quickbooks_entity_links FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.quickbooks_entity_links TO authenticated;
GRANT ALL ON TABLE public.quickbooks_entity_links TO service_role;

-- ---------------------------------------------------------------------------
-- Cached chart of accounts
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.quickbooks_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  qbo_id text NOT NULL CHECK (char_length(btrim(qbo_id)) BETWEEN 1 AND 40),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),
  account_type text CHECK (account_type IS NULL OR char_length(account_type) <= 80),
  account_sub_type text CHECK (account_sub_type IS NULL OR char_length(account_sub_type) <= 80),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (tenant_id, qbo_id)
);

COMMENT ON TABLE public.quickbooks_accounts IS
  'Chart of accounts read from QuickBooks Online for account mapping dropdowns.';

CREATE INDEX IF NOT EXISTS quickbooks_accounts_tenant_idx ON public.quickbooks_accounts (tenant_id, name);

DROP TRIGGER IF EXISTS trg_quickbooks_accounts_set_updated_at ON public.quickbooks_accounts;
CREATE TRIGGER trg_quickbooks_accounts_set_updated_at
  BEFORE UPDATE ON public.quickbooks_accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.quickbooks_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quickbooks_accounts FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS quickbooks_accounts_select_office ON public.quickbooks_accounts;
CREATE POLICY quickbooks_accounts_select_office
  ON public.quickbooks_accounts FOR SELECT TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS quickbooks_accounts_write_owner ON public.quickbooks_accounts;
CREATE POLICY quickbooks_accounts_write_owner
  ON public.quickbooks_accounts FOR ALL TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']));

DROP POLICY IF EXISTS quickbooks_accounts_platform_admin ON public.quickbooks_accounts;
CREATE POLICY quickbooks_accounts_platform_admin
  ON public.quickbooks_accounts FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

REVOKE ALL ON TABLE public.quickbooks_accounts FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.quickbooks_accounts TO authenticated;
GRANT ALL ON TABLE public.quickbooks_accounts TO service_role;

-- ---------------------------------------------------------------------------
-- Error queue
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.quickbooks_sync_errors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  integration_id uuid REFERENCES public.tenant_integrations (id) ON DELETE SET NULL,
  feed text NOT NULL CHECK (char_length(feed) BETWEEN 1 AND 40),
  entity_kind text NOT NULL CHECK (char_length(entity_kind) BETWEEN 1 AND 40),
  tevu_id text CHECK (tevu_id IS NULL OR char_length(tevu_id) <= 80),
  label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 200),
  qbo_error text NOT NULL CHECK (char_length(qbo_error) <= 2000),
  hint text CHECK (hint IS NULL OR char_length(hint) <= 400),
  amount_cents bigint,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'retried', 'marked_synced')),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.quickbooks_sync_errors IS
  'Failed QuickBooks pushes. Office staff retry or mark as synced. Isolated by tenant_id.';

CREATE INDEX IF NOT EXISTS quickbooks_sync_errors_tenant_status_idx
  ON public.quickbooks_sync_errors (tenant_id, status, created_at DESC);

DROP TRIGGER IF EXISTS trg_quickbooks_sync_errors_set_updated_at ON public.quickbooks_sync_errors;
CREATE TRIGGER trg_quickbooks_sync_errors_set_updated_at
  BEFORE UPDATE ON public.quickbooks_sync_errors
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.quickbooks_sync_errors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quickbooks_sync_errors FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS quickbooks_sync_errors_select_office ON public.quickbooks_sync_errors;
CREATE POLICY quickbooks_sync_errors_select_office
  ON public.quickbooks_sync_errors FOR SELECT TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS quickbooks_sync_errors_write_owner ON public.quickbooks_sync_errors;
CREATE POLICY quickbooks_sync_errors_write_owner
  ON public.quickbooks_sync_errors FOR ALL TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']));

DROP POLICY IF EXISTS quickbooks_sync_errors_platform_admin ON public.quickbooks_sync_errors;
CREATE POLICY quickbooks_sync_errors_platform_admin
  ON public.quickbooks_sync_errors FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

REVOKE ALL ON TABLE public.quickbooks_sync_errors FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.quickbooks_sync_errors TO authenticated;
GRANT ALL ON TABLE public.quickbooks_sync_errors TO service_role;

-- ---------------------------------------------------------------------------
-- Per-item sync history
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.quickbooks_sync_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  occurred_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  item_label text NOT NULL CHECK (char_length(btrim(item_label)) BETWEEN 1 AND 200),
  direction text NOT NULL CHECK (direction IN ('to_quickbooks', 'from_quickbooks')),
  result text NOT NULL CHECK (result IN ('synced', 'paid', 'partially_paid', 'overdue', 'needs_attention', 'waiting_for_data')),
  amount_cents bigint,
  feed text CHECK (feed IS NULL OR char_length(feed) <= 40)
);

COMMENT ON TABLE public.quickbooks_sync_history IS
  'Recent QuickBooks sync rows for the Configuration history table. Isolated by tenant_id.';

CREATE INDEX IF NOT EXISTS quickbooks_sync_history_tenant_idx
  ON public.quickbooks_sync_history (tenant_id, occurred_at DESC);

ALTER TABLE public.quickbooks_sync_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quickbooks_sync_history FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS quickbooks_sync_history_select_office ON public.quickbooks_sync_history;
CREATE POLICY quickbooks_sync_history_select_office
  ON public.quickbooks_sync_history FOR SELECT TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

DROP POLICY IF EXISTS quickbooks_sync_history_write_owner ON public.quickbooks_sync_history;
CREATE POLICY quickbooks_sync_history_write_owner
  ON public.quickbooks_sync_history FOR ALL TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']));

DROP POLICY IF EXISTS quickbooks_sync_history_platform_admin ON public.quickbooks_sync_history;
CREATE POLICY quickbooks_sync_history_platform_admin
  ON public.quickbooks_sync_history FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

REVOKE ALL ON TABLE public.quickbooks_sync_history FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.quickbooks_sync_history TO authenticated;
GRANT ALL ON TABLE public.quickbooks_sync_history TO service_role;
