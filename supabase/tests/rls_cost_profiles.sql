-- Cost profile tenant isolation.

BEGIN;

SET LOCAL search_path TO public, auth, storage;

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

CREATE FUNCTION public._dashve_test_expect_text(label text, actual text, expected text)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  IF actual IS DISTINCT FROM expected THEN
    RAISE EXCEPTION '%: expected "%", got "%"', label, expected, actual;
  END IF;
END;
$$;

SELECT public._dashve_test_expect(
  'cost_profiles enforces rls',
  (SELECT count(*)
   FROM pg_catalog.pg_class AS relation
   JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
   WHERE namespace.nspname = 'public'
     AND relation.relname = 'cost_profiles'
     AND relation.relrowsecurity
     AND relation.relforcerowsecurity),
  1
);

INSERT INTO public.tenants (id, name, slug)
VALUES
  ('00000000-0000-4000-8000-0000000000a1', 'Tenant A', 'tenant-a-costs'),
  ('00000000-0000-4000-8000-0000000000b2', 'Tenant B', 'tenant-b-costs');

INSERT INTO auth.users (id, email)
VALUES
  ('00000000-0000-4000-8000-000000000101', 'owner-a@example.com'),
  ('00000000-0000-4000-8000-000000000102', 'owner-b@example.com');

INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status)
VALUES
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-000000000101', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-000000000102', 'tenant_owner', 'active');

INSERT INTO public.cost_profiles (tenant_id, mode, fuel_price_per_gallon, solo_all_other_per_mile)
VALUES
  ('00000000-0000-4000-8000-0000000000a1', 'solo', 3.5, 1.1),
  ('00000000-0000-4000-8000-0000000000b2', 'solo', 4.2, 1.4);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-000000000101', 'role', 'authenticated')::text, true);
SET LOCAL role authenticated;

SELECT public._dashve_test_expect(
  'tenant a owner reads only tenant a cost profile',
  (SELECT count(*)::bigint FROM public.cost_profiles),
  1
);

SELECT public._dashve_test_expect(
  'tenant a owner sees tenant a fuel price',
  (SELECT round(fuel_price_per_gallon::numeric, 2) * 100 FROM public.cost_profiles LIMIT 1)::bigint,
  350
);

UPDATE public.cost_profiles SET fuel_price_per_gallon = 9.99, subscriptions_monthly = 175, fuel_price_locked = false WHERE tenant_id = '00000000-0000-4000-8000-0000000000a1';

SELECT public._dashve_test_expect(
  'tenant a owner can update own profile',
  (SELECT round(fuel_price_per_gallon::numeric, 2) * 100 FROM public.cost_profiles WHERE tenant_id = '00000000-0000-4000-8000-0000000000a1')::bigint,
  999
);

SELECT public._dashve_test_expect(
  'tenant a owner cannot update tenant b profile row count',
  (SELECT count(*)::bigint FROM public.cost_profiles WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2' AND fuel_price_per_gallon = 9.99),
  0
);

SELECT public._dashve_test_expect(
  'tenant a owner saved itemized subscription cost',
  (SELECT round(subscriptions_monthly::numeric, 0) FROM public.cost_profiles WHERE tenant_id = '00000000-0000-4000-8000-0000000000a1')::bigint,
  175
);

SELECT public._dashve_test_expect(
  'tenant a owner cannot change tenant b lock state',
  (SELECT count(*)::bigint FROM public.cost_profiles WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2' AND fuel_price_locked = false),
  0
);

ROLLBACK;