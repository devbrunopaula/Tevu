-- Remove the bell row when an emoji reaction is deleted (Trello #68).

CREATE OR REPLACE FUNCTION public.delete_chat_reaction_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
BEGIN
  DELETE FROM public.notifications
  WHERE tenant_id = OLD.tenant_id
    AND dedupe_key = 'chat-reaction:' || OLD.id::text;

  RETURN OLD;
END;
$$;

COMMENT ON FUNCTION public.delete_chat_reaction_notification() IS
  'Deletes the type=system bell notification tied to a chat_message_reactions row when that reaction is removed.';

DROP TRIGGER IF EXISTS trg_chat_message_reactions_delete_notify ON public.chat_message_reactions;

CREATE TRIGGER trg_chat_message_reactions_delete_notify
  AFTER DELETE ON public.chat_message_reactions
  FOR EACH ROW
  EXECUTE FUNCTION public.delete_chat_reaction_notification();

REVOKE ALL ON FUNCTION public.delete_chat_reaction_notification() FROM PUBLIC, anon, authenticated;