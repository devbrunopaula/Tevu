-- Chat notices and read cursors stay in the same tenant.
-- Apply the mailbox, chat, notification, and
-- 20261222100000_chat_notification_read_sync.sql migrations first. Rolls back.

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
  ('00000000-0000-4000-8000-0000000000a1', 'owner-a-sync@dashve.test', '{"full_name":"Owner A"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a2', 'driver-a-sync@dashve.test', '{"full_name":"Driver A"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a3', 'dispatcher-a-sync@dashve.test', '{"full_name":"Dispatcher A"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a4', 'owner-b-sync@dashve.test', '{"full_name":"Owner B"}'::jsonb),
  ('00000000-0000-4000-8000-0000000000a6', 'driver-b-sync@dashve.test', '{"full_name":"Driver B"}'::jsonb);

INSERT INTO public.tenants (id, name, slug) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'Tenant A Sync', 'tenant-a-notice-sync'),
  ('00000000-0000-4000-8000-0000000000b2', 'Tenant B Sync', 'tenant-b-notice-sync');

INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a2', 'driver', 'active'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a3', 'dispatcher', 'active'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a4', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a6', 'driver', 'active');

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

INSERT INTO _ids (key, id)
SELECT 'other-conversation', public.ensure_direct_conversation(
  '00000000-0000-4000-8000-0000000000b1',
  '00000000-0000-4000-8000-0000000000a3'
);

WITH inserted AS (
  INSERT INTO public.chat_messages (tenant_id, conversation_id, sender_id, body, created_at)
  SELECT
    '00000000-0000-4000-8000-0000000000b1',
    id,
    '00000000-0000-4000-8000-0000000000a1',
    'First ping',
    timestamptz '2026-12-19 15:00:00+00'
  FROM _ids
  WHERE key = 'conversation'
  RETURNING id
)
INSERT INTO _ids (key, id)
SELECT 'message-1', id FROM inserted;

WITH inserted AS (
  INSERT INTO public.chat_messages (tenant_id, conversation_id, sender_id, body, created_at)
  SELECT
    '00000000-0000-4000-8000-0000000000b1',
    id,
    '00000000-0000-4000-8000-0000000000a1',
    'Second ping',
    timestamptz '2026-12-19 16:00:00+00'
  FROM _ids
  WHERE key = 'conversation'
  RETURNING id
)
INSERT INTO _ids (key, id)
SELECT 'message-2', id FROM inserted;

WITH inserted AS (
  INSERT INTO public.chat_messages (tenant_id, conversation_id, sender_id, body, created_at)
  SELECT
    '00000000-0000-4000-8000-0000000000b1',
    id,
    '00000000-0000-4000-8000-0000000000a1',
    'Dispatcher ping',
    timestamptz '2026-12-19 15:30:00+00'
  FROM _ids
  WHERE key = 'other-conversation'
  RETURNING id
)
INSERT INTO _ids (key, id)
SELECT 'message-other', id FROM inserted;

UPDATE public.notifications
SET read = true,
    read_at = now()
WHERE user_id = '00000000-0000-4000-8000-0000000000a2';

RESET ROLE;

SELECT public._dashve_test_expect(
  'owner A cannot mark the driver notice read',
  (
    SELECT count(*)
    FROM public.notifications
    WHERE user_id = '00000000-0000-4000-8000-0000000000a2'
      AND conversation_id = (SELECT id FROM _ids WHERE key = 'conversation')
      AND read = false
  ),
  2
);

SELECT public._dashve_test_expect(
  'the sender does not get a chat notice',
  (
    SELECT count(*)
    FROM public.notifications
    WHERE user_id = '00000000-0000-4000-8000-0000000000a1'
      AND type = 'message'
      AND conversation_id IS NOT NULL
  ),
  0
);

SELECT public._dashve_test_expect(
  'chat notices point at the conversation and the chat screen',
  (
    SELECT count(*)
    FROM public.notifications
    WHERE user_id = '00000000-0000-4000-8000-0000000000a2'
      AND tenant_id = '00000000-0000-4000-8000-0000000000b1'
      AND type = 'message'
      AND href = '/apps/chat'
      AND conversation_id = (SELECT id FROM _ids WHERE key = 'conversation')
  ),
  2
);

SELECT public._dashve_test_expect(
  'the dispatcher thread has its own unread notice',
  (
    SELECT count(*)
    FROM public.notifications
    WHERE user_id = '00000000-0000-4000-8000-0000000000a3'
      AND conversation_id = (SELECT id FROM _ids WHERE key = 'other-conversation')
      AND read = false
  ),
  1
);

UPDATE public.notifications AS notice
SET created_at = timestamptz '2026-12-19 15:00:01+00'
FROM _ids AS message
WHERE message.key = 'message-1'
  AND notice.dedupe_key = 'chat-message:' || message.id::text || ':00000000-0000-4000-8000-0000000000a2';

UPDATE public.notifications AS notice
SET created_at = timestamptz '2026-12-19 16:00:01+00'
FROM _ids AS message
WHERE message.key = 'message-2'
  AND notice.dedupe_key = 'chat-message:' || message.id::text || ':00000000-0000-4000-8000-0000000000a2';

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

UPDATE public.notifications
SET read = true,
    read_at = now()
WHERE id = (
  SELECT notice.id
  FROM public.notifications AS notice
  JOIN _ids AS message ON notice.dedupe_key = 'chat-message:' || message.id::text || ':00000000-0000-4000-8000-0000000000a2'
  WHERE message.key = 'message-1'
);

RESET ROLE;

SELECT public._dashve_test_expect(
  'reading one chat notice clears every unread notice in that conversation',
  (
    SELECT count(*)
    FROM public.notifications
    WHERE user_id = '00000000-0000-4000-8000-0000000000a2'
      AND conversation_id = (SELECT id FROM _ids WHERE key = 'conversation')
      AND read = true
      AND read_at IS NOT NULL
  ),
  2
);

SELECT public._dashve_test_expect(
  'the driver cursor advanced past the incoming messages',
  (
    SELECT count(*)
    FROM public.chat_read_state
    WHERE user_id = '00000000-0000-4000-8000-0000000000a2'
      AND conversation_id = (SELECT id FROM _ids WHERE key = 'conversation')
      AND marked_unread = false
      AND last_read_at >= timestamptz '2026-12-19 16:00:00+00'
  ),
  1
);

SELECT public._dashve_test_expect(
  'the dispatcher notice stayed unread',
  (
    SELECT count(*)
    FROM public.notifications
    WHERE user_id = '00000000-0000-4000-8000-0000000000a3'
      AND read = false
  ),
  1
);

CREATE TEMP TABLE _kept_cursor (last_read_at timestamptz);
INSERT INTO _kept_cursor (last_read_at)
SELECT last_read_at
FROM public.chat_read_state
WHERE user_id = '00000000-0000-4000-8000-0000000000a2'
  AND conversation_id = (SELECT id FROM _ids WHERE key = 'conversation');

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

UPDATE public.chat_read_state
SET marked_unread = true
WHERE user_id = '00000000-0000-4000-8000-0000000000a2'
  AND conversation_id = (SELECT id FROM _ids WHERE key = 'conversation');

RESET ROLE;

SELECT public._dashve_test_expect(
  'mark unread keeps the read cursor',
  (
    SELECT count(*)
    FROM public.chat_read_state AS state
    JOIN _kept_cursor AS kept ON kept.last_read_at = state.last_read_at
    WHERE state.user_id = '00000000-0000-4000-8000-0000000000a2'
      AND state.marked_unread = true
  ),
  1
);

SELECT public._dashve_test_expect(
  'mark unread restores only the newest chat notice',
  (
    SELECT count(*)
    FROM public.notifications
    WHERE user_id = '00000000-0000-4000-8000-0000000000a2'
      AND conversation_id = (SELECT id FROM _ids WHERE key = 'conversation')
      AND read = false
      AND read_at IS NULL
  ),
  1
);

SELECT public._dashve_test_expect(
  'the older chat notice stays read',
  (
    SELECT count(*)
    FROM public.notifications AS notice
    JOIN _ids AS message ON notice.dedupe_key = 'chat-message:' || message.id::text || ':00000000-0000-4000-8000-0000000000a2'
    WHERE message.key = 'message-1'
      AND notice.read = true
  ),
  1
);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

UPDATE public.notifications
SET read = true,
    read_at = now()
WHERE user_id = '00000000-0000-4000-8000-0000000000a2'
  AND tenant_id = '00000000-0000-4000-8000-0000000000b1'
  AND type = 'message'
  AND read = false;

RESET ROLE;

SELECT public._dashve_test_expect(
  'read all messages clears the manual unread flag without moving a caught-up cursor',
  (
    SELECT count(*)
    FROM public.chat_read_state AS state
    JOIN _kept_cursor AS kept ON kept.last_read_at = state.last_read_at
    WHERE state.user_id = '00000000-0000-4000-8000-0000000000a2'
      AND state.conversation_id = (SELECT id FROM _ids WHERE key = 'conversation')
      AND state.marked_unread = false
  ),
  1
);

INSERT INTO public.notifications (tenant_id, user_id, type, title, body, href)
VALUES (
  '00000000-0000-4000-8000-0000000000b1',
  '00000000-0000-4000-8000-0000000000a2',
  'message',
  'Mailbox',
  'A rate confirmation is ready.',
  '/apps/mailbox'
);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

UPDATE public.notifications
SET read = true,
    read_at = now()
WHERE user_id = '00000000-0000-4000-8000-0000000000a2'
  AND href = '/apps/mailbox';

RESET ROLE;

SELECT public._dashve_test_expect(
  'a mailbox notice does not move the chat cursor',
  (
    SELECT count(*)
    FROM public.chat_read_state AS state
    JOIN _kept_cursor AS kept ON kept.last_read_at = state.last_read_at
    WHERE state.user_id = '00000000-0000-4000-8000-0000000000a2'
      AND state.conversation_id = (SELECT id FROM _ids WHERE key = 'conversation')
      AND state.marked_unread = false
  ),
  1
);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a4', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

INSERT INTO _ids (key, id)
SELECT 'conversation-b', public.ensure_direct_conversation(
  '00000000-0000-4000-8000-0000000000b2',
  '00000000-0000-4000-8000-0000000000a6'
);

WITH inserted AS (
  INSERT INTO public.chat_messages (tenant_id, conversation_id, sender_id, body, created_at)
  SELECT
    '00000000-0000-4000-8000-0000000000b2',
    id,
    '00000000-0000-4000-8000-0000000000a4',
    'Tenant B ping',
    timestamptz '2026-12-19 15:10:00+00'
  FROM _ids
  WHERE key = 'conversation-b'
  RETURNING id
)
INSERT INTO _ids (key, id)
SELECT 'message-b', id FROM inserted;

RESET ROLE;

SELECT public._dashve_test_expect(
  'tenant B has its own unread chat notice',
  (
    SELECT count(*)
    FROM public.notifications
    WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'
      AND user_id = '00000000-0000-4000-8000-0000000000a6'
      AND read = false
      AND conversation_id = (SELECT id FROM _ids WHERE key = 'conversation-b')
  ),
  1
);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

UPDATE public.notifications
SET read = true,
    read_at = now()
WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2';

UPDATE public.chat_read_state
SET marked_unread = false,
    last_read_at = timestamptz '2026-12-19 18:00:00+00'
WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2';

RESET ROLE;

SELECT public._dashve_test_expect(
  'driver A cannot read tenant B notices or cursors',
  (
    SELECT count(*)
    FROM public.notifications
    WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'
      AND read = false
  )
  + (
    SELECT count(*)
    FROM public.chat_read_state
    WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'
      AND user_id = '00000000-0000-4000-8000-0000000000a6'
      AND last_read_at IS NULL
  ),
  2
);

UPDATE public.notifications
SET conversation_id = (SELECT id FROM _ids WHERE key = 'conversation-b')
WHERE user_id = '00000000-0000-4000-8000-0000000000a2'
  AND dedupe_key LIKE 'chat-message:' || (SELECT id FROM _ids WHERE key = 'message-2')::text || ':%';

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

UPDATE public.notifications
SET read = false,
    read_at = NULL
WHERE user_id = '00000000-0000-4000-8000-0000000000a2'
  AND conversation_id = (SELECT id FROM _ids WHERE key = 'conversation-b');

DO $retarget$
BEGIN
  UPDATE public.notifications
  SET conversation_id = (SELECT id FROM _ids WHERE key = 'conversation')
  WHERE user_id = '00000000-0000-4000-8000-0000000000a2'
    AND conversation_id = (SELECT id FROM _ids WHERE key = 'conversation-b');
  RAISE EXCEPTION 'driver A retargeted a chat notice';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$retarget$;

RESET ROLE;

SELECT public._dashve_test_expect(
  'a mismatched conversation id does not write the other tenant cursor',
  (
    SELECT count(*)
    FROM public.chat_read_state
    WHERE tenant_id = '00000000-0000-4000-8000-0000000000b2'
      AND user_id = '00000000-0000-4000-8000-0000000000a6'
      AND last_read_at IS NULL
      AND marked_unread = false
  ),
  1
);

SELECT public._dashve_test_expect(
  'driver A chat cursor stayed on the caught-up timestamp',
  (
    SELECT count(*)
    FROM public.chat_read_state AS state
    JOIN _kept_cursor AS kept ON kept.last_read_at = state.last_read_at
    WHERE state.user_id = '00000000-0000-4000-8000-0000000000a2'
      AND state.conversation_id = (SELECT id FROM _ids WHERE key = 'conversation')
  ),
  1
);

ROLLBACK;
