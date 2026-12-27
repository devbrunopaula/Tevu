-- Tenant isolation and driver scoping for settlement tables.
-- Apply auth stub, tenants, user access, loads, fuel purchases, and
-- 20271225120000_create_driver_settlements.sql first.

BEGIN;

CREATE FUNCTION public._settlements_test_expect(label text, actual bigint, expected bigint)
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
  ('00000000-0000-4000-8000-0000000000a2', 'driver-a@tevu.test'),
  ('00000000-0000-4000-8000-0000000000a3', 'driver-a2@tevu.test'),
  ('00000000-0000-4000-8000-0000000000a4', 'owner-b@tevu.test');

INSERT INTO public.tenants (id, name, slug, plan_tier) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'Company A Freight', 'company-a-settle', 'fleet'),
  ('00000000-0000-4000-8000-0000000000b2', 'Company B Freight', 'company-b-settle', 'enterprise');

INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a2', 'driver', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a3', 'driver', 'active'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a4', 'tenant_owner', 'active');

INSERT INTO public.driver_pay_plans (id, tenant_id, name, plan_type, driver_type, percent_of_gross, is_default)
VALUES
  ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000b1', 'OO 80', 'percent_of_gross', 'owner_operator', 80, true),
  ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000b2', 'Secret plan', 'percent_of_gross', 'owner_operator', 70, true);

INSERT INTO public.driver_settlements (
  id, tenant_id, statement_number, driver_user_id, driver_name, driver_type, pay_plan_id, period_start, period_end, status, net_pay_cents
) VALUES
  ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000b1', 'ST-2026-0001', '00000000-0000-4000-8000-0000000000a2', 'Driver A', 'company_driver', '00000000-0000-4000-8000-0000000000c1', '2026-12-15', '2026-12-21', 'draft', 10000),
  ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000b1', 'ST-2026-0002', '00000000-0000-4000-8000-0000000000a3', 'Driver A2', 'company_driver', '00000000-0000-4000-8000-0000000000c1', '2026-12-15', '2026-12-21', 'approved', 20000),
  ('00000000-0000-4000-8000-0000000000d3', '00000000-0000-4000-8000-0000000000b2', 'ST-2026-0099', '00000000-0000-4000-8000-0000000000a4', 'Owner B', 'owner_operator', '00000000-0000-4000-8000-0000000000c2', '2026-12-15', '2026-12-21', 'paid', 99999);

SELECT public._settlements_test_expect(
  'settlement tables force row level security',
  (SELECT count(*) FROM pg_catalog.pg_class AS relation
     JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relname IN ('driver_pay_plans', 'settlement_deduction_rules', 'driver_settlements', 'driver_settlement_items')
      AND relation.relrowsecurity
      AND relation.relforcerowsecurity),
  4
);

SET ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);

SELECT public._settlements_test_expect('owner A sees company A statements', (SELECT count(*) FROM public.driver_settlements), 2);
SELECT public._settlements_test_expect('owner A cannot see company B statements', (SELECT count(*) FROM public.driver_settlements WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'), 0);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SELECT public._settlements_test_expect('driver A sees only own statement', (SELECT count(*) FROM public.driver_settlements), 1);
SELECT public._settlements_test_expect('driver A cannot see other driver statement', (SELECT count(*) FROM public.driver_settlements WHERE id = '00000000-0000-4000-8000-0000000000d2'), 0);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SELECT public._settlements_test_expect('owner B sees only company B statements', (SELECT count(*) FROM public.driver_settlements), 1);

RESET ROLE;
ROLLBACK;
