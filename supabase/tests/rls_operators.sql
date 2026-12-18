-- Operator isolation.
--
-- Apply the auth stub, storage stub, and migrations through
-- 20261218220000_create_operators.sql first. This script inserts fixtures,
-- checks the drives gate and tenant boundaries, then rolls back.
-- Run it only against a disposable database.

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
  'operator tables force row level security',
  (SELECT count(*) FROM pg_catalog.pg_class AS relation JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace WHERE namespace.nspname = 'public' AND relation.relname IN ('operators', 'operator_certifications', 'operator_preferences', 'operator_documents', 'operator_fleet_history') AND relation.relrowsecurity AND relation.relforcerowsecurity),
  5
);

SELECT public._dashve_test_expect(
  'personal operator tables have no fleet owner',
  (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('operators', 'operator_certifications', 'operator_preferences', 'operator_documents') AND column_name = 'tenant_id'),
  0
);

SELECT public._dashve_test_expect(
  'cdl and medical dates are not columns on the login profile',
  (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'user_profiles' AND column_name IN ('cdl_expires_on', 'medical_card_expires_on')),
  0
);

SELECT public._dashve_test_expect(
  'drives is the profile flag',
  (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'user_profiles' AND column_name = 'drives' AND is_nullable = 'NO'),
  1
);

SELECT public._dashve_test_expect(
  'roster sync does not read membership role or plan tier',
  (SELECT count(*) FROM pg_catalog.pg_proc AS proc JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = proc.pronamespace WHERE namespace.nspname = 'public' AND proc.proname = 'ensure_operator_roster' AND (pg_get_functiondef(proc.oid) ILIKE '%membership.role%' OR pg_get_functiondef(proc.oid) ILIKE '%plan_tier%')),
  0
);

SELECT public._dashve_test_expect(
  'private document policies do not use fleet helpers',
  (SELECT count(*) FROM pg_catalog.pg_policies WHERE schemaname = 'public' AND tablename IN ('operator_documents', 'operator_preferences') AND (COALESCE(qual, '') ILIKE '%fleet_can_view_operator%' OR COALESCE(with_check, '') ILIKE '%fleet_can_view_operator%' OR COALESCE(qual, '') ILIKE '%has_tenant_role%' OR COALESCE(with_check, '') ILIKE '%has_tenant_role%')),
  0
);

SELECT public._dashve_test_expect(
  'platform admin can be granted document reads',
  (SELECT count(*) FROM pg_catalog.pg_policies WHERE schemaname = 'public' AND tablename = 'operator_documents' AND (COALESCE(qual, '') ILIKE '%is_platform_super_admin%' OR COALESCE(with_check, '') ILIKE '%is_platform_super_admin%')),
  4
);

SELECT public._dashve_test_expect(
  'operator-documents bucket is private',
  (SELECT count(*) FROM storage.buckets WHERE id = 'operator-documents' AND public = false AND file_size_limit = 10485760),
  1
);

SELECT public._dashve_test_expect(
  'operator-documents storage policies exist',
  (SELECT count(*) FROM pg_catalog.pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname LIKE 'operator_documents_storage_%'),
  4
);

SELECT public._dashve_test_expect(
  'operator storage policies are not fleet scoped',
  (SELECT count(*) FROM pg_catalog.pg_policies WHERE schemaname = 'storage' AND policyname LIKE 'operator_documents_storage_%' AND (COALESCE(qual, '') ILIKE '%has_tenant_role%' OR COALESCE(with_check, '') ILIKE '%has_tenant_role%' OR COALESCE(qual, '') ILIKE '%user_tenant_ids%' OR COALESCE(with_check, '') ILIKE '%user_tenant_ids%')),
  0
);

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('00000000-0000-4000-8000-0000000000a1', 'solo-owner@dashve.test', '{"full_name":"Solo Owner"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a2', 'driver-a@dashve.test', '{"full_name":"Driver A"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a3', 'dispatcher-a@dashve.test', '{"full_name":"Dispatcher A"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a4', 'owner-b@dashve.test', '{"full_name":"Owner B"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a5', 'admin@dashve.test', '{"full_name":"Platform Admin"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a7', 'office-a@dashve.test', '{"full_name":"Office Staff"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a8', 'driving-dispatcher@dashve.test', '{"full_name":"Driving Dispatcher"}'::jsonb);

UPDATE public.user_profiles
SET is_platform_super_admin = true
WHERE id = '00000000-0000-4000-8000-0000000000a5';

INSERT INTO public.tenants (id, name, slug, plan_tier) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'Tenant A Freight', 'tenant-a', 'solo'),
  ('00000000-0000-4000-8000-0000000000b2', 'Tenant B Freight', 'tenant-b', 'fleet');

INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a2', 'driver', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a3', 'dispatcher', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a7', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a8', 'dispatcher', 'active'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a4', 'tenant_owner', 'active');

SELECT public._dashve_test_expect('signup leaves drives false', (SELECT count(*) FROM public.user_profiles WHERE drives = false), 7);
SELECT public._dashve_test_expect('no operator rows before anyone is marked as driving', (SELECT count(*) FROM public.operators), 0);
SELECT public._dashve_test_expect(
  'a driver-role membership alone creates no operator',
  (SELECT count(*) FROM public.operators WHERE user_id = '00000000-0000-4000-8000-0000000000a2'),
  0
);

DO $nodrive$
BEGIN
  INSERT INTO public.operators (user_id)
  VALUES ('00000000-0000-4000-8000-0000000000a3');
  RAISE EXCEPTION 'operator insert for a non-driver unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    IF position('only for people who drive' IN SQLERRM) = 0 THEN
      RAISE EXCEPTION 'non-driver insert failed with unexpected error: %', SQLERRM;
    END IF;
END
$nodrive$;

-- Solo owner-operator: role stays tenant_owner, drives is set true.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('tenant_owner without drives has no operator row', (SELECT count(*) FROM public.operators WHERE user_id = auth.uid()), 0);

UPDATE public.user_profiles
SET drives = true
WHERE id = auth.uid();

UPDATE public.user_profiles
SET theme = 'dark'
WHERE id = auth.uid();

UPDATE public.operators
SET contact_phone = '904-555-0101',
    cdl_expires_on = DATE '2027-06-01',
    medical_card_expires_on = DATE '2027-01-15'
WHERE user_id = auth.uid();

SELECT public._dashve_test_expect('tenant_owner who drives gets one operator row', (SELECT count(*) FROM public.operators WHERE user_id = auth.uid()), 1);
SELECT public._dashve_test_expect_text('solo owner can save a shell theme', (SELECT theme FROM public.user_profiles WHERE id = auth.uid()), 'dark');
SELECT public._dashve_test_expect_text('operator contact email is copied from the login', (SELECT contact_email FROM public.operators WHERE user_id = auth.uid()), 'solo-owner@dashve.test');
SELECT public._dashve_test_expect('solo owner has one open tenure on tenant A', (SELECT count(*) FROM public.operator_fleet_history WHERE operator_id = public.current_operator_id() AND tenant_id = '00000000-0000-4000-8000-0000000000b1' AND ended_on IS NULL), 1);

RESET ROLE;

SELECT public._dashve_test_expect('non-driving dispatcher has no operator row', (SELECT count(*) FROM public.operators WHERE user_id = '00000000-0000-4000-8000-0000000000a3'), 0);
SELECT public._dashve_test_expect('non-driving office staff has no operator row', (SELECT count(*) FROM public.operators WHERE user_id = '00000000-0000-4000-8000-0000000000a7'), 0);
SELECT public._dashve_test_expect('non-driving tenant B owner has no operator row', (SELECT count(*) FROM public.operators WHERE user_id = '00000000-0000-4000-8000-0000000000a4'), 0);
SELECT public._dashve_test_expect_text('dispatcher was not marked as driving', (SELECT drives::text FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000000a3'), 'false');
SELECT public._dashve_test_expect_text('office staff was not marked as driving', (SELECT drives::text FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000000a7'), 'false');

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a3', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

DO $insert$
BEGIN
  INSERT INTO public.operators (user_id) VALUES (auth.uid());
  RAISE EXCEPTION 'dispatcher operator insert unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$insert$;

RESET ROLE;

-- Role title driver is still not enough until drives is true.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

DO $insert$
BEGIN
  INSERT INTO public.operators (user_id) VALUES (auth.uid());
  RAISE EXCEPTION 'driver-role insert unexpectedly succeeded before drives was set';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$insert$;

UPDATE public.user_profiles
SET drives = true
WHERE id = auth.uid();

SELECT public._dashve_test_expect('person who drives gets one operator row', (SELECT count(*) FROM public.operators WHERE user_id = auth.uid()), 1);

UPDATE public.operators
SET contact_phone = '904-555-0199',
    cdl_expires_on = DATE '2028-03-01',
    medical_card_expires_on = DATE '2027-03-01'
WHERE user_id = auth.uid();

UPDATE public.operator_preferences
SET language = 'es',
    theme = 'dark',
    notifications = '{"load_updates":false,"document_expirations":true,"messages":true}'::jsonb
WHERE operator_id = public.current_operator_id();

DO $theme$
BEGIN
  UPDATE public.operator_preferences
  SET theme = 'system'
  WHERE operator_id = public.current_operator_id();
  RAISE EXCEPTION 'operator theme system unexpectedly succeeded';
EXCEPTION
  WHEN check_violation THEN
    NULL;
END
$theme$;

INSERT INTO public.operator_certifications (operator_id, name, issuer, issued_on, expires_on)
VALUES (public.current_operator_id(), 'Hazmat', 'FMCSA', DATE '2024-01-01', DATE '2028-01-01');

SELECT set_config('storage.operation', 'storage.object.sign', true);

INSERT INTO storage.objects (bucket_id, name, owner_id)
VALUES (
  'operator-documents',
  '00000000-0000-4000-8000-0000000000a2/resume/resume.pdf',
  auth.uid()::text
);

INSERT INTO public.operator_documents (operator_id, doc_type, storage_path, file_name, mime_type, file_size_bytes)
VALUES (
  public.current_operator_id(),
  'resume',
  '00000000-0000-4000-8000-0000000000a2/resume/resume.pdf',
  'resume.pdf',
  'application/pdf',
  1200
);

DO $pod$
BEGIN
  INSERT INTO public.operator_documents (operator_id, doc_type, storage_path, file_name, mime_type, file_size_bytes)
  VALUES (
    public.current_operator_id(),
    'pod',
    '00000000-0000-4000-8000-0000000000a2/pod/nope.pdf',
    'nope.pdf',
    'application/pdf',
    10
  );
  RAISE EXCEPTION 'pod on a personal document unexpectedly succeeded';
EXCEPTION
  WHEN check_violation THEN
    NULL;
END
$pod$;

INSERT INTO public.loads (tenant_id, created_by, load_number, origin_city, origin_state, destination_city, destination_state)
VALUES (
  '00000000-0000-4000-8000-0000000000b1',
  auth.uid(),
  'FB-STAYS-WITH-A',
  'Jacksonville',
  'FL',
  'Dallas',
  'TX'
);

INSERT INTO public.load_documents (tenant_id, load_id, doc_type, storage_path, file_name, mime_type, file_size_bytes, uploaded_by)
SELECT
  '00000000-0000-4000-8000-0000000000b1',
  id,
  'pod',
  '00000000-0000-4000-8000-0000000000b1/pod/stay.pdf',
  'stay.pdf',
  'application/pdf',
  100,
  auth.uid()
FROM public.loads
WHERE load_number = 'FB-STAYS-WITH-A';

SELECT public._dashve_test_expect('driver reads their private resume', (SELECT count(*) FROM public.operator_documents WHERE file_name = 'resume.pdf'), 1);
SELECT public._dashve_test_expect('driver can sign their private file', (SELECT count(*) FROM storage.objects WHERE name = '00000000-0000-4000-8000-0000000000a2/resume/resume.pdf'), 1);
SELECT public._dashve_test_expect_text('preferences stay on the operator', (SELECT theme FROM public.operator_preferences WHERE operator_id = public.current_operator_id()), 'dark');
SELECT public._dashve_test_expect('driver cannot read the owner operator row', (SELECT count(*) FROM public.operators WHERE user_id = '00000000-0000-4000-8000-0000000000a1'), 0);

DO $history$
BEGIN
  INSERT INTO public.operator_fleet_history (operator_id, tenant_id, started_on)
  VALUES (public.current_operator_id(), '00000000-0000-4000-8000-0000000000b2', current_date);
  RAISE EXCEPTION 'driver history insert for tenant B unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$history$;

RESET ROLE;

SELECT set_config('test.solo_operator_id', (SELECT id::text FROM public.operators WHERE user_id = '00000000-0000-4000-8000-0000000000a1'), true);
SELECT set_config('test.driver_operator_id', (SELECT id::text FROM public.operators WHERE user_id = '00000000-0000-4000-8000-0000000000a2'), true);
SELECT set_config('test.operator_count', (SELECT count(*)::text FROM public.operators), true);

-- A dispatcher who drives gets a record. The role title is not the gate.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a8', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

UPDATE public.user_profiles
SET drives = true
WHERE id = auth.uid();

SELECT public._dashve_test_expect('dispatcher who drives gets one operator row', (SELECT count(*) FROM public.operators WHERE user_id = auth.uid()), 1);

RESET ROLE;

SELECT public._dashve_test_expect('non-driving dispatcher still has no operator row', (SELECT count(*) FROM public.operators WHERE user_id = '00000000-0000-4000-8000-0000000000a3'), 0);
SELECT public._dashve_test_expect('non-driving office staff still has no operator row', (SELECT count(*) FROM public.operators WHERE user_id = '00000000-0000-4000-8000-0000000000a7'), 0);

-- Plan change from solo to fleet must not copy or replace the owner operator row.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a5', 'role', 'authenticated')::text, true);
SELECT set_config('storage.operation', 'storage.object.sign', true);
SET LOCAL ROLE authenticated;

UPDATE public.tenants
SET plan_tier = 'fleet'
WHERE id = '00000000-0000-4000-8000-0000000000b1';

SELECT public._dashve_test_expect_text('platform admin changed the plan to fleet', (SELECT plan_tier FROM public.tenants WHERE id = '00000000-0000-4000-8000-0000000000b1'), 'fleet');
SELECT public._dashve_test_expect('platform admin reads the private resume', (SELECT count(*) FROM public.operator_documents WHERE file_name = 'resume.pdf'), 1);
SELECT public._dashve_test_expect('platform admin can sign the private file', (SELECT count(*) FROM storage.objects WHERE name = '00000000-0000-4000-8000-0000000000a2/resume/resume.pdf'), 1);
SELECT public._dashve_test_expect_text('platform admin can read operator preferences', (SELECT theme FROM public.operator_preferences WHERE operator_id = current_setting('test.driver_operator_id')::uuid), 'dark');

SELECT set_config('storage.operation', 'storage.object.get_authenticated', true);
SELECT public._dashve_test_expect('platform admin uses a signed url rather than a direct download', (SELECT count(*) FROM storage.objects WHERE bucket_id = 'operator-documents'), 0);

RESET ROLE;

SELECT public._dashve_test_expect(
  'plan change keeps the same solo operator id',
  (SELECT count(*) FROM public.operators WHERE id = current_setting('test.solo_operator_id')::uuid AND user_id = '00000000-0000-4000-8000-0000000000a1' AND cdl_expires_on = DATE '2027-06-01' AND contact_phone = '904-555-0101'),
  1
);
SELECT public._dashve_test_expect('plan change does not add an operator row for the solo owner', (SELECT count(*) FROM public.operators WHERE user_id = '00000000-0000-4000-8000-0000000000a1'), 1);
SELECT public._dashve_test_expect(
  'plan change does not rewrite existing operator rows',
  (SELECT count(*) FROM public.operators WHERE id IN (current_setting('test.solo_operator_id')::uuid, current_setting('test.driver_operator_id')::uuid)),
  2
);

-- Hire another person who drives. The solo owner's row stays put.
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('00000000-0000-4000-8000-0000000000a6', 'hired-driver@dashve.test', '{"full_name":"Hired Driver"}'::jsonb);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SELECT set_config('storage.operation', 'storage.object.sign', true);
SET LOCAL ROLE authenticated;

INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status)
VALUES ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a6', 'driver', 'active');

RESET ROLE;

SELECT public._dashve_test_expect('hired driver role alone still has no operator row', (SELECT count(*) FROM public.operators WHERE user_id = '00000000-0000-4000-8000-0000000000a6'), 0);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

UPDATE public.user_profiles
SET drives = true
WHERE id = '00000000-0000-4000-8000-0000000000a6';

SELECT public._dashve_test_expect('owner can mark a hired person as driving', (SELECT count(*) FROM public.operators WHERE user_id = '00000000-0000-4000-8000-0000000000a6'), 1);
SELECT public._dashve_test_expect('solo operator id is unchanged after hiring', (SELECT count(*) FROM public.operators WHERE id = current_setting('test.solo_operator_id')::uuid AND cdl_expires_on = DATE '2027-06-01'), 1);

DO $rename$
BEGIN
  UPDATE public.user_profiles
  SET full_name = 'Renamed by fleet'
  WHERE id = '00000000-0000-4000-8000-0000000000a6';
  RAISE EXCEPTION 'fleet rename unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    IF position('only whether a member drives' IN SQLERRM) = 0 THEN
      RAISE EXCEPTION 'fleet rename failed with unexpected error: %', SQLERRM;
    END IF;
END
$rename$;

DO $theme$
BEGIN
  UPDATE public.user_profiles
  SET theme = 'light'
  WHERE id = '00000000-0000-4000-8000-0000000000a2';
  RAISE EXCEPTION 'fleet theme change unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    IF position('only whether a member drives' IN SQLERRM) = 0 THEN
      RAISE EXCEPTION 'fleet theme change failed with unexpected error: %', SQLERRM;
    END IF;
END
$theme$;

WITH updated AS (
  UPDATE public.user_profiles SET drives = true WHERE id = '00000000-0000-4000-8000-0000000000a4' RETURNING 1
)
SELECT public._dashve_test_expect('owner A cannot mark tenant B owner as driving', (SELECT count(*) FROM updated), 0);

SELECT public._dashve_test_expect_text('current fleet reads driver contact', (SELECT contact_phone FROM public.operators WHERE user_id = '00000000-0000-4000-8000-0000000000a2'), '904-555-0199');
SELECT public._dashve_test_expect('current fleet reads CDL status', (SELECT count(*) FROM public.operators WHERE user_id = '00000000-0000-4000-8000-0000000000a2' AND cdl_expires_on = DATE '2028-03-01'), 1);
SELECT public._dashve_test_expect('current fleet reads the medical card date', (SELECT count(*) FROM public.operators WHERE user_id = '00000000-0000-4000-8000-0000000000a2' AND medical_card_expires_on = DATE '2027-03-01'), 1);
SELECT public._dashve_test_expect_text('current fleet reads certification status', (SELECT name FROM public.operator_certifications WHERE operator_id = current_setting('test.driver_operator_id')::uuid), 'Hazmat');
SELECT public._dashve_test_expect('current fleet cannot read preferences', (SELECT count(*) FROM public.operator_preferences WHERE operator_id = current_setting('test.driver_operator_id')::uuid), 0);
SELECT public._dashve_test_expect('current fleet cannot read private documents', (SELECT count(*) FROM public.operator_documents WHERE user_id = '00000000-0000-4000-8000-0000000000a2'), 0);
SELECT public._dashve_test_expect('current fleet cannot sign the private file', (SELECT count(*) FROM storage.objects WHERE name LIKE '00000000-0000-4000-8000-0000000000a2/%'), 0);

WITH updated AS (
  UPDATE public.operators SET contact_phone = '000-000-0000' WHERE user_id = '00000000-0000-4000-8000-0000000000a2' RETURNING 1
)
SELECT public._dashve_test_expect('current fleet cannot rewrite operator contact', (SELECT count(*) FROM updated), 0);

WITH updated AS (
  UPDATE public.operator_preferences SET theme = 'light' WHERE operator_id = current_setting('test.driver_operator_id')::uuid RETURNING 1
)
SELECT public._dashve_test_expect('current fleet cannot rewrite preferences', (SELECT count(*) FROM updated), 0);

WITH updated AS (
  UPDATE public.operator_documents SET file_name = 'stolen.pdf' WHERE user_id = '00000000-0000-4000-8000-0000000000a2' RETURNING 1
)
SELECT public._dashve_test_expect('current fleet cannot rewrite private documents', (SELECT count(*) FROM updated), 0);

DO $doc$
BEGIN
  INSERT INTO public.operator_documents (operator_id, doc_type, storage_path, file_name, mime_type, file_size_bytes)
  VALUES (
    current_setting('test.driver_operator_id')::uuid,
    'training',
    '00000000-0000-4000-8000-0000000000a2/training/secret.pdf',
    'secret.pdf',
    'application/pdf',
    10
  );
  RAISE EXCEPTION 'fleet document insert unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$doc$;

DO $storage_cross$
BEGIN
  INSERT INTO storage.objects (bucket_id, name, owner_id)
  VALUES (
    'operator-documents',
    '00000000-0000-4000-8000-0000000000a2/resume/stolen.pdf',
    auth.uid()::text
  );
  RAISE EXCEPTION 'fleet storage insert into the driver folder unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$storage_cross$;

DO $cert$
BEGIN
  INSERT INTO public.operator_certifications (operator_id, name)
  VALUES (current_setting('test.driver_operator_id')::uuid, 'Tanker');
  RAISE EXCEPTION 'fleet certification insert unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$cert$;

RESET ROLE;

-- Tenant B cannot read or write tenant A's operator data.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SELECT set_config('storage.operation', 'storage.object.sign', true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('tenant B cannot read tenant A operator rows', (SELECT count(*) FROM public.operators WHERE user_id = '00000000-0000-4000-8000-0000000000a2'), 0);
SELECT public._dashve_test_expect('tenant B cannot read the solo owner operator row', (SELECT count(*) FROM public.operators WHERE id = current_setting('test.solo_operator_id')::uuid), 0);
SELECT public._dashve_test_expect('tenant B cannot read tenant A fleet history', (SELECT count(*) FROM public.operator_fleet_history WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'), 0);
SELECT public._dashve_test_expect('tenant B cannot read tenant A certifications', (SELECT count(*) FROM public.operator_certifications WHERE name = 'Hazmat'), 0);
SELECT public._dashve_test_expect('tenant B cannot read private documents', (SELECT count(*) FROM public.operator_documents), 0);
SELECT public._dashve_test_expect('tenant B cannot read preferences', (SELECT count(*) FROM public.operator_preferences WHERE theme = 'dark'), 0);
SELECT public._dashve_test_expect('tenant B cannot sign the private file', (SELECT count(*) FROM storage.objects WHERE bucket_id = 'operator-documents'), 0);
SELECT public._dashve_test_expect('tenant B cannot read tenant A loads', (SELECT count(*) FROM public.loads WHERE load_number = 'FB-STAYS-WITH-A'), 0);
SELECT public._dashve_test_expect('tenant B cannot read tenant A PODs', (SELECT count(*) FROM public.load_documents WHERE file_name = 'stay.pdf'), 0);

WITH updated AS (
  UPDATE public.operators SET contact_phone = '111' WHERE user_id = '00000000-0000-4000-8000-0000000000a2' RETURNING 1
)
SELECT public._dashve_test_expect('tenant B cannot update tenant A operator contact', (SELECT count(*) FROM updated), 0);

WITH updated AS (
  UPDATE public.operators SET cdl_expires_on = DATE '2000-01-01' WHERE id = current_setting('test.solo_operator_id')::uuid RETURNING 1
)
SELECT public._dashve_test_expect('tenant B cannot update the solo owner CDL', (SELECT count(*) FROM updated), 0);

WITH updated AS (
  UPDATE public.operator_fleet_history SET ended_on = current_date WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1' RETURNING 1
)
SELECT public._dashve_test_expect('tenant B cannot update tenant A fleet history', (SELECT count(*) FROM updated), 0);

WITH deleted AS (
  DELETE FROM public.operator_fleet_history WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1' RETURNING 1
)
SELECT public._dashve_test_expect('tenant B cannot delete tenant A fleet history', (SELECT count(*) FROM deleted), 0);

WITH deleted AS (
  DELETE FROM public.operator_documents WHERE user_id = '00000000-0000-4000-8000-0000000000a2' RETURNING 1
)
SELECT public._dashve_test_expect('tenant B cannot delete private documents', (SELECT count(*) FROM deleted), 0);

DO $history$
BEGIN
  INSERT INTO public.operator_fleet_history (operator_id, tenant_id, started_on)
  VALUES (current_setting('test.driver_operator_id')::uuid, '00000000-0000-4000-8000-0000000000b2', current_date);
  RAISE EXCEPTION 'tenant B history insert before the driver joins unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$history$;

DO $doc$
BEGIN
  INSERT INTO public.operator_documents (operator_id, doc_type, storage_path, file_name, mime_type, file_size_bytes)
  VALUES (
    current_setting('test.driver_operator_id')::uuid,
    'other',
    '00000000-0000-4000-8000-0000000000a2/other/leak.pdf',
    'leak.pdf',
    'application/pdf',
    10
  );
  RAISE EXCEPTION 'tenant B document insert unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$doc$;

RESET ROLE;

SELECT public._dashve_test_expect_text('driver phone survived cross-fleet writes', (SELECT contact_phone FROM public.operators WHERE user_id = '00000000-0000-4000-8000-0000000000a2'), '904-555-0199');
SELECT public._dashve_test_expect_text('hired driver name survived the fleet rename attempt', (SELECT full_name FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000000a6'), 'Hired Driver');

-- Dispatcher and office staff on tenant A can see operational status, not documents.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a3', 'role', 'authenticated')::text, true);
SELECT set_config('storage.operation', 'storage.object.sign', true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('dispatcher reads CDL status for the current tenure', (SELECT count(*) FROM public.operators WHERE user_id = '00000000-0000-4000-8000-0000000000a2' AND cdl_expires_on = DATE '2028-03-01'), 1);
SELECT public._dashve_test_expect('dispatcher cannot read private documents', (SELECT count(*) FROM public.operator_documents WHERE user_id = '00000000-0000-4000-8000-0000000000a2'), 0);
SELECT public._dashve_test_expect('dispatcher cannot sign the private file', (SELECT count(*) FROM storage.objects WHERE bucket_id = 'operator-documents'), 0);
SELECT public._dashve_test_expect('dispatcher cannot read preferences', (SELECT count(*) FROM public.operator_preferences WHERE operator_id = current_setting('test.driver_operator_id')::uuid), 0);
SELECT public._dashve_test_expect('dispatcher has no operator row of their own', (SELECT count(*) FROM public.operators WHERE user_id = auth.uid()), 0);

RESET ROLE;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
SELECT set_config('storage.operation', 'storage.object.sign', true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('office staff has no operator row', (SELECT count(*) FROM public.operators WHERE user_id = auth.uid()), 0);
SELECT public._dashve_test_expect('office staff cannot read private documents', (SELECT count(*) FROM public.operator_documents), 0);
SELECT public._dashve_test_expect('office staff cannot sign the private file', (SELECT count(*) FROM storage.objects WHERE bucket_id = 'operator-documents'), 0);

RESET ROLE;

-- The driver leaves tenant A. That fleet keeps history and loads, and loses current details.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

UPDATE public.tenant_memberships
SET status = 'suspended'
WHERE user_id = '00000000-0000-4000-8000-0000000000a2'
  AND tenant_id = '00000000-0000-4000-8000-0000000000b1';

SELECT public._dashve_test_expect('former fleet cannot read operator details after the tenure ends', (SELECT count(*) FROM public.operators WHERE user_id = '00000000-0000-4000-8000-0000000000a2'), 0);
SELECT public._dashve_test_expect('former fleet keeps the closed history row', (SELECT count(*) FROM public.operator_fleet_history WHERE operator_id = current_setting('test.driver_operator_id')::uuid AND tenant_id = '00000000-0000-4000-8000-0000000000b1' AND ended_on = current_date), 1);
SELECT public._dashve_test_expect('former fleet keeps its load', (SELECT count(*) FROM public.loads WHERE load_number = 'FB-STAYS-WITH-A'), 1);
SELECT public._dashve_test_expect('former fleet keeps its POD', (SELECT count(*) FROM public.load_documents WHERE file_name = 'stay.pdf'), 1);
SELECT public._dashve_test_expect('former fleet still cannot read private documents', (SELECT count(*) FROM public.operator_documents WHERE user_id = '00000000-0000-4000-8000-0000000000a2'), 0);

WITH updated AS (
  UPDATE public.operator_fleet_history
  SET started_on = started_on
  WHERE operator_id = current_setting('test.driver_operator_id')::uuid
    AND tenant_id = '00000000-0000-4000-8000-0000000000b1'
  RETURNING 1
)
SELECT public._dashve_test_expect('former fleet can still update its own history row', (SELECT count(*) FROM updated), 1);

RESET ROLE;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SELECT set_config('storage.operation', 'storage.object.sign', true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('driver keeps the same operator row between fleets', (SELECT count(*) FROM public.operators WHERE id = current_setting('test.driver_operator_id')::uuid), 1);
SELECT public._dashve_test_expect_text('preferences travel between fleets', (SELECT language || ':' || theme FROM public.operator_preferences WHERE operator_id = public.current_operator_id()), 'es:dark');
SELECT public._dashve_test_expect('driver keeps the private resume between fleets', (SELECT count(*) FROM public.operator_documents WHERE file_name = 'resume.pdf'), 1);
SELECT public._dashve_test_expect('suspended driver cannot read the former fleet load', (SELECT count(*) FROM public.loads WHERE load_number = 'FB-STAYS-WITH-A'), 0);

RESET ROLE;

-- The new fleet sees operational details from the new tenure only.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SELECT set_config('storage.operation', 'storage.object.sign', true);
SET LOCAL ROLE authenticated;

INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status)
VALUES ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a2', 'driver', 'active');

SELECT public._dashve_test_expect_text('new fleet reads contact after the driver joins', (SELECT contact_phone FROM public.operators WHERE user_id = '00000000-0000-4000-8000-0000000000a2'), '904-555-0199');
SELECT public._dashve_test_expect('new fleet reads CDL status after the driver joins', (SELECT count(*) FROM public.operators WHERE id = current_setting('test.driver_operator_id')::uuid AND cdl_expires_on = DATE '2028-03-01'), 1);
SELECT public._dashve_test_expect_text('new fleet reads certification status after the driver joins', (SELECT name FROM public.operator_certifications WHERE operator_id = current_setting('test.driver_operator_id')::uuid), 'Hazmat');
SELECT public._dashve_test_expect('new fleet has one open history row', (SELECT count(*) FROM public.operator_fleet_history WHERE operator_id = current_setting('test.driver_operator_id')::uuid AND tenant_id = '00000000-0000-4000-8000-0000000000b2' AND ended_on IS NULL), 1);
SELECT public._dashve_test_expect('new fleet cannot read the previous fleet history', (SELECT count(*) FROM public.operator_fleet_history WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'), 0);
SELECT public._dashve_test_expect('new fleet cannot read private documents', (SELECT count(*) FROM public.operator_documents), 0);
SELECT public._dashve_test_expect('new fleet cannot read preferences', (SELECT count(*) FROM public.operator_preferences WHERE theme = 'dark'), 0);
SELECT public._dashve_test_expect('new fleet cannot sign the private file', (SELECT count(*) FROM storage.objects WHERE bucket_id = 'operator-documents'), 0);
SELECT public._dashve_test_expect('new fleet cannot read work from before the driver joined', (SELECT count(*) FROM public.loads WHERE load_number = 'FB-STAYS-WITH-A'), 0);
SELECT public._dashve_test_expect('new fleet cannot read the previous fleet POD', (SELECT count(*) FROM public.load_documents WHERE file_name = 'stay.pdf'), 0);

WITH updated AS (
  UPDATE public.operators SET medical_card_expires_on = DATE '1999-01-01' WHERE user_id = '00000000-0000-4000-8000-0000000000a2' RETURNING 1
)
SELECT public._dashve_test_expect('new fleet cannot rewrite operator details', (SELECT count(*) FROM updated), 0);

WITH updated AS (
  UPDATE public.operator_fleet_history
  SET ended_on = current_date
  WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1'
  RETURNING 1
)
SELECT public._dashve_test_expect('new fleet cannot update the previous fleet history', (SELECT count(*) FROM updated), 0);

WITH deleted AS (
  DELETE FROM public.loads WHERE load_number = 'FB-STAYS-WITH-A' RETURNING 1
)
SELECT public._dashve_test_expect('new fleet cannot delete the previous fleet load', (SELECT count(*) FROM deleted), 0);

RESET ROLE;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('former fleet cannot read the new fleet history', (SELECT count(*) FROM public.operator_fleet_history WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'), 0);
SELECT public._dashve_test_expect('former fleet still cannot read the operator after the move', (SELECT count(*) FROM public.operators WHERE user_id = '00000000-0000-4000-8000-0000000000a2'), 0);
SELECT public._dashve_test_expect('former fleet still holds the load', (SELECT count(*) FROM public.loads WHERE load_number = 'FB-STAYS-WITH-A'), 1);

WITH updated AS (
  UPDATE public.operator_fleet_history
  SET started_on = started_on
  WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'
  RETURNING 1
)
SELECT public._dashve_test_expect('former fleet cannot update the new fleet history', (SELECT count(*) FROM updated), 0);

RESET ROLE;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SELECT set_config('storage.operation', 'storage.object.sign', true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('driver still has one operator row on the new fleet', (SELECT count(*) FROM public.operators WHERE id = current_setting('test.driver_operator_id')::uuid), 1);
SELECT public._dashve_test_expect_text('language and theme still travel with the driver', (SELECT language || ':' || theme FROM public.operator_preferences), 'es:dark');
SELECT public._dashve_test_expect('driver still reads the private resume on the new fleet', (SELECT count(*) FROM public.operator_documents WHERE file_name = 'resume.pdf'), 1);
SELECT public._dashve_test_expect('driver can still sign the private file', (SELECT count(*) FROM storage.objects WHERE name = '00000000-0000-4000-8000-0000000000a2/resume/resume.pdf'), 1);
SELECT public._dashve_test_expect('driver cannot read the previous fleet load after joining the new fleet', (SELECT count(*) FROM public.loads WHERE load_number = 'FB-STAYS-WITH-A'), 0);
SELECT public._dashve_test_expect('driver can see both of their own history rows', (SELECT count(*) FROM public.operator_fleet_history WHERE operator_id = public.current_operator_id()), 2);

RESET ROLE;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a5', 'role', 'authenticated')::text, true);
SELECT set_config('storage.operation', 'storage.object.sign', true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('platform admin still reads the private resume after the move', (SELECT count(*) FROM public.operator_documents WHERE file_name = 'resume.pdf'), 1);
SELECT public._dashve_test_expect('platform admin still signs the private file after the move', (SELECT count(*) FROM storage.objects WHERE name = '00000000-0000-4000-8000-0000000000a2/resume/resume.pdf'), 1);
SELECT public._dashve_test_expect('platform admin reads history for both fleets', (SELECT count(*) FROM public.operator_fleet_history WHERE operator_id = current_setting('test.driver_operator_id')::uuid), 2);

RESET ROLE;

SELECT public._dashve_test_expect_text('solo owner CDL is unchanged', (SELECT cdl_expires_on::text FROM public.operators WHERE id = current_setting('test.solo_operator_id')::uuid), '2027-06-01');
SELECT public._dashve_test_expect_text('medical date survived fleet writes', (SELECT medical_card_expires_on::text FROM public.operators WHERE id = current_setting('test.driver_operator_id')::uuid), '2027-03-01');
SELECT public._dashve_test_expect('resume row is still present', (SELECT count(*) FROM public.operator_documents WHERE file_name = 'resume.pdf'), 1);

SET LOCAL ROLE anon;

DO $anon$
BEGIN
  PERFORM 1 FROM public.operators;
  RAISE EXCEPTION 'anon read of operators unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$anon$;

DO $anon$
BEGIN
  PERFORM 1 FROM public.operator_documents;
  RAISE EXCEPTION 'anon read of operator documents unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$anon$;

DO $anon$
BEGIN
  PERFORM 1 FROM public.operator_fleet_history;
  RAISE EXCEPTION 'anon read of fleet history unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$anon$;

DO $anon$
BEGIN
  PERFORM 1 FROM public.operator_preferences;
  RAISE EXCEPTION 'anon read of preferences unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$anon$;

RESET ROLE;

ROLLBACK;
