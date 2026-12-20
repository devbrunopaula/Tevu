-- Tenant isolation for inbound email tables.
--
-- Apply auth stub, tenant migrations, loads migrations, and
-- 20261231120000_mailgun_inbound_email.sql before this script.

BEGIN;

SET LOCAL search_path TO public, auth;

CREATE FUNCTION public._dashve_test_expect(label text, actual bigint, expected bigint)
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
  ('00000000-0000-4000-8000-0000000000a1', 'owner-a@dashve.test'),
  ('00000000-0000-4000-8000-0000000000a3', 'dispatcher-a@dashve.test'),
  ('00000000-0000-4000-8000-0000000000a4', 'owner-b@dashve.test');

INSERT INTO public.tenants (id, name, slug) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'Tenant A Freight', 'tenant-a'),
  ('00000000-0000-4000-8000-0000000000b2', 'Tenant B Freight', 'tenant-b');

INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a3', 'dispatcher', 'active'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a4', 'tenant_owner', 'active');

UPDATE public.tenant_inbound_addresses
SET token = 'aaaaaaaaaaaaaaaaaaaaaaaa'
WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'
  AND purpose = 'rate_confirmations'
  AND active = true;

UPDATE public.tenant_inbound_addresses
SET token = 'bbbbbbbbbbbbbbbbbbbbbbbb'
WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'
  AND purpose = 'rate_confirmations'
  AND active = true;

INSERT INTO public.inbound_email_events (
  tenant_id,
  mailgun_signature_token,
  recipient,
  status
) VALUES (
  '00000000-0000-4000-8000-0000000000b1',
  'event-token-a',
  'loads-aaaaaaaaaaaaaaaaaaaaaaaa@in.tevu.app',
  'processed'
);

SELECT public._dashve_test_expect(
  'tenant_inbound_addresses forces row level security',
  (SELECT count(*) FROM pg_catalog.pg_class AS relation JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace WHERE namespace.nspname = 'public' AND relation.relname = 'tenant_inbound_addresses' AND relation.relrowsecurity AND relation.relforcerowsecurity),
  1
);

SELECT public._dashve_test_expect(
  'inbound_email_events forces row level security',
  (SELECT count(*) FROM pg_catalog.pg_class AS relation JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace WHERE namespace.nspname = 'public' AND relation.relname = 'inbound_email_events' AND relation.relrowsecurity AND relation.relforcerowsecurity),
  1
);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect(
  'owner A reads tenant A inbound address',
  (SELECT count(*)::bigint FROM public.tenant_inbound_addresses WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'),
  1
);

SELECT public._dashve_test_expect(
  'owner A cannot read tenant B inbound address',
  (SELECT count(*)::bigint FROM public.tenant_inbound_addresses WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'),
  0
);

SELECT public._dashve_test_expect(
  'owner A reads tenant A inbound events',
  (SELECT count(*)::bigint FROM public.inbound_email_events WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'),
  1
);

SELECT public._dashve_test_expect(
  'owner A cannot read tenant B inbound events',
  (SELECT count(*)::bigint FROM public.inbound_email_events WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'),
  0
);

RESET ROLE;

ROLLBACK;