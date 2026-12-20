-- Bell notification when someone reacts to another person's chat message.
-- Adds only; self-reacts are blocked in the app and skipped here.

CREATE OR REPLACE FUNCTION public.notify_chat_message_reaction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  message_sender_id uuid;
  message_conversation_id uuid;
  reactor_name text;
  href text;
BEGIN
  SELECT message.sender_id, message.conversation_id
  INTO message_sender_id, message_conversation_id
  FROM public.chat_messages AS message
  WHERE message.id = NEW.message_id
    AND message.tenant_id = NEW.tenant_id
    AND message.deleted_at IS NULL;

  IF NOT FOUND OR message_sender_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id IS NOT DISTINCT FROM message_sender_id THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(
    NULLIF(btrim(to_jsonb(profile) ->> 'display_name'), ''),
    NULLIF(btrim(profile.full_name), ''),
    NULLIF(btrim(split_part(COALESCE(profile.email, ''), '@', 1)), ''),
  'Someone')
  INTO reactor_name
  FROM public.user_profiles AS profile
  WHERE profile.id = NEW.user_id;

  href := '/apps/chat?contact=' || NEW.user_id::text || '&message=' || NEW.message_id::text;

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
      message_sender_id,
      'system',
      left(reactor_name, 180),
      'Reacted ' || NEW.emoji || ' to your message',
      href,
      NEW.user_id,
      'chat-reaction:' || NEW.id::text,
      message_conversation_id
    );
  EXCEPTION
    WHEN unique_violation THEN
      NULL;
  END;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.notify_chat_message_reaction() IS
  'Writes one type=system bell notification for the message author when another participant adds an emoji reaction. Self-reacts are skipped.';

DROP TRIGGER IF EXISTS trg_chat_message_reactions_notify ON public.chat_message_reactions;

CREATE TRIGGER trg_chat_message_reactions_notify
  AFTER INSERT ON public.chat_message_reactions
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_chat_message_reaction();

REVOKE ALL ON FUNCTION public.notify_chat_message_reaction() FROM PUBLIC, anon, authenticated;