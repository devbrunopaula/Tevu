-- Tenant isolation for loads, load documents, and the private storage bucket.
--
-- Apply the auth stub, the tenant migrations, supabase/tests/storage_stub.sql,
-- 20261218060000_create_loads_and_documents.sql, and
-- 20261218103000_dispatch_load_fields.sql first. This script inserts
-- fixtures, checks Tenant A cannot read or write Tenant B, then rolls back.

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

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-4000-8000-0000000000a1', 'owner-a@dashve.test'),
  ('00000000-0000-4000-8000-0000000000a2', 'driver-a@dashve.test'),
  ('00000000-0000-4000-8000-0000000000a3', 'dispatcher-a@dashve.test'),
  ('00000000-0000-4000-8000-0000000000a4', 'owner-b@dashve.test'),
  ('00000000-0000-4000-8000-0000000000a5', 'admin@dashve.test');

UPDATE public.user_profiles
SET is_platform_super_admin = true
WHERE id = '00000000-0000-4000-8000-0000000000a5';

INSERT INTO public.tenants (id, name, slug) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'Tenant A Freight', 'tenant-a'),
  ('00000000-0000-4000-8000-0000000000b2', 'Tenant B Freight', 'tenant-b');

INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a2', 'driver', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a3', 'dispatcher', 'active'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a4', 'tenant_owner', 'active');

SELECT public._dashve_test_expect(
  'loads forces row level security',
  (SELECT count(*) FROM pg_catalog.pg_class AS relation JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace WHERE namespace.nspname = 'public' AND relation.relname = 'loads' AND relation.relrowsecurity AND relation.relforcerowsecurity),
  1
);

SELECT public._dashve_test_expect(
  'load_documents forces row level security',
  (SELECT count(*) FROM pg_catalog.pg_class AS relation JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace WHERE namespace.nspname = 'public' AND relation.relname = 'load_documents' AND relation.relrowsecurity AND relation.relforcerowsecurity),
  1
);

SELECT public._dashve_test_expect(
  'load-documents bucket is private',
  (SELECT count(*) FROM storage.buckets WHERE id = 'load-documents' AND public = false AND file_size_limit = 10485760),
  1
);

SELECT public._dashve_test_expect(
  'load-documents storage policies exist',
  (SELECT count(*) FROM pg_catalog.pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname LIKE 'load_documents_storage_%'),
  4
);

-- Driver A books a load. A spoofed gross is overwritten by the pay trigger.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SELECT set_config('storage.operation', 'storage.object.sign', true);
SET LOCAL ROLE authenticated;

INSERT INTO public.loads (
  tenant_id, created_by, load_number, origin_city, origin_state, destination_city, destination_state,
  loaded_miles, linehaul_cents, fsc_cents, accessorials_cents, bco_share_percent, bco_gross_cents, rpm
) VALUES (
  '00000000-0000-4000-8000-0000000000b1', auth.uid(), 'FB-A-1', 'Jacksonville', 'FL', 'Dallas', 'TX',
  918, 228600, 24786, 7500, 65, 1, 9.9999
);

SELECT public._dashve_test_expect('driver A gross ignores the submitted value', (SELECT bco_gross_cents FROM public.loads WHERE load_number = 'FB-A-1'), 180876);
SELECT public._dashve_test_expect('driver A rpm is gross dollars per mile', (SELECT count(*) FROM public.loads WHERE load_number = 'FB-A-1' AND rpm = 1.9703), 1);

INSERT INTO public.loads (
  tenant_id, created_by, load_number, loaded_miles, linehaul_cents, accessorials_cents, bco_share_percent
) VALUES (
  '00000000-0000-4000-8000-0000000000b1', auth.uid(), 'FB-A-ROUND', 3, 1, 64, 50
);

SELECT public._dashve_test_expect('half-cent share rounds away from zero', (SELECT bco_gross_cents FROM public.loads WHERE load_number = 'FB-A-ROUND'), 65);
SELECT public._dashve_test_expect('rpm rounds to 4 decimal places', (SELECT count(*) FROM public.loads WHERE load_number = 'FB-A-ROUND' AND rpm = 0.2167), 1);

DO $cross$
BEGIN
  INSERT INTO public.loads (tenant_id, created_by, load_number, linehaul_cents, bco_share_percent)
  VALUES ('00000000-0000-4000-8000-0000000000b2', auth.uid(), 'FB-STOLEN', 100, 65);
  RAISE EXCEPTION 'driver insert into tenant B unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$cross$;

UPDATE public.loads SET origin_city = 'Tampa' WHERE load_number = 'FB-A-1';
SELECT public._dashve_test_expect_text('driver A can update their load', (SELECT origin_city FROM public.loads WHERE load_number = 'FB-A-1'), 'Tampa');

WITH deleted AS (
  DELETE FROM public.loads WHERE load_number = 'FB-A-1' RETURNING 1
)
SELECT public._dashve_test_expect('driver A cannot delete a load', (SELECT count(*) FROM deleted), 0);

INSERT INTO storage.objects (bucket_id, name, owner_id)
VALUES (
  'load-documents',
  '00000000-0000-4000-8000-0000000000b1/rate-confirmations/a.pdf',
  auth.uid()::text
);

DO $storage_cross$
BEGIN
  INSERT INTO storage.objects (bucket_id, name, owner_id)
  VALUES (
    'load-documents',
    '00000000-0000-4000-8000-0000000000b2/rate-confirmations/stolen.pdf',
    auth.uid()::text
  );
  RAISE EXCEPTION 'driver storage insert into tenant B unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$storage_cross$;

SELECT public._dashve_test_expect(
  'driver A cannot sign a rate confirmation',
  (SELECT count(*) FROM storage.objects WHERE name = '00000000-0000-4000-8000-0000000000b1/rate-confirmations/a.pdf'),
  0
);

INSERT INTO storage.objects (bucket_id, name, owner_id)
VALUES (
  'load-documents',
  '00000000-0000-4000-8000-0000000000b1/pod/a.pdf',
  auth.uid()::text
);

SELECT public._dashve_test_expect(
  'driver A can sign their own POD',
  (SELECT count(*) FROM storage.objects WHERE name = '00000000-0000-4000-8000-0000000000b1/pod/a.pdf'),
  1
);

WITH deleted AS (
  DELETE FROM storage.objects
  WHERE name = '00000000-0000-4000-8000-0000000000b1/pod/a.pdf'
  RETURNING 1
)
SELECT public._dashve_test_expect('driver A can remove an unlinked POD', (SELECT count(*) FROM deleted), 1);

SELECT set_config('storage.operation', 'storage.object.get_authenticated', true);
SELECT public._dashve_test_expect('driver A cannot download the PDF directly', (SELECT count(*) FROM storage.objects), 0);

SELECT set_config('storage.operation', 'storage.object.list', true);
SELECT public._dashve_test_expect('driver A cannot list the bucket', (SELECT count(*) FROM storage.objects), 0);

SELECT set_config('storage.operation', 'storage.object.sign', true);

INSERT INTO public.load_documents (tenant_id, load_id, storage_path, file_name, mime_type, file_size_bytes, uploaded_by)
SELECT
  '00000000-0000-4000-8000-0000000000b1',
  id,
  '00000000-0000-4000-8000-0000000000b1/rate-confirmations/a.pdf',
  'a.pdf',
  'application/pdf',
  1200,
  auth.uid()
FROM public.loads
WHERE load_number = 'FB-A-1';

SELECT public._dashve_test_expect(
  'driver A cannot read a rate confirmation row',
  (SELECT count(*) FROM public.load_documents WHERE file_name = 'a.pdf'),
  0
);

WITH deleted AS (
  DELETE FROM storage.objects
  WHERE name = '00000000-0000-4000-8000-0000000000b1/rate-confirmations/a.pdf'
  RETURNING 1
)
SELECT public._dashve_test_expect('driver A cannot delete a stored PDF that is linked', (SELECT count(*) FROM deleted), 0);

WITH deleted AS (
  DELETE FROM public.load_documents WHERE file_name = 'a.pdf' RETURNING 1
)
SELECT public._dashve_test_expect('driver A cannot delete the document row', (SELECT count(*) FROM deleted), 0);

DO $bad_path$
BEGIN
  INSERT INTO public.load_documents (tenant_id, load_id, storage_path, file_name, mime_type, file_size_bytes, uploaded_by)
  SELECT '00000000-0000-4000-8000-0000000000b1', id, '00000000-0000-4000-8000-0000000000b2/rate-confirmations/a.pdf', 'bad.pdf', 'application/pdf', 10, auth.uid()
  FROM public.loads WHERE load_number = 'FB-A-1';
  RAISE EXCEPTION 'cross-tenant storage path unexpectedly succeeded';
EXCEPTION
  WHEN check_violation THEN
    NULL;
END
$bad_path$;

DO $move$
BEGIN
  UPDATE public.loads
  SET tenant_id = '00000000-0000-4000-8000-0000000000b2'
  WHERE load_number = 'FB-A-1';
  RAISE EXCEPTION 'moving a load to tenant B unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    IF position('cannot move a load' IN SQLERRM) = 0 THEN
      RAISE EXCEPTION 'load move failed with unexpected error: %', SQLERRM;
    END IF;
END
$move$;

RESET ROLE;

-- Owner B books their own load.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SELECT set_config('storage.operation', 'storage.object.sign', true);
SET LOCAL ROLE authenticated;

INSERT INTO public.loads (tenant_id, created_by, load_number, linehaul_cents, bco_share_percent, loaded_miles)
VALUES ('00000000-0000-4000-8000-0000000000b2', auth.uid(), 'FB-B-1', 100000, 65, 400);

INSERT INTO storage.objects (bucket_id, name, owner_id)
VALUES ('load-documents', '00000000-0000-4000-8000-0000000000b2/rate-confirmations/b.pdf', auth.uid()::text);

SELECT public._dashve_test_expect('owner B cannot read tenant A loads', (SELECT count(*) FROM public.loads WHERE load_number = 'FB-A-1'), 0);
SELECT public._dashve_test_expect('owner B reads their own load', (SELECT count(*) FROM public.loads WHERE load_number = 'FB-B-1'), 1);
SELECT public._dashve_test_expect('owner B cannot sign tenant A PDFs', (SELECT count(*) FROM storage.objects WHERE name LIKE '00000000-0000-4000-8000-0000000000b1/%'), 0);

WITH updated AS (
  UPDATE public.loads SET origin_city = 'Stolen' WHERE load_number = 'FB-A-1' RETURNING 1
)
SELECT public._dashve_test_expect('owner B cannot update tenant A loads', (SELECT count(*) FROM updated), 0);

WITH deleted AS (
  DELETE FROM public.loads WHERE load_number = 'FB-A-1' RETURNING 1
)
SELECT public._dashve_test_expect('owner B cannot delete tenant A loads', (SELECT count(*) FROM deleted), 0);

WITH deleted AS (
  DELETE FROM public.load_documents WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1' RETURNING 1
)
SELECT public._dashve_test_expect('owner B cannot delete tenant A documents', (SELECT count(*) FROM deleted), 0);

DO $doc$
BEGIN
  INSERT INTO public.load_documents (tenant_id, load_id, storage_path, file_name, mime_type, file_size_bytes, uploaded_by)
  VALUES (
    '00000000-0000-4000-8000-0000000000b1',
    (SELECT id FROM public.loads WHERE load_number = 'FB-B-1'),
    '00000000-0000-4000-8000-0000000000b1/rate-confirmations/b.pdf',
    'b.pdf',
    'application/pdf',
    10,
    auth.uid()
  );
  RAISE EXCEPTION 'owner B document insert into tenant A unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$doc$;

RESET ROLE;

-- Driver A still cannot see tenant B after owner B's insert.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SELECT set_config('storage.operation', 'storage.object.sign', true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('driver A cannot read tenant B loads', (SELECT count(*) FROM public.loads WHERE load_number = 'FB-B-1'), 0);

WITH updated AS (
  UPDATE public.loads SET origin_city = 'Stolen' WHERE load_number = 'FB-B-1' RETURNING 1
)
SELECT public._dashve_test_expect('driver A cannot update tenant B loads', (SELECT count(*) FROM updated), 0);

WITH deleted AS (
  DELETE FROM public.loads WHERE load_number = 'FB-B-1' RETURNING 1
)
SELECT public._dashve_test_expect('driver A cannot delete tenant B loads', (SELECT count(*) FROM deleted), 0);

SELECT public._dashve_test_expect('driver A cannot sign tenant B PDFs', (SELECT count(*) FROM storage.objects WHERE name LIKE '00000000-0000-4000-8000-0000000000b2/%'), 0);

RESET ROLE;

-- Dispatcher A can update tenant A and cannot delete it.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a3', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

UPDATE public.loads SET destination_city = 'Austin' WHERE load_number = 'FB-A-1';
SELECT public._dashve_test_expect_text('dispatcher A can update tenant A', (SELECT destination_city FROM public.loads WHERE load_number = 'FB-A-1'), 'Austin');
SELECT public._dashve_test_expect('dispatcher A cannot read tenant B', (SELECT count(*) FROM public.loads WHERE load_number = 'FB-B-1'), 0);

WITH deleted AS (
  DELETE FROM public.loads WHERE load_number = 'FB-A-1' RETURNING 1
)
SELECT public._dashve_test_expect('dispatcher A cannot delete a load', (SELECT count(*) FROM deleted), 0);

RESET ROLE;

-- Owner A can delete tenant A rows and cannot touch tenant B.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SELECT set_config('storage.operation', 'storage.object.sign', true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner A reads only tenant A loads', (SELECT count(*) FROM public.loads), 2);
SELECT public._dashve_test_expect('owner A cannot read tenant B loads', (SELECT count(*) FROM public.loads WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'), 0);

SAVEPOINT owner_delete;
WITH deleted AS (
  DELETE FROM public.loads WHERE load_number = 'FB-A-ROUND' RETURNING 1
)
SELECT public._dashve_test_expect('owner A can delete a tenant A load', (SELECT count(*) FROM deleted), 1);
ROLLBACK TO SAVEPOINT owner_delete;

WITH deleted AS (
  DELETE FROM public.loads WHERE load_number = 'FB-B-1' RETURNING 1
)
SELECT public._dashve_test_expect('owner A cannot delete tenant B loads', (SELECT count(*) FROM deleted), 0);

WITH deleted AS (
  DELETE FROM storage.objects
  WHERE name = '00000000-0000-4000-8000-0000000000b1/rate-confirmations/a.pdf'
  RETURNING 1
)
SELECT public._dashve_test_expect('owner A can delete a tenant A PDF', (SELECT count(*) FROM deleted), 1);

RESET ROLE;

-- Put the PDF back so later checks still have a stored object. The owner delete above removed it.
INSERT INTO storage.objects (bucket_id, name, owner_id)
VALUES (
  'load-documents',
  '00000000-0000-4000-8000-0000000000b1/rate-confirmations/a.pdf',
  '00000000-0000-4000-8000-0000000000a2'
);

-- Suspended driver loses the load.
UPDATE public.tenant_memberships
SET status = 'suspended'
WHERE user_id = '00000000-0000-4000-8000-0000000000a2';

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;
SELECT public._dashve_test_expect('suspended driver cannot read loads', (SELECT count(*) FROM public.loads), 0);
RESET ROLE;

UPDATE public.tenant_memberships
SET status = 'active'
WHERE user_id = '00000000-0000-4000-8000-0000000000a2';

-- Platform super admin can read and manage both tenants.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a5', 'role', 'authenticated')::text, true);
SELECT set_config('storage.operation', 'storage.object.sign', true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('platform admin reads every load', (SELECT count(*) FROM public.loads), 3);
SELECT public._dashve_test_expect('platform admin can sign both tenants', (SELECT count(*) FROM storage.objects), 2);

UPDATE public.loads SET broker_or_agent = 'Reviewed' WHERE load_number = 'FB-B-1';
SELECT public._dashve_test_expect_text('platform admin can update tenant B', (SELECT broker_or_agent FROM public.loads WHERE load_number = 'FB-B-1'), 'Reviewed');

SAVEPOINT admin_delete;
WITH deleted AS (
  DELETE FROM public.loads WHERE load_number = 'FB-B-1' RETURNING 1
)
SELECT public._dashve_test_expect('platform admin can delete tenant B', (SELECT count(*) FROM deleted), 1);
ROLLBACK TO SAVEPOINT admin_delete;

SELECT set_config('storage.operation', 'storage.object.get_authenticated', true);
SELECT public._dashve_test_expect('platform admin cannot download PDFs directly', (SELECT count(*) FROM storage.objects), 0);

RESET ROLE;

SELECT public._dashve_test_expect_text('tenant A origin survived cross-tenant writes', (SELECT origin_city FROM public.loads WHERE load_number = 'FB-A-1'), 'Tampa');
SELECT public._dashve_test_expect('tenant B load is still present', (SELECT count(*) FROM public.loads WHERE load_number = 'FB-B-1'), 1);

-- Import RPC commits the load and document together, and refuses the other tenant.
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public.save_imported_load(
  '00000000-0000-4000-8000-0000000000b1',
  jsonb_build_object(
    'load_number', 'FB-RPC-1',
    'origin_city', 'Jacksonville',
    'origin_state', 'FL',
    'destination_city', 'Dallas',
    'destination_state', 'TX',
    'loaded_miles', '400',
    'linehaul_cents', '100000',
    'fsc_cents', '10000',
    'accessorials_cents', '5000',
    'bco_share_percent', '65',
    'agent_code', 'kch',
    'driver_name', 'Riley Sample',
    'pickup_at', '2026-03-02T08:00:00',
    'delivery_at', '2026-03-04T15:30:00',
    'raw_extracted_text', 'synthetic',
    'parsed_payload', '{}'::jsonb
  ),
  jsonb_build_object(
    'storage_path', '00000000-0000-4000-8000-0000000000b1/rate-confirmations/rpc.pdf',
    'file_name', 'rpc.pdf',
    'file_size_bytes', '1200'
  )
);

SELECT public._dashve_test_expect('import RPC stores the computed gross', (SELECT bco_gross_cents FROM public.loads WHERE load_number = 'FB-RPC-1'), 80000);
SELECT public._dashve_test_expect('driver cannot read the imported rate confirmation', (SELECT count(*) FROM public.load_documents WHERE file_name = 'rpc.pdf'), 0);
SELECT public._dashve_test_expect_text('import stores the agency code in uppercase', (SELECT agent_code FROM public.loads WHERE load_number = 'FB-RPC-1'), 'KCH');
SELECT public._dashve_test_expect_text('import stores the synthetic driver name', (SELECT driver_name FROM public.loads WHERE load_number = 'FB-RPC-1'), 'Riley Sample');
SELECT public._dashve_test_expect_text('import defaults dispatch status to not sent', (SELECT dispatch_status FROM public.loads WHERE load_number = 'FB-RPC-1'), 'not_sent');
SELECT public._dashve_test_expect('import stores the pickup appointment', (SELECT count(*) FROM public.loads WHERE load_number = 'FB-RPC-1' AND pickup_at = timestamp '2026-03-02 08:00:00'), 1);
SELECT public._dashve_test_expect('import stores the delivery appointment', (SELECT count(*) FROM public.loads WHERE load_number = 'FB-RPC-1' AND delivery_at = timestamp '2026-03-04 15:30:00'), 1);

UPDATE public.loads
SET status = 'delivered', dispatch_status = 'confirmed'
WHERE load_number = 'FB-A-1';
SELECT public._dashve_test_expect_text('driver can mark their load delivered', (SELECT status FROM public.loads WHERE load_number = 'FB-A-1'), 'delivered');
SELECT public._dashve_test_expect_text('driver can confirm dispatch on their load', (SELECT dispatch_status FROM public.loads WHERE load_number = 'FB-A-1'), 'confirmed');

DO $driver_settled$
BEGIN
  UPDATE public.loads SET status = 'settled' WHERE load_number = 'FB-A-1';
  RAISE EXCEPTION 'driver settle unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$driver_settled$;

DO $driver_billing$
BEGIN
  UPDATE public.loads SET linehaul_cents = 1 WHERE load_number = 'FB-A-1';
  RAISE EXCEPTION 'driver billing update unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$driver_billing$;

DO $bad_code$
BEGIN
  UPDATE public.loads SET agent_code = 'NOPE' WHERE load_number = 'FB-A-1';
  RAISE EXCEPTION 'invalid agency code unexpectedly succeeded';
EXCEPTION
  WHEN check_violation THEN
    NULL;
END
$bad_code$;

DO $rpc_cross$
BEGIN
  PERFORM public.save_imported_load(
    '00000000-0000-4000-8000-0000000000b2',
    jsonb_build_object('load_number', 'FB-NOPE', 'linehaul_cents', '100', 'bco_share_percent', '65'),
    NULL
  );
  RAISE EXCEPTION 'cross-tenant import unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$rpc_cross$;

RESET ROLE;

SELECT public._dashve_test_expect('imported rate confirmation row exists', (SELECT count(*) FROM public.load_documents WHERE file_name = 'rpc.pdf'), 1);

SET LOCAL ROLE anon;

DO $anon$
BEGIN
  PERFORM 1 FROM public.loads;
  RAISE EXCEPTION 'anon read of loads unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$anon$;

DO $anon_doc$
BEGIN
  PERFORM 1 FROM public.load_documents;
  RAISE EXCEPTION 'anon read of load documents unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$anon_doc$;

RESET ROLE;

ROLLBACK;
