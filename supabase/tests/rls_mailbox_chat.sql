-- Tenant isolation for mailbox and chat. Rolls back.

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

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('00000000-0000-4000-8000-0000000000a1', 'owner-a@dashve.test', '{"full_name":"Owner A"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a2', 'driver-a@dashve.test', '{"full_name":"Driver A"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a3', 'dispatcher-a@dashve.test', '{"full_name":"Dispatcher A"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a4', 'owner-b@dashve.test', '{"full_name":"Owner B"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a5', 'admin@dashve.test', '{"full_name":"Platform Admin"}'::jsonb);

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

CREATE TEMP TABLE _ids (
  key text PRIMARY KEY,
  id uuid
);

GRANT ALL ON TABLE _ids TO anon, authenticated, service_role;

SELECT public._dashve_test_expect(
  'communication tables force rls',
  (
    SELECT count(*)
    FROM pg_catalog.pg_class AS relation
    JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relname IN (
        'chat_conversations',
        'chat_participants',
        'chat_messages',
        'chat_read_state',
        'mail_messages',
        'mail_recipients',
        'mail_attachments'
      )
      AND relation.relrowsecurity
      AND relation.relforcerowsecurity
  ),
  7
);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

INSERT INTO _ids (key, id)
SELECT 'mail', public.deliver_mail(
  '00000000-0000-4000-8000-0000000000b1',
  'Rate confirmation',
  '<p>Hello dispatch</p>',
  'dispatch',
  NULL,
  ARRAY['00000000-0000-4000-8000-0000000000a2']::uuid[],
  false
);

INSERT INTO _ids (key, id)
SELECT 'draft', public.deliver_mail(
  '00000000-0000-4000-8000-0000000000b1',
  'Draft note',
  '<p>Not sent</p>',
  'billing',
  NULL,
  ARRAY['00000000-0000-4000-8000-0000000000a2']::uuid[],
  true
);

DO $cross_mail$
BEGIN
  PERFORM public.deliver_mail(
    '00000000-0000-4000-8000-0000000000b2',
    'Stolen',
    'nope',
    NULL,
    NULL,
    ARRAY['00000000-0000-4000-8000-0000000000a4']::uuid[],
    false
  );
  RAISE EXCEPTION 'owner A mailed inside tenant B';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$cross_mail$;

SELECT public._dashve_test_expect('owner A sees both messages they sent', (SELECT count(*) FROM public.mail_messages), 2);
SELECT public._dashve_test_expect('owner A sees only their own recipient rows', (SELECT count(*) FROM public.mail_recipients), 2);
SELECT public._dashve_test_expect('owner A sent folder', (SELECT count(*) FROM public.mail_recipients WHERE folder = 'sent'), 1);
SELECT public._dashve_test_expect('owner A draft stays private', (SELECT count(*) FROM public.mail_recipients WHERE folder = 'draft'), 1);
SELECT public._dashve_test_expect(
  'draft remembers the intended recipient',
  (
    SELECT count(*)
    FROM public.mail_messages
    WHERE id = (SELECT id FROM _ids WHERE key = 'draft')
      AND draft_recipient_ids @> ARRAY['00000000-0000-4000-8000-0000000000a2']::uuid[]
  ),
  1
);
SELECT public.save_mail_draft(
  '00000000-0000-4000-8000-0000000000b1',
  (SELECT id FROM _ids WHERE key = 'draft'),
  'Draft note',
  '<p>Not sent</p>',
  'billing',
  NULL,
  ARRAY['00000000-0000-4000-8000-0000000000a2']::uuid[],
  ARRAY['00000000-0000-4000-8000-0000000000a3']::uuid[]
);

SELECT public._dashve_test_expect(
  'draft keeps the To person',
  (
    SELECT count(*)
    FROM public.mail_messages
    WHERE id = (SELECT id FROM _ids WHERE key = 'draft')
      AND to_recipient_ids @> ARRAY['00000000-0000-4000-8000-0000000000a2']::uuid[]
      AND NOT (to_recipient_ids @> ARRAY['00000000-0000-4000-8000-0000000000a3']::uuid[])
  ),
  1
);
SELECT public._dashve_test_expect(
  'draft keeps the Cc person',
  (
    SELECT count(*)
    FROM public.mail_messages
    WHERE id = (SELECT id FROM _ids WHERE key = 'draft')
      AND cc_recipient_ids @> ARRAY['00000000-0000-4000-8000-0000000000a3']::uuid[]
      AND NOT (cc_recipient_ids @> ARRAY['00000000-0000-4000-8000-0000000000a2']::uuid[])
  ),
  1
);

DO $cc_other_tenant$
BEGIN
  PERFORM public.save_mail_draft(
    '00000000-0000-4000-8000-0000000000b1',
    (SELECT id FROM _ids WHERE key = 'draft'),
    'Draft note',
    '<p>Not sent</p>',
    NULL,
    NULL,
    ARRAY['00000000-0000-4000-8000-0000000000a2']::uuid[],
    ARRAY['00000000-0000-4000-8000-0000000000a4']::uuid[]
  );
  RAISE EXCEPTION 'cc outside the tenant succeeded';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$cc_other_tenant$;

SELECT public._dashve_test_expect('owner A cannot see the driver notification', (SELECT count(*) FROM public.notifications WHERE type = 'message'), 0);

INSERT INTO _ids (key, id)
SELECT 'conversation', public.ensure_direct_conversation(
  '00000000-0000-4000-8000-0000000000b1',
  '00000000-0000-4000-8000-0000000000a2'
);

SELECT public._dashve_test_expect(
  'opening the same direct chat does not duplicate it',
  (
    SELECT count(*)
    FROM public.chat_conversations
    WHERE id = public.ensure_direct_conversation(
      '00000000-0000-4000-8000-0000000000b1',
      '00000000-0000-4000-8000-0000000000a2'
    )
  ),
  1
);

INSERT INTO public.chat_messages (tenant_id, conversation_id, sender_id, body)
SELECT
  '00000000-0000-4000-8000-0000000000b1',
  id,
  '00000000-0000-4000-8000-0000000000a1',
  'Gate code is 4412'
FROM _ids
WHERE key = 'conversation';

SELECT public._dashve_test_expect('owner A sees the chat message', (SELECT count(*) FROM public.chat_messages), 1);
SELECT public._dashve_test_expect(
  'the sender does not receive their own chat notification',
  (SELECT count(*) FROM public.notifications WHERE type = 'message' AND href = '/apps/chat'),
  0
);
SELECT public._dashve_test_expect('owner A directory stays in tenant A', (SELECT count(*) FROM public.list_tenant_members('00000000-0000-4000-8000-0000000000b1')), 3);
SELECT public._dashve_test_expect('owner A cannot list tenant B', (SELECT count(*) FROM public.list_tenant_members('00000000-0000-4000-8000-0000000000b2')), 0);

UPDATE public.mail_recipients
SET is_starred = true
WHERE recipient_id = '00000000-0000-4000-8000-0000000000a2';

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('driver A sees the inbox message', (SELECT count(*) FROM public.mail_messages), 1);
SELECT public._dashve_test_expect('driver A inbox row', (SELECT count(*) FROM public.mail_recipients WHERE folder = 'inbox'), 1);
SELECT public._dashve_test_expect('driver A cannot read an unsent draft', (SELECT count(*) FROM public.mail_messages WHERE id = (SELECT id FROM _ids WHERE key = 'draft')), 0);
SELECT public._dashve_test_expect('driver A has no draft recipient row', (SELECT count(*) FROM public.mail_recipients WHERE folder = 'draft'), 0);
SELECT public._dashve_test_expect('owner A could not star the driver row', (SELECT count(*) FROM public.mail_recipients WHERE is_starred), 0);
SELECT public._dashve_test_expect('driver A sees the mailbox notice and the chat notice', (SELECT count(*) FROM public.notifications WHERE type = 'message'), 2);
SELECT public._dashve_test_expect_text(
  'notification opens the exact mailbox message',
  (SELECT href FROM public.notifications WHERE type = 'message' AND href LIKE '/apps/mailbox%'),
  '/apps/mailbox?mail=' || (SELECT id::text FROM _ids WHERE key = 'mail')
);
SELECT public._dashve_test_expect_text(
  'chat notification opens chat',
  (SELECT href FROM public.notifications WHERE type = 'message' AND href = '/apps/chat'),
  '/apps/chat'
);
SELECT public._dashve_test_expect(
  'chat notification is addressed to the other participant',
  (
    SELECT count(*)
    FROM public.notifications
    WHERE type = 'message'
      AND href = '/apps/chat'
      AND tenant_id = '00000000-0000-4000-8000-0000000000b1'
      AND user_id = '00000000-0000-4000-8000-0000000000a2'
      AND sender_id = '00000000-0000-4000-8000-0000000000a1'
      AND title = 'Owner A'
      AND body = 'Gate code is 4412'
  ),
  1
);
SELECT public._dashve_test_expect('driver A sees the chat', (SELECT count(*) FROM public.chat_messages), 1);
SELECT public._dashve_test_expect('driver A directory is tenant A', (SELECT count(*) FROM public.list_tenant_members('00000000-0000-4000-8000-0000000000b1')), 3);

DO $driver_subject$
BEGIN
  UPDATE public.mail_messages
  SET subject = 'Changed'
  WHERE id = (SELECT id FROM _ids WHERE key = 'mail');
  RAISE EXCEPTION 'driver edited the sender subject';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$driver_subject$;

UPDATE public.mail_messages
SET label = 'safety'
WHERE id = (SELECT id FROM _ids WHERE key = 'mail');

SELECT public._dashve_test_expect('driver A can set the safety label', (SELECT count(*) FROM public.mail_messages WHERE label = 'safety'), 1);

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner B sees no mail', (SELECT count(*) FROM public.mail_messages), 0);
SELECT public._dashve_test_expect('owner B sees no recipient rows', (SELECT count(*) FROM public.mail_recipients), 0);
SELECT public._dashve_test_expect('owner B sees no attachments', (SELECT count(*) FROM public.mail_attachments), 0);
SELECT public._dashve_test_expect('owner B sees no chat', (SELECT count(*) FROM public.chat_messages), 0);
SELECT public._dashve_test_expect('owner B sees no conversations', (SELECT count(*) FROM public.chat_conversations), 0);
SELECT public._dashve_test_expect('owner B sees no message notifications from tenant A', (SELECT count(*) FROM public.notifications WHERE type = 'message'), 0);
SELECT public._dashve_test_expect('owner B cannot list tenant A', (SELECT count(*) FROM public.list_tenant_members('00000000-0000-4000-8000-0000000000b1')), 0);

DO $owner_b_mail$
BEGIN
  PERFORM public.deliver_mail(
    '00000000-0000-4000-8000-0000000000b1',
    'Stolen mail',
    'nope',
    NULL,
    NULL,
    ARRAY['00000000-0000-4000-8000-0000000000a2']::uuid[],
    false
  );
  RAISE EXCEPTION 'owner B wrote tenant A mail';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$owner_b_mail$;

DO $owner_b_chat$
BEGIN
  INSERT INTO public.chat_messages (tenant_id, conversation_id, sender_id, body)
  SELECT '00000000-0000-4000-8000-0000000000b1', id, '00000000-0000-4000-8000-0000000000a4', 'stolen'
  FROM _ids
  WHERE key = 'conversation';
  RAISE EXCEPTION 'owner B wrote tenant A chat';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$owner_b_chat$;

DO $owner_b_open$
BEGIN
  PERFORM public.ensure_direct_conversation(
    '00000000-0000-4000-8000-0000000000b1',
    '00000000-0000-4000-8000-0000000000a2'
  );
  RAISE EXCEPTION 'owner B opened a tenant A chat';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$owner_b_open$;

UPDATE public.mail_messages
SET label = 'maintenance'
WHERE tenant_id = '00000000-0000-4000-8000-0000000000b1';

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SELECT set_config('storage.operation', 'storage.object.sign', true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner B label update matched nothing', (SELECT count(*) FROM public.mail_messages WHERE label = 'maintenance'), 0);

INSERT INTO public.mail_attachments (tenant_id, mail_id, storage_path, file_name, mime_type, size_bytes)
SELECT
  '00000000-0000-4000-8000-0000000000b1',
  id,
  '00000000-0000-4000-8000-0000000000b1/' || id::text || '/file.pdf',
  'file.pdf',
  'application/pdf',
  1200
FROM _ids
WHERE key = 'mail';

INSERT INTO public.mail_attachments (tenant_id, mail_id, storage_path, file_name, mime_type, size_bytes)
SELECT
  '00000000-0000-4000-8000-0000000000b1',
  id,
  '00000000-0000-4000-8000-0000000000b1/' || id::text || '/draft.pdf',
  'draft.pdf',
  'application/pdf',
  900
FROM _ids
WHERE key = 'draft';

INSERT INTO storage.objects (bucket_id, name, owner_id)
SELECT
  'mail-attachments',
  '00000000-0000-4000-8000-0000000000b1/' || id::text || '/file.pdf',
  '00000000-0000-4000-8000-0000000000a1'
FROM _ids
WHERE key = 'mail';

INSERT INTO storage.objects (bucket_id, name, owner_id)
SELECT
  'mail-attachments',
  '00000000-0000-4000-8000-0000000000b1/' || id::text || '/draft.pdf',
  '00000000-0000-4000-8000-0000000000a1'
FROM _ids
WHERE key = 'draft';

DO $storage_cross$
BEGIN
  INSERT INTO storage.objects (bucket_id, name, owner_id)
  VALUES (
    'mail-attachments',
    '00000000-0000-4000-8000-0000000000b2/stolen.pdf',
    '00000000-0000-4000-8000-0000000000a1'
  );
  RAISE EXCEPTION 'owner A stored a file in tenant B';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$storage_cross$;

SELECT public._dashve_test_expect('owner A can sign their attachments', (SELECT count(*) FROM storage.objects), 2);

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a3', 'role', 'authenticated')::text, true);
SELECT set_config('storage.operation', 'storage.object.sign', true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('a tenant member who is not on the mail cannot sign its attachment', (SELECT count(*) FROM storage.objects), 0);
SELECT public._dashve_test_expect(
  'a teammate outside the direct chat sees no message notification',
  (SELECT count(*) FROM public.notifications WHERE type = 'message'),
  0
);

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SELECT set_config('storage.operation', 'storage.object.sign', true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('driver A can sign only the sent attachment', (SELECT count(*) FROM storage.objects), 1);
SELECT public._dashve_test_expect('driver A cannot read the draft attachment row', (SELECT count(*) FROM public.mail_attachments), 1);

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SELECT set_config('storage.operation', 'storage.object.sign', true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner B cannot sign tenant A attachments', (SELECT count(*) FROM storage.objects), 0);
SELECT public._dashve_test_expect('owner B still cannot read the attachment row', (SELECT count(*) FROM public.mail_attachments), 0);

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public.send_saved_draft(
  '00000000-0000-4000-8000-0000000000b1',
  (SELECT id FROM _ids WHERE key = 'draft'),
  'Draft note',
  '<p>Not sent</p>',
  'billing',
  NULL,
  ARRAY['00000000-0000-4000-8000-0000000000a2']::uuid[]
);

SELECT public._dashve_test_expect('sending a draft does not create a second message', (SELECT count(*) FROM public.mail_messages), 2);
SELECT public._dashve_test_expect('the sender draft row moved to sent', (SELECT count(*) FROM public.mail_recipients WHERE folder = 'draft'), 0);
SELECT public._dashve_test_expect('the sender has two sent rows', (SELECT count(*) FROM public.mail_recipients WHERE folder = 'sent'), 2);

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SELECT set_config('storage.operation', 'storage.object.sign', true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('driver A can read the message after it is sent', (SELECT count(*) FROM public.mail_messages WHERE id = (SELECT id FROM _ids WHERE key = 'draft')), 1);
SELECT public._dashve_test_expect('driver A received one inbox row for the former draft', (SELECT count(*) FROM public.mail_recipients WHERE folder = 'inbox' AND mail_id = (SELECT id FROM _ids WHERE key = 'draft')), 1);
SELECT public._dashve_test_expect('sending the draft adds one inbox notification', (SELECT count(*) FROM public.notifications WHERE type = 'message'), 3);
SELECT public._dashve_test_expect(
  'mailbox notices stay on the mailbox and the chat notice stays on chat',
  (SELECT count(*) FROM public.notifications WHERE type = 'message' AND href = '/apps/chat'),
  1
);
SELECT public._dashve_test_expect('driver A can sign the attachment after the draft is sent', (SELECT count(*) FROM storage.objects), 2);

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

WITH created AS (
  INSERT INTO public.chat_conversations (tenant_id, type, title, created_by)
  VALUES (
    '00000000-0000-4000-8000-0000000000b1',
    'group',
    'Night dispatch',
    '00000000-0000-4000-8000-0000000000a1'
  )
  RETURNING id
)
INSERT INTO _ids (key, id)
SELECT 'group', id FROM created;

INSERT INTO public.chat_participants (tenant_id, conversation_id, user_id)
SELECT '00000000-0000-4000-8000-0000000000b1', id, '00000000-0000-4000-8000-0000000000a1'
FROM _ids WHERE key = 'group';

INSERT INTO public.chat_participants (tenant_id, conversation_id, user_id)
SELECT '00000000-0000-4000-8000-0000000000b1', id, '00000000-0000-4000-8000-0000000000a2'
FROM _ids WHERE key = 'group';

INSERT INTO public.chat_participants (tenant_id, conversation_id, user_id)
SELECT '00000000-0000-4000-8000-0000000000b1', id, '00000000-0000-4000-8000-0000000000a3'
FROM _ids WHERE key = 'group';

INSERT INTO public.chat_messages (tenant_id, conversation_id, sender_id, body)
SELECT
  '00000000-0000-4000-8000-0000000000b1',
  id,
  '00000000-0000-4000-8000-0000000000a1',
  'Roll at 04:00'
FROM _ids
WHERE key = 'group';

SELECT public._dashve_test_expect(
  'the sender is still not notified for a group message',
  (SELECT count(*) FROM public.notifications WHERE type = 'message' AND user_id = '00000000-0000-4000-8000-0000000000a1'),
  0
);

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a3', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect(
  'every other group participant gets a chat notification',
  (
    SELECT count(*)
    FROM public.notifications
    WHERE type = 'message'
      AND href = '/apps/chat'
      AND tenant_id = '00000000-0000-4000-8000-0000000000b1'
      AND user_id = '00000000-0000-4000-8000-0000000000a3'
      AND sender_id = '00000000-0000-4000-8000-0000000000a1'
      AND title = 'Night dispatch'
      AND body = 'Roll at 04:00'
  ),
  1
);

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner B still sees no chat notifications', (SELECT count(*) FROM public.notifications WHERE type = 'message'), 0);

RESET ROLE;

ROLLBACK;
