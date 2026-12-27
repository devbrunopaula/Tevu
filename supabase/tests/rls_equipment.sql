-- Tenant isolation and driver scoping for equipment tables.
-- Apply auth stub, tenants, user access, and
-- 20271226120000_create_equipment_maintenance.sql first.

BEGIN;

CREATE FUNCTION public._equipment_test_expect(label text, actual bigint, expected bigint)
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
  ('00000000-0000-4000-8000-0000000000a4', 'owner-b@tevu.test');

INSERT INTO public.tenants (id, name, slug, plan_tier) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'Company A Freight', 'company-a-equip', 'fleet'),
  ('00000000-0000-4000-8000-0000000000b2', 'Company B Freight', 'company-b-equip', 'enterprise');

INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a2', 'driver', 'active'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a4', 'tenant_owner', 'active');

INSERT INTO public.equipment_units (id, tenant_id, unit_number, unit_type, current_odometer, status) VALUES
  ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000b1', '101', 'tractor', 100000, 'active'),
  ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000b2', '999', 'tractor', 200000, 'active');

INSERT INTO public.equipment_maintenance_logs (id, tenant_id, unit_id, category, title, cost_cents, status) VALUES
  ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c1', 'repair', 'A repair', 1000, 'open'),
  ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000c2', 'repair', 'B secret', 9999, 'open');

INSERT INTO public.equipment_pm_schedules (id, tenant_id, unit_id, service_name, interval_miles, next_due_odometer) VALUES
  ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c1', 'PM-A', 25000, 125000),
  ('00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000c2', 'Secret PM', 25000, 225000);

INSERT INTO public.equipment_dvirs (id, tenant_id, unit_id, inspection_type, status) VALUES
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c1', 'pre_trip', 'pass'),
  ('00000000-0000-4000-8000-0000000000f2', '00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000c2', 'pre_trip', 'pass');

SELECT public._equipment_test_expect(
  'equipment tables force row level security',
  (SELECT count(*) FROM pg_catalog.pg_class AS relation
     JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relname IN ('equipment_units', 'equipment_maintenance_logs', 'equipment_pm_schedules', 'equipment_dvirs')
      AND relation.relrowsecurity
      AND relation.relforcerowsecurity),
  4
);

SET ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);

SELECT public._equipment_test_expect('owner A sees company A units', (SELECT count(*) FROM public.equipment_units), 1);
SELECT public._equipment_test_expect('owner A cannot see company B units', (SELECT count(*) FROM public.equipment_units WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'), 0);
SELECT public._equipment_test_expect('owner A sees company A logs', (SELECT count(*) FROM public.equipment_maintenance_logs), 1);
SELECT public._equipment_test_expect('owner A sees company A PM', (SELECT count(*) FROM public.equipment_pm_schedules), 1);
SELECT public._equipment_test_expect('owner A sees company A DVIRs', (SELECT count(*) FROM public.equipment_dvirs), 1);

INSERT INTO public.equipment_units (tenant_id, unit_number, unit_type) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '102', 'tractor');
SELECT public._equipment_test_expect('owner A can create company A unit', (SELECT count(*) FROM public.equipment_units), 2);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SELECT public._equipment_test_expect('owner B sees only company B units', (SELECT count(*) FROM public.equipment_units), 1);
SELECT public._equipment_test_expect('owner B cannot read company A logs', (SELECT count(*) FROM public.equipment_maintenance_logs WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'), 0);
SELECT public._equipment_test_expect('owner B cannot read company A PM', (SELECT count(*) FROM public.equipment_pm_schedules WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'), 0);
SELECT public._equipment_test_expect('owner B cannot read company A DVIRs', (SELECT count(*) FROM public.equipment_dvirs WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'), 0);

DO $$
BEGIN
  BEGIN
    INSERT INTO public.equipment_units (tenant_id, unit_number, unit_type)
    VALUES ('00000000-0000-4000-8000-0000000000b1', 'stolen', 'tractor');
    RAISE EXCEPTION 'owner B inserted into company A';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
    WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE public.equipment_units SET status = 'inactive' WHERE id = '00000000-0000-4000-8000-0000000000c1';
    IF FOUND THEN
      RAISE EXCEPTION 'owner B updated company A unit';
    END IF;
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    DELETE FROM public.equipment_units WHERE id = '00000000-0000-4000-8000-0000000000c1';
    IF FOUND THEN
      RAISE EXCEPTION 'owner B deleted company A unit';
    END IF;
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.equipment_maintenance_logs (tenant_id, unit_id, category, title, status)
    VALUES ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c1', 'repair', 'stolen log', 'open');
    RAISE EXCEPTION 'owner B inserted a company A log';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
    WHEN check_violation THEN NULL;
    WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    UPDATE public.equipment_maintenance_logs SET status = 'completed' WHERE id = '00000000-0000-4000-8000-0000000000d1';
    IF FOUND THEN
      RAISE EXCEPTION 'owner B updated company A log';
    END IF;
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    DELETE FROM public.equipment_maintenance_logs WHERE id = '00000000-0000-4000-8000-0000000000d1';
    IF FOUND THEN
      RAISE EXCEPTION 'owner B deleted company A log';
    END IF;
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.equipment_pm_schedules (tenant_id, unit_id, service_name, interval_miles)
    VALUES ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c1', 'stolen PM', 10000);
    RAISE EXCEPTION 'owner B inserted a company A PM schedule';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
    WHEN check_violation THEN NULL;
    WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    UPDATE public.equipment_pm_schedules SET service_name = 'hijacked' WHERE id = '00000000-0000-4000-8000-0000000000e1';
    IF FOUND THEN
      RAISE EXCEPTION 'owner B updated company A PM schedule';
    END IF;
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    DELETE FROM public.equipment_pm_schedules WHERE id = '00000000-0000-4000-8000-0000000000e1';
    IF FOUND THEN
      RAISE EXCEPTION 'owner B deleted company A PM schedule';
    END IF;
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.equipment_dvirs (tenant_id, unit_id, inspection_type, status)
    VALUES ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c1', 'pre_trip', 'pass');
    RAISE EXCEPTION 'owner B inserted a company A DVIR';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
    WHEN check_violation THEN NULL;
    WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    UPDATE public.equipment_dvirs SET status = 'resolved' WHERE id = '00000000-0000-4000-8000-0000000000f1';
    IF FOUND THEN
      RAISE EXCEPTION 'owner B updated company A DVIR';
    END IF;
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    DELETE FROM public.equipment_dvirs WHERE id = '00000000-0000-4000-8000-0000000000f1';
    IF FOUND THEN
      RAISE EXCEPTION 'owner B deleted company A DVIR';
    END IF;
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;
END
$$;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SELECT public._equipment_test_expect('driver A can read company A units', (SELECT count(*) FROM public.equipment_units WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'), 2);
SELECT public._equipment_test_expect('driver A cannot read company B units', (SELECT count(*) FROM public.equipment_units WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'), 0);

INSERT INTO public.equipment_dvirs (tenant_id, unit_id, driver_user_id, inspection_type, status)
VALUES ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000a2', 'post_trip', 'pass');
SELECT public._equipment_test_expect('driver A can submit DVIR', (SELECT count(*) FROM public.equipment_dvirs WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'), 2);

INSERT INTO public.equipment_maintenance_logs (tenant_id, unit_id, category, title, status)
VALUES ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c1', 'repair', 'Cab repair', 'open');
SELECT public._equipment_test_expect('driver A can log repair', (SELECT count(*) FROM public.equipment_maintenance_logs WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'), 2);

DO $$
BEGIN
  BEGIN
    INSERT INTO public.equipment_units (tenant_id, unit_number, unit_type)
    VALUES ('00000000-0000-4000-8000-0000000000b1', 'driver-unit', 'tractor');
    RAISE EXCEPTION 'driver inserted a unit';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
    WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.equipment_pm_schedules (tenant_id, unit_id, service_name, interval_miles)
    VALUES ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c1', 'Driver PM', 10000);
    RAISE EXCEPTION 'driver inserted a PM schedule';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
    WHEN check_violation THEN NULL;
  END;
  DELETE FROM public.equipment_units WHERE id = '00000000-0000-4000-8000-0000000000c1';
  IF FOUND THEN
    RAISE EXCEPTION 'driver deleted a unit';
  END IF;
END
$$;

RESET ROLE;
ROLLBACK;
