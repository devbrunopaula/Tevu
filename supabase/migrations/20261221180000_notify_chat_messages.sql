-- Chat messages notify the other people in the conversation.
--
-- Mailbox already does this in notify_mail_inbox: a SECURITY DEFINER trigger
-- writes public.notifications, and protect_notifications still rejects inserts
-- from authenticated clients. Chat uses the same path. Each other participant
-- gets one type = 'message' row. The sender does not. Realtime is already
-- publishing public.notifications, so the recipient's envelope pulses on INSERT.
--
-- Direct threads have no title, so the notice is named for the sender.
-- A conversation that has a title (a group) uses that title.
-- href is /apps/chat. Mailbox notices stay on /apps/mailbox.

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

  -- display_name is optional on older databases. to_jsonb omits a missing column.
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
        dedupe_key
      )
      VALUES (
        NEW.tenant_id,
        recipient_id,
        'message',
        notice_title,
        preview,
        '/apps/chat',
        NEW.sender_id,
        'chat-message:' || NEW.id::text || ':' || recipient_id::text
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
  'Writes one type=message notification per other chat participant. href is /apps/chat. The sender is skipped. Duplicate deliveries are ignored.';

DROP TRIGGER IF EXISTS trg_chat_messages_notify ON public.chat_messages;

CREATE TRIGGER trg_chat_messages_notify
  AFTER INSERT ON public.chat_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_chat_message();

REVOKE ALL ON FUNCTION public.notify_chat_message() FROM PUBLIC, anon, authenticated;
