-- Tenant isolation for chat message reactions. Rolls back.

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

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('00000000-0000-4000-8000-0000000000a1', 'owner-a@dashve.test', '{"full_name":"Owner A"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a2', 'driver-a@dashve.test', '{"full_name":"Driver A"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a4', 'owner-b@dashve.test', '{"full_name":"Owner B"}'::jsonb);

INSERT INTO public.tenants (id, name, slug) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'Tenant A Freight', 'tenant-a'),
  ('00000000-0000-4000-8000-0000000000b2', 'Tenant B Freight', 'tenant-b');

INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a2', 'driver', 'active'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a4', 'tenant_owner', 'active');

CREATE TEMP TABLE _ids (
  key text PRIMARY KEY,
  id uuid
);

GRANT ALL ON TABLE _ids TO anon, authenticated, service_role;

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

INSERT INTO _ids (key, id)
SELECT 'conversation', public.ensure_direct_conversation(
  '00000000-0000-4000-8000-0000000000b1',
  '00000000-0000-4000-8000-0000000000a2'
);

INSERT INTO public.chat_messages (tenant_id, conversation_id, sender_id, body)
SELECT
  '00000000-0000-4000-8000-0000000000b1',
  id,
  '00000000-0000-4000-8000-0000000000a1',
  'React here'
FROM _ids
WHERE key = 'conversation';

INSERT INTO _ids (key, id)
SELECT 'message', id
FROM public.chat_messages
WHERE body = 'React here';

INSERT INTO public.chat_message_reactions (tenant_id, message_id, user_id, emoji)
SELECT
  '00000000-0000-4000-8000-0000000000b1',
  id,
  '00000000-0000-4000-8000-0000000000a1',
  '👍'
FROM _ids
WHERE key = 'message';

SELECT public._dashve_test_expect('owner A wrote a reaction', (SELECT count(*) FROM public.chat_message_reactions), 1);

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('driver A sees the reaction in tenant A', (SELECT count(*) FROM public.chat_message_reactions), 1);

INSERT INTO public.chat_message_reactions (tenant_id, message_id, user_id, emoji)
SELECT
  '00000000-0000-4000-8000-0000000000b1',
  id,
  '00000000-0000-4000-8000-0000000000a2',
  '😂'
FROM _ids
WHERE key = 'message';

SELECT public._dashve_test_expect('driver A can add a reaction', (SELECT count(*) FROM public.chat_message_reactions), 2);

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner B sees no reactions', (SELECT count(*) FROM public.chat_message_reactions), 0);

DO $owner_b_react$
BEGIN
  INSERT INTO public.chat_message_reactions (tenant_id, message_id, user_id, emoji)
  SELECT
    '00000000-0000-4000-8000-0000000000b1',
    id,
    '00000000-0000-4000-8000-0000000000a4',
    '👍'
  FROM _ids
  WHERE key = 'message';
  RAISE EXCEPTION 'owner B reacted in tenant A';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$owner_b_react$;

ROLLBACK;