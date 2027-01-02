-- Company isolation for contacts, notes, conversations, and load links.
--
-- Apply the auth stub, tenant migrations, and
-- 20261218060000_create_loads_and_documents.sql before this file.
-- The script inserts fixtures, checks Company A cannot read or write
-- Company B, then rolls back.

BEGIN;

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
  ('00000000-0000-4000-8000-0000000000a2', 'driver-a@dashve.test'),
  ('00000000-0000-4000-8000-0000000000a3', 'dispatcher-a@dashve.test'),
  ('00000000-0000-4000-8000-0000000000a4', 'owner-b@dashve.test');

INSERT INTO public.tenants (id, name, slug) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'Company A Freight', 'company-a'),
  ('00000000-0000-4000-8000-0000000000b2', 'Company B Freight', 'company-b');

INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a2', 'driver', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a3', 'dispatcher', 'active'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a4', 'tenant_owner', 'active');

SELECT public._dashve_test_expect(
  'contact tables force row level security',
  (
    SELECT count(*)
    FROM pg_catalog.pg_class AS relation
    JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relname IN ('contacts', 'contact_notes', 'contact_conversations', 'contact_loads')
      AND relation.relrowsecurity
      AND relation.relforcerowsecurity
  ),
  4
);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

INSERT INTO public.loads (tenant_id, created_by, load_number, origin_city, origin_state, destination_city, destination_state, linehaul_cents, bco_share_percent, loaded_miles)
VALUES ('00000000-0000-4000-8000-0000000000b1', auth.uid(), 'FB-A-CONTACT', 'Boston', 'MA', 'Newark', 'NJ', 245000, 65, 200);

INSERT INTO public.contacts (tenant_id, created_by, full_name, company, role, contact_type, email, phone, street_address, location, customer_since)
VALUES (
  '00000000-0000-4000-8000-0000000000b1',
  auth.uid(),
  'Alan Green',
  'Harbor Logistics',
  'Dispatch Manager',
  'broker',
  'alan@mail.com',
  '+1 202 555 0197',
  '120 Harbor Street',
  'Boston, USA',
  '2024-03-01'
);

INSERT INTO public.contact_notes (tenant_id, contact_id, body, created_by)
SELECT '00000000-0000-4000-8000-0000000000b1', id, 'Prefers morning pickups.', auth.uid()
FROM public.contacts
WHERE full_name = 'Alan Green';

INSERT INTO public.contact_conversations (tenant_id, contact_id, channel, subject, summary, created_by)
SELECT '00000000-0000-4000-8000-0000000000b1', id, 'call', 'Delivery window', 'Friday 8 to 10 AM', auth.uid()
FROM public.contacts
WHERE full_name = 'Alan Green';

INSERT INTO public.contact_loads (tenant_id, contact_id, load_id)
SELECT contact.tenant_id, contact.id, load.id
FROM public.contacts AS contact
JOIN public.loads AS load ON load.load_number = 'FB-A-CONTACT'
WHERE contact.full_name = 'Alan Green';

DO $cross_contact$
BEGIN
  INSERT INTO public.contacts (tenant_id, created_by, full_name)
  VALUES ('00000000-0000-4000-8000-0000000000b2', auth.uid(), 'Stolen Contact');
  RAISE EXCEPTION 'owner A insert into company B unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$cross_contact$;

DO $move_contact$
BEGIN
  UPDATE public.contacts
  SET tenant_id = '00000000-0000-4000-8000-0000000000b2'
  WHERE full_name = 'Alan Green';
  RAISE EXCEPTION 'moving a contact to company B unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$move_contact$;

RESET ROLE;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('driver A reads the shared contact', (SELECT count(*) FROM public.contacts WHERE full_name = 'Alan Green'), 1);
SELECT public._dashve_test_expect('driver A reads the shared note', (SELECT count(*) FROM public.contact_notes), 1);
SELECT public._dashve_test_expect('driver A reads the shared conversation', (SELECT count(*) FROM public.contact_conversations), 1);
SELECT public._dashve_test_expect('driver A reads the shared load link', (SELECT count(*) FROM public.contact_loads), 1);

UPDATE public.contacts SET phone = '+1 202 555 0100' WHERE full_name = 'Alan Green';
SELECT public._dashve_test_expect('driver A can update a shared contact', (SELECT count(*) FROM public.contacts WHERE phone = '+1 202 555 0100'), 1);

WITH deleted AS (
  DELETE FROM public.contacts WHERE full_name = 'Alan Green' RETURNING 1
)
SELECT public._dashve_test_expect('driver A cannot delete a shared contact', (SELECT count(*) FROM deleted), 0);

RESET ROLE;

SELECT set_config('test.load_a', (SELECT id::text FROM public.loads WHERE load_number = 'FB-A-CONTACT'), true);
SELECT set_config('test.contact_a', (SELECT id::text FROM public.contacts WHERE full_name = 'Alan Green'), true);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

INSERT INTO public.loads (tenant_id, created_by, load_number, linehaul_cents, bco_share_percent)
VALUES ('00000000-0000-4000-8000-0000000000b2', auth.uid(), 'FB-B-CONTACT', 100000, 65);

INSERT INTO public.contacts (tenant_id, created_by, full_name, email)
VALUES ('00000000-0000-4000-8000-0000000000b2', auth.uid(), 'Blair Quinn', 'blair@mail.com');

SELECT public._dashve_test_expect('owner B cannot read company A contacts', (SELECT count(*) FROM public.contacts WHERE full_name = 'Alan Green'), 0);
SELECT public._dashve_test_expect('owner B reads their own contact', (SELECT count(*) FROM public.contacts WHERE full_name = 'Blair Quinn'), 1);
SELECT public._dashve_test_expect('owner B cannot read company A notes', (SELECT count(*) FROM public.contact_notes WHERE body = 'Prefers morning pickups.'), 0);
SELECT public._dashve_test_expect('owner B cannot read company A conversations', (SELECT count(*) FROM public.contact_conversations WHERE subject = 'Delivery window'), 0);
SELECT public._dashve_test_expect('owner B cannot read company A load links', (SELECT count(*) FROM public.contact_loads), 0);

WITH updated AS (
  UPDATE public.contacts SET full_name = 'Stolen' WHERE full_name = 'Alan Green' RETURNING 1
)
SELECT public._dashve_test_expect('owner B cannot update company A contacts', (SELECT count(*) FROM updated), 0);

WITH deleted AS (
  DELETE FROM public.contacts WHERE full_name = 'Alan Green' RETURNING 1
)
SELECT public._dashve_test_expect('owner B cannot delete company A contacts', (SELECT count(*) FROM deleted), 0);

WITH updated AS (
  UPDATE public.contact_notes SET body = 'Stolen note' RETURNING 1
)
SELECT public._dashve_test_expect('owner B cannot update company A notes', (SELECT count(*) FROM updated), 0);

WITH deleted AS (
  DELETE FROM public.contact_notes RETURNING 1
)
SELECT public._dashve_test_expect('owner B cannot delete company A notes', (SELECT count(*) FROM deleted), 0);

WITH updated AS (
  UPDATE public.contact_conversations SET subject = 'Stolen call' RETURNING 1
)
SELECT public._dashve_test_expect('owner B cannot update company A conversations', (SELECT count(*) FROM updated), 0);

WITH deleted AS (
  DELETE FROM public.contact_conversations RETURNING 1
)
SELECT public._dashve_test_expect('owner B cannot delete company A conversations', (SELECT count(*) FROM deleted), 0);

WITH deleted AS (
  DELETE FROM public.contact_loads RETURNING 1
)
SELECT public._dashve_test_expect('owner B cannot delete company A load links', (SELECT count(*) FROM deleted), 0);

DO $note_cross$
BEGIN
  INSERT INTO public.contact_notes (tenant_id, contact_id, body, created_by)
  VALUES ('00000000-0000-4000-8000-0000000000b1', (SELECT id FROM public.contacts WHERE full_name = 'Blair Quinn'), 'Nope', auth.uid());
  RAISE EXCEPTION 'owner B note insert into company A unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$note_cross$;

DO $conversation_cross$
BEGIN
  INSERT INTO public.contact_conversations (tenant_id, contact_id, channel, subject, created_by)
  VALUES ('00000000-0000-4000-8000-0000000000b1', (SELECT id FROM public.contacts WHERE full_name = 'Blair Quinn'), 'email', 'Nope', auth.uid());
  RAISE EXCEPTION 'owner B conversation insert into company A unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$conversation_cross$;

DO $link_cross$
BEGIN
  INSERT INTO public.contact_loads (tenant_id, contact_id, load_id)
  VALUES (
    '00000000-0000-4000-8000-0000000000b2',
    (SELECT id FROM public.contacts WHERE full_name = 'Blair Quinn'),
    current_setting('test.load_a')::uuid
  );
  RAISE EXCEPTION 'owner B linked a company A load unexpectedly';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$link_cross$;

DO $note_on_foreign_contact$
BEGIN
  INSERT INTO public.contact_notes (tenant_id, contact_id, body, created_by)
  VALUES (
    '00000000-0000-4000-8000-0000000000b2',
    current_setting('test.contact_a')::uuid,
    'Attached to the other company',
    auth.uid()
  );
  RAISE EXCEPTION 'owner B attached a note to company A contact unexpectedly';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$note_on_foreign_contact$;

RESET ROLE;
SET LOCAL ROLE anon;

DO $anon_contacts$
BEGIN
  PERFORM 1 FROM public.contacts;
  RAISE EXCEPTION 'anon read of contacts unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$anon_contacts$;

DO $anon_notes$
BEGIN
  PERFORM 1 FROM public.contact_notes;
  RAISE EXCEPTION 'anon read of notes unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$anon_notes$;

DO $anon_conversations$
BEGIN
  PERFORM 1 FROM public.contact_conversations;
  RAISE EXCEPTION 'anon read of conversations unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$anon_conversations$;

DO $anon_links$
BEGIN
  PERFORM 1 FROM public.contact_loads;
  RAISE EXCEPTION 'anon read of load links unexpectedly succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$anon_links$;

RESET ROLE;

ROLLBACK;
