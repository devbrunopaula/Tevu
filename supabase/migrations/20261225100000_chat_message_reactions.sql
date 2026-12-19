-- Per-message emoji reactions scoped by tenant and guarded by chat participation.

CREATE TABLE public.chat_message_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  message_id uuid NOT NULL REFERENCES public.chat_messages (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  emoji text NOT NULL CHECK (char_length(btrim(emoji)) > 0 AND char_length(emoji) <= 16),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (message_id, user_id, emoji)
);

COMMENT ON TABLE public.chat_message_reactions IS
  'One row per user emoji on a chat message. Toggle removes the row.';

CREATE INDEX chat_message_reactions_message_idx
  ON public.chat_message_reactions (message_id);

CREATE INDEX chat_message_reactions_tenant_idx
  ON public.chat_message_reactions (tenant_id);

CREATE OR REPLACE FUNCTION public.protect_chat_message_reaction_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  msg_tenant uuid;
  msg_conversation uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
      OR NEW.message_id IS DISTINCT FROM OLD.message_id
      OR NEW.user_id IS DISTINCT FROM OLD.user_id
      OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
      OR NEW.emoji IS DISTINCT FROM OLD.emoji
      OR NEW.created_at IS DISTINCT FROM OLD.created_at
    THEN
      RAISE EXCEPTION 'chat reaction identity cannot change' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.user_id IS DISTINCT FROM (SELECT auth.uid())
    AND NOT COALESCE(public.is_platform_super_admin(), false)
  THEN
    RAISE EXCEPTION 'chat reactions must be owned by the caller' USING ERRCODE = '42501';
  END IF;

  SELECT message.tenant_id, message.conversation_id
  INTO msg_tenant, msg_conversation
  FROM public.chat_messages AS message
  WHERE message.id = NEW.message_id
    AND message.deleted_at IS NULL;

  IF msg_tenant IS NULL OR msg_conversation IS NULL THEN
    RAISE EXCEPTION 'chat reaction message is missing' USING ERRCODE = '42501';
  END IF;

  IF NEW.tenant_id IS DISTINCT FROM msg_tenant THEN
    NEW.tenant_id := msg_tenant;
  END IF;

  IF NOT public.chat_tenant_matches(msg_conversation, NEW.tenant_id) THEN
    RAISE EXCEPTION 'chat reaction tenant does not match the conversation' USING ERRCODE = '42501';
  END IF;

  IF NOT (SELECT public.can_access_chat(msg_conversation, NEW.tenant_id)) THEN
    RAISE EXCEPTION 'caller cannot react in this conversation' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.protect_chat_message_reaction_row() IS
  'Pins reactions to the message tenant, conversation access, and auth.uid().';

CREATE TRIGGER trg_chat_message_reactions_protect
  BEFORE INSERT OR UPDATE ON public.chat_message_reactions
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_chat_message_reaction_row();

ALTER TABLE public.chat_message_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_message_reactions FORCE ROW LEVEL SECURITY;

CREATE POLICY chat_message_reactions_select
  ON public.chat_message_reactions
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.is_platform_super_admin())
    OR EXISTS (
      SELECT 1
      FROM public.chat_messages AS message
      WHERE message.id = message_id
        AND message.tenant_id = chat_message_reactions.tenant_id
        AND (SELECT public.can_access_chat(message.conversation_id, message.tenant_id))
    )
  );

CREATE POLICY chat_message_reactions_insert
  ON public.chat_message_reactions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.chat_messages AS message
      WHERE message.id = message_id
        AND message.tenant_id = chat_message_reactions.tenant_id
        AND message.deleted_at IS NULL
        AND (SELECT public.can_access_chat(message.conversation_id, message.tenant_id))
    )
  );

CREATE POLICY chat_message_reactions_delete
  ON public.chat_message_reactions
  FOR DELETE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.chat_messages AS message
      WHERE message.id = message_id
        AND message.tenant_id = chat_message_reactions.tenant_id
        AND (SELECT public.can_access_chat(message.conversation_id, message.tenant_id))
    )
  );

REVOKE ALL ON FUNCTION public.protect_chat_message_reaction_row() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.chat_message_reactions FROM PUBLIC, anon;
GRANT SELECT, INSERT, DELETE ON TABLE public.chat_message_reactions TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, DELETE ON TABLE public.chat_message_reactions TO service_role;
  END IF;
END
$$;

ALTER TABLE public.chat_message_reactions REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_publication
    WHERE pubname = 'supabase_realtime'
  ) AND NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'chat_message_reactions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_message_reactions;
  END IF;
END
$$;