-- Tenant isolation for QuickBooks Online tables.
-- Apply auth stub, tenants, user access, loads, public API, equipment, GPS, fuel,
-- integrations marketplace, and 20271230120000_quickbooks_online.sql first.

BEGIN;

CREATE FUNCTION public._quickbooks_test_expect(label text, actual bigint, expected bigint)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  IF actual IS DISTINCT FROM expected THEN
    RAISE EXCEPTION '%: expected %, got %', label, expected, actual;
  END IF;
END;
$$;

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-4000-8000-0000000000a1', 'owner-a@tevu.test'),
  ('00000000-0000-4000-8000-0000000000a4', 'owner-b@tevu.test'),
  ('00000000-0000-4000-8000-0000000000a5', 'owner-c@tevu.test');

INSERT INTO public.tenants (id, name, slug, plan_tier, operating_mode) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'Company A Freight', 'company-a-qbo', 'fleet', 'own_authority'),
  ('00000000-0000-4000-8000-0000000000b2', 'Company B Freight', 'company-b-qbo', 'enterprise', 'own_authority'),
  ('00000000-0000-4000-8000-0000000000b3', 'Company C Freight', 'company-c-qbo', 'solo', 'leased_on');

INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a4', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b3', '00000000-0000-4000-8000-0000000000a5', 'tenant_owner', 'active');

INSERT INTO public.tenant_integrations (
  id, tenant_id, provider, status, external_company_id, external_company_name, scopes
) VALUES
  ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000b1', 'quickbooks', 'connected', 'realm-a', 'Company A Books', ARRAY['com.intuit.quickbooks.accounting']::text[]),
  ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000b2', 'quickbooks', 'connected', 'realm-b', 'Company B Books', ARRAY['com.intuit.quickbooks.accounting']::text[]),
  ('00000000-0000-4000-8000-0000000000c3', '00000000-0000-4000-8000-0000000000b3', 'quickbooks', 'connected', 'realm-c', 'Company C Books', ARRAY['com.intuit.quickbooks.accounting']::text[]);

INSERT INTO public.quickbooks_entity_links (tenant_id, kind, tevu_id, qbo_id, sync_token) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'invoice', 'load-a', '11', '0'),
  ('00000000-0000-4000-8000-0000000000b2', 'invoice', 'load-b', '22', '0');

INSERT INTO public.quickbooks_accounts (tenant_id, qbo_id, name, account_type) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '1', 'Freight Income', 'Income'),
  ('00000000-0000-4000-8000-0000000000b2', '2', 'Freight Income', 'Income');

INSERT INTO public.quickbooks_sync_errors (tenant_id, integration_id, feed, entity_kind, tevu_id, label, qbo_error, status) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c1', 'customers_invoices', 'invoice', 'load-a', 'Invoice A', 'Duplicate Document Number', 'open'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000c2', 'customers_invoices', 'invoice', 'load-b', 'Invoice B', 'Duplicate Document Number', 'open');

INSERT INTO public.quickbooks_sync_history (tenant_id, item_label, direction, result, amount_cents, feed) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'Invoice A', 'to_quickbooks', 'synced', 10000, 'customers_invoices'),
  ('00000000-0000-4000-8000-0000000000b2', 'Invoice B', 'to_quickbooks', 'synced', 20000, 'customers_invoices');

SELECT public._quickbooks_test_expect(
  'quickbooks tables force row level security',
  (SELECT count(*) FROM pg_catalog.pg_class AS relation
     JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relname IN ('quickbooks_entity_links', 'quickbooks_accounts', 'quickbooks_sync_errors', 'quickbooks_sync_history')
      AND relation.relrowsecurity
      AND relation.relforcerowsecurity),
  4
);

SET ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);

SELECT public._quickbooks_test_expect('owner A sees company A QuickBooks connection', (SELECT count(*) FROM public.tenant_integrations WHERE provider = 'quickbooks'), 1);
SELECT public._quickbooks_test_expect('owner A sees company A invoice links', (SELECT count(*) FROM public.quickbooks_entity_links), 1);
SELECT public._quickbooks_test_expect('owner A cannot see company B invoice links', (SELECT count(*) FROM public.quickbooks_entity_links WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'), 0);
SELECT public._quickbooks_test_expect('owner A sees company A accounts', (SELECT count(*) FROM public.quickbooks_accounts), 1);
SELECT public._quickbooks_test_expect('owner A sees company A errors', (SELECT count(*) FROM public.quickbooks_sync_errors), 1);
SELECT public._quickbooks_test_expect('owner A sees company A history', (SELECT count(*) FROM public.quickbooks_sync_history), 1);

DO $$
BEGIN
  BEGIN
    INSERT INTO public.quickbooks_entity_links (tenant_id, kind, tevu_id, qbo_id)
    VALUES ('00000000-0000-4000-8000-0000000000b2', 'invoice', 'stolen', '99');
    RAISE EXCEPTION 'owner A inserted a company B QuickBooks link';
  EXCEPTION
    WHEN insufficient_privilege OR check_violation THEN
      NULL;
  END;
END;
$$;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SELECT public._quickbooks_test_expect('owner B sees only company B QuickBooks rows', (SELECT count(*) FROM public.quickbooks_entity_links), 1);
SELECT public._quickbooks_test_expect('owner B cannot read company A errors', (SELECT count(*) FROM public.quickbooks_sync_errors WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'), 0);

UPDATE public.quickbooks_sync_errors SET status = 'marked_synced' WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1';
SELECT public._quickbooks_test_expect(
  'owner B cannot mark company A errors synced',
  (SELECT count(*) FROM public.quickbooks_sync_errors WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1' AND status = 'marked_synced'),
  0
);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a5', 'role', 'authenticated')::text, true);
SELECT public._quickbooks_test_expect('leased-on owner can see QuickBooks connection', (SELECT count(*) FROM public.tenant_integrations WHERE provider = 'quickbooks'), 1);

RESET ROLE;
COMMIT;
