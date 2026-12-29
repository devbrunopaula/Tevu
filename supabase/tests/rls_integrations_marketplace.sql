-- Tenant isolation for Integrations Marketplace tables.
-- Apply auth stub, tenants, user access, public API, equipment, GPS, fuel,
-- and 20271228120000_integrations_marketplace.sql first.

BEGIN;

CREATE FUNCTION public._integrations_test_expect(label text, actual bigint, expected bigint)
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
  ('00000000-0000-4000-8000-0000000000a2', 'dispatcher-a@tevu.test'),
  ('00000000-0000-4000-8000-0000000000a3', 'driver-a@tevu.test'),
  ('00000000-0000-4000-8000-0000000000a4', 'owner-b@tevu.test'),
  ('00000000-0000-4000-8000-0000000000a5', 'owner-c@tevu.test');

INSERT INTO public.tenants (id, name, slug, plan_tier, operating_mode) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'Company A Freight', 'company-a-integrations', 'fleet', 'own_authority'),
  ('00000000-0000-4000-8000-0000000000b2', 'Company B Freight', 'company-b-integrations', 'enterprise', 'own_authority'),
  ('00000000-0000-4000-8000-0000000000b3', 'Company C Freight', 'company-c-integrations', 'solo', 'leased_on');

INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a2', 'dispatcher', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a3', 'driver', 'active'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a4', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b3', '00000000-0000-4000-8000-0000000000a5', 'tenant_owner', 'active');

INSERT INTO public.tenant_integrations (
  id, tenant_id, provider, status, external_company_name, scopes,
  access_token_encrypted, refresh_token_encrypted
) VALUES
  (
    '00000000-0000-4000-8000-0000000000c1',
    '00000000-0000-4000-8000-0000000000b1',
    'motive',
    'connected',
    'Company A Motive',
    ARRAY['vehicles.read']::text[],
    'v1.secret-a',
    'v1.refresh-a'
  ),
  (
    '00000000-0000-4000-8000-0000000000c2',
    '00000000-0000-4000-8000-0000000000b2',
    'motive',
    'connected',
    'Company B Motive',
    ARRAY['vehicles.read']::text[],
    'v1.secret-b',
    'v1.refresh-b'
  ),
  (
    '00000000-0000-4000-8000-0000000000c3',
    '00000000-0000-4000-8000-0000000000b3',
    'motive',
    'connected',
    'Company C Motive',
    ARRAY['vehicles.read']::text[],
    'v1.secret-c',
    'v1.refresh-c'
  );

INSERT INTO public.integration_sync_logs (
  id, tenant_id, integration_id, provider, feed, status, records_upserted
) VALUES
  (
    '00000000-0000-4000-8000-0000000000d1',
    '00000000-0000-4000-8000-0000000000b1',
    '00000000-0000-4000-8000-0000000000c1',
    'motive',
    'vehicles',
    'success',
    3
  ),
  (
    '00000000-0000-4000-8000-0000000000d2',
    '00000000-0000-4000-8000-0000000000b2',
    '00000000-0000-4000-8000-0000000000c2',
    'motive',
    'vehicles',
    'success',
    9
  );

SELECT public._integrations_test_expect(
  'integration tables force row level security',
  (SELECT count(*) FROM pg_catalog.pg_class AS relation
     JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relname IN ('tenant_integrations', 'integration_sync_logs', 'integration_sync_staging', 'ifta_state_mileage')
      AND relation.relrowsecurity
      AND relation.relforcerowsecurity),
  4
);

SET ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);

SELECT public._integrations_test_expect(
  'owner A sees company A motive connection',
  (SELECT count(*) FROM public.tenant_integrations WHERE provider = 'motive'),
  1
);
SELECT public._integrations_test_expect(
  'owner A cannot see company B connection',
  (SELECT count(*) FROM public.tenant_integrations WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'),
  0
);
SELECT public._integrations_test_expect(
  'owner A sees company A sync logs',
  (SELECT count(*) FROM public.integration_sync_logs),
  1
);

DO $$
BEGIN
  BEGIN
    PERFORM access_token_encrypted FROM public.tenant_integrations;
    RAISE EXCEPTION 'authenticated selected access_token_encrypted';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;
END;
$$;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SELECT public._integrations_test_expect(
  'dispatcher A can view company A connection status',
  (SELECT count(*) FROM public.tenant_integrations),
  1
);

DO $$
BEGIN
  BEGIN
    UPDATE public.tenant_integrations SET status = 'disconnected' WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1';
    IF FOUND THEN
      RAISE EXCEPTION 'dispatcher updated a connection';
    END IF;
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;
END;
$$;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a3', 'role', 'authenticated')::text, true);
SELECT public._integrations_test_expect('driver A cannot see connections', (SELECT count(*) FROM public.tenant_integrations), 0);
SELECT public._integrations_test_expect('driver A cannot see sync logs', (SELECT count(*) FROM public.integration_sync_logs), 0);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SELECT public._integrations_test_expect('owner B sees only company B connections', (SELECT count(*) FROM public.tenant_integrations), 1);
SELECT public._integrations_test_expect(
  'owner B cannot read company A connections',
  (SELECT count(*) FROM public.tenant_integrations WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'),
  0
);
SELECT public._integrations_test_expect(
  'owner B cannot read company A sync logs',
  (SELECT count(*) FROM public.integration_sync_logs WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'),
  0
);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a5', 'role', 'authenticated')::text, true);
SELECT public._integrations_test_expect(
  'leased-on owner cannot see ELD connections',
  (SELECT count(*) FROM public.tenant_integrations),
  0
);

RESET ROLE;
