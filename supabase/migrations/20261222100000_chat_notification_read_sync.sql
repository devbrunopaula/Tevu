-- Two-way sync between a chat thread and the top-bar envelope.
--
-- Reading a conversation (chat_read_state.marked_unread = false) marks that
-- person's unread type=message notices for the same conversation and tenant.
-- Marking the thread unread restores only the newest of those notices
-- (read = false, read_at = null) so the envelope pulses again.
--
-- The other direction: marking a chat notice read or unread updates that
-- person's chat_read_state. last_read_at moves forward only when an incoming
-- message is still newer than the cursor. A caught-up thread only clears
-- marked_unread. Mailbox notices have no conversation_id and are left alone.
--
-- Triggers run as the caller. public.notifications already lets that person
-- update read and read_at on their own rows, and chat_read_state already lets
-- them update their own cursor. The WHERE clauses repeat tenant_id, user_id,
-- and conversation_id so a row from another tenant cannot be reached.

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS conversation_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conname = 'notifications_conversation_id_fkey'
      AND conrelid = 'public.notifications'::regclass
  ) THEN
    ALTER TABLE public.notifications
      ADD CONSTRAINT notifications_conversation_id_fkey
      FOREIGN KEY (conversation_id) REFERENCES public.chat_conversations (id) ON DELETE SET NULL;
  END IF;
END
$$;

COMMENT ON COLUMN public.notifications.conversation_id IS
  'Chat conversation this message notice belongs to. Null for mailbox, billing, and system rows.';

CREATE INDEX IF NOT EXISTS notifications_chat_conversation_idx
  ON public.notifications (tenant_id, user_id, conversation_id, created_at DESC)
  WHERE type = 'message' AND conversation_id IS NOT NULL;

GRANT SELECT (conversation_id) ON TABLE public.notifications TO authenticated;

-- Existing chat notices store the message id in dedupe_key. Fill conversation_id
-- only when the message is in the same tenant as the notice.
UPDATE public.notifications AS notice
SET conversation_id = message.conversation_id
FROM public.chat_messages AS message
WHERE notice.conversation_id IS NULL
  AND notice.type = 'message'
  AND notice.tenant_id = message.tenant_id
  AND notice.dedupe_key LIKE 'chat-message:' || message.id::text || ':%';

CREATE OR REPLACE FUNCTION public.protect_notifications()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  privileged boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_roles
    WHERE rolname = current_user
      AND (rolsuper OR rolbypassrls)
  )
  INTO privileged;

  IF TG_OP = 'INSERT' THEN
    IF privileged THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'only the service role can create notifications'
      USING ERRCODE = '42501';
  END IF;

  IF privileged THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
    OR NEW.user_id IS DISTINCT FROM OLD.user_id
    OR NEW.type IS DISTINCT FROM OLD.type
    OR NEW.title IS DISTINCT FROM OLD.title
    OR NEW.body IS DISTINCT FROM OLD.body
    OR NEW.href IS DISTINCT FROM OLD.href
    OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
    OR NEW.dedupe_key IS DISTINCT FROM OLD.dedupe_key
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
  THEN
    RAISE EXCEPTION 'only read state can be updated'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.protect_notifications() IS
  'Rejects notification inserts and non-read updates unless the invoker bypasses RLS. conversation_id is part of the row identity.';

CREATE OR REPLACE FUNCTION public.notify_chat_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  conversation_title text;
  sender_name text;
  notice_title text;
  preview text;
  recipient_id uuid;
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT conversation.title
  INTO conversation_title
  FROM public.chat_conversations AS conversation
  WHERE conversation.id = NEW.conversation_id
    AND conversation.tenant_id = NEW.tenant_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(
    NULLIF(btrim(to_jsonb(profile) ->> 'display_name'), ''),
    NULLIF(btrim(profile.full_name), ''),
    NULLIF(btrim(split_part(COALESCE(profile.email, ''), '@', 1)), ''),
    ''
  )
  INTO sender_name
  FROM public.user_profiles AS profile
  WHERE profile.id = NEW.sender_id;

  IF conversation_title IS NOT NULL AND btrim(conversation_title) <> '' THEN
    notice_title := left(btrim(conversation_title), 180);
  ELSIF sender_name IS NOT NULL AND sender_name <> '' THEN
    notice_title := left(sender_name, 180);
  ELSE
    notice_title := 'Message';
  END IF;

  preview := left(
    btrim(regexp_replace(COALESCE(NEW.body, ''), '[[:space:]]+', ' ', 'g')),
    240
  );
  IF preview IS NULL OR preview = '' THEN
    preview := 'New message';
  END IF;

  FOR recipient_id IN
    SELECT participant.user_id
    FROM public.chat_participants AS participant
    WHERE participant.conversation_id = NEW.conversation_id
      AND participant.tenant_id = NEW.tenant_id
      AND participant.user_id IS DISTINCT FROM NEW.sender_id
  LOOP
    BEGIN
      INSERT INTO public.notifications (
        tenant_id,
        user_id,
        type,
        title,
        body,
        href,
        sender_id,
        dedupe_key,
        conversation_id
      )
      VALUES (
        NEW.tenant_id,
        recipient_id,
        'message',
        notice_title,
        preview,
        '/apps/chat',
        NEW.sender_id,
        'chat-message:' || NEW.id::text || ':' || recipient_id::text,
        NEW.conversation_id
      );
    EXCEPTION
      WHEN unique_violation THEN
        NULL;
    END;
  END LOOP;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.notify_chat_message() IS
  'Writes one type=message notification per other chat participant, tagged with conversation_id. href is /apps/chat. The sender is skipped.';

CREATE OR REPLACE FUNCTION public.sync_chat_notices_from_read_state()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  latest_id uuid;
BEGIN
  IF pg_catalog.pg_trigger_depth() > 8 THEN
    RETURN NEW;
  END IF;

  IF NEW.marked_unread THEN
    SELECT notice.id
    INTO latest_id
    FROM public.notifications AS notice
    WHERE notice.user_id = NEW.user_id
      AND notice.tenant_id = NEW.tenant_id
      AND notice.type = 'message'
      AND notice.conversation_id = NEW.conversation_id
    ORDER BY notice.created_at DESC, notice.id DESC
    LIMIT 1;

    IF latest_id IS NOT NULL THEN
      UPDATE public.notifications
      SET read = false,
          read_at = NULL
      WHERE id = latest_id
        AND user_id = NEW.user_id
        AND tenant_id = NEW.tenant_id
        AND conversation_id = NEW.conversation_id
        AND type = 'message'
        AND read = true;
    END IF;

    RETURN NEW;
  END IF;

  UPDATE public.notifications
  SET read = true,
      read_at = COALESCE(read_at, pg_catalog.now())
  WHERE user_id = NEW.user_id
    AND tenant_id = NEW.tenant_id
    AND type = 'message'
    AND conversation_id = NEW.conversation_id
    AND read = false;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.sync_chat_notices_from_read_state() IS
  'When a chat cursor is read, marks that user''s unread notices for the same conversation and tenant. When the cursor is marked unread, restores only the newest notice.';

CREATE OR REPLACE FUNCTION public.sync_chat_read_from_notice()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  latest_incoming timestamptz;
  latest_message uuid;
  has_cursor boolean;
BEGIN
  IF pg_catalog.pg_trigger_depth() > 8 THEN
    RETURN NEW;
  END IF;

  IF NEW.type IS DISTINCT FROM 'message'
    OR NEW.conversation_id IS NULL
    OR NEW.user_id IS NULL
    OR NEW.read IS NOT DISTINCT FROM OLD.read
  THEN
    RETURN NEW;
  END IF;

  IF NOT public.chat_tenant_matches(NEW.conversation_id, NEW.tenant_id) THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.chat_participants AS participant
    WHERE participant.conversation_id = NEW.conversation_id
      AND participant.tenant_id = NEW.tenant_id
      AND participant.user_id = NEW.user_id
  ) THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.chat_read_state AS state
    WHERE state.conversation_id = NEW.conversation_id
      AND state.user_id = NEW.user_id
      AND state.tenant_id = NEW.tenant_id
  )
  INTO has_cursor;

  IF NOT NEW.read THEN
    IF NOT has_cursor THEN
      INSERT INTO public.chat_read_state (tenant_id, conversation_id, user_id, marked_unread)
      VALUES (NEW.tenant_id, NEW.conversation_id, NEW.user_id, true);
    ELSE
      UPDATE public.chat_read_state
      SET marked_unread = true
      WHERE conversation_id = NEW.conversation_id
        AND user_id = NEW.user_id
        AND tenant_id = NEW.tenant_id
        AND marked_unread = false;
    END IF;
    RETURN NEW;
  END IF;

  SELECT message.created_at, message.id
  INTO latest_incoming, latest_message
  FROM public.chat_messages AS message
  WHERE message.conversation_id = NEW.conversation_id
    AND message.tenant_id = NEW.tenant_id
    AND message.sender_id <> NEW.user_id
    AND message.deleted_at IS NULL
    AND message.created_at > COALESCE(
      (
        SELECT state.last_read_at
        FROM public.chat_read_state AS state
        WHERE state.conversation_id = NEW.conversation_id
          AND state.user_id = NEW.user_id
          AND state.tenant_id = NEW.tenant_id
      ),
      '-infinity'::timestamptz
    )
  ORDER BY message.created_at DESC, message.id DESC
  LIMIT 1;

  IF latest_incoming IS NULL THEN
    IF has_cursor THEN
      UPDATE public.chat_read_state
      SET marked_unread = false
      WHERE conversation_id = NEW.conversation_id
        AND user_id = NEW.user_id
        AND tenant_id = NEW.tenant_id
        AND marked_unread = true;
    ELSE
      INSERT INTO public.chat_read_state (tenant_id, conversation_id, user_id, marked_unread)
      VALUES (NEW.tenant_id, NEW.conversation_id, NEW.user_id, false);
    END IF;
    RETURN NEW;
  END IF;

  IF NOT has_cursor THEN
    INSERT INTO public.chat_read_state (
      tenant_id,
      conversation_id,
      user_id,
      marked_unread,
      last_read_at,
      last_read_message_id
    )
    VALUES (
      NEW.tenant_id,
      NEW.conversation_id,
      NEW.user_id,
      false,
      GREATEST(pg_catalog.now(), latest_incoming),
      latest_message
    );
    RETURN NEW;
  END IF;

  UPDATE public.chat_read_state
  SET marked_unread = false,
      last_read_at = GREATEST(pg_catalog.now(), latest_incoming),
      last_read_message_id = latest_message
  WHERE conversation_id = NEW.conversation_id
    AND user_id = NEW.user_id
    AND tenant_id = NEW.tenant_id
    AND (
      marked_unread = true
      OR last_read_at IS NULL
      OR last_read_at < latest_incoming
    );

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.sync_chat_read_from_notice() IS
  'When a chat notice is marked read or unread, updates that user''s cursor in the same tenant. last_read_at advances only past unread incoming messages.';

DROP TRIGGER IF EXISTS trg_chat_read_state_sync_notices ON public.chat_read_state;

CREATE TRIGGER trg_chat_read_state_sync_notices
  AFTER INSERT OR UPDATE OF marked_unread, last_read_at ON public.chat_read_state
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_chat_notices_from_read_state();

DROP TRIGGER IF EXISTS trg_notifications_sync_chat_read ON public.notifications;

CREATE TRIGGER trg_notifications_sync_chat_read
  AFTER UPDATE OF read ON public.notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_chat_read_from_notice();

REVOKE ALL ON FUNCTION public.sync_chat_notices_from_read_state() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_chat_read_from_notice() FROM PUBLIC, anon, authenticated;
