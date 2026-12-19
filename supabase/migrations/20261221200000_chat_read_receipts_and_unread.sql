-- iPhone-style read receipts and manual unread.
--
-- chat_read_state already stores one cursor per (conversation, user).
-- marked_unread lets someone flag a thread without moving last_read_at, so the
-- other person's "Read" receipt stays. peer_user_id names the other person in a
-- direct thread. That person may SELECT the row (and subscribe to it) only when
-- they belong to the row's tenant and are a participant of that conversation.
--
-- Realtime filters on peer_user_id, so the table is in supabase_realtime with
-- replica identity full. Filtered UPDATE payloads then include every column.

ALTER TABLE public.chat_read_state
  ADD COLUMN IF NOT EXISTS marked_unread boolean NOT NULL DEFAULT false;

ALTER TABLE public.chat_read_state
  ADD COLUMN IF NOT EXISTS peer_user_id uuid REFERENCES auth.users (id) ON DELETE SET NULL;

COMMENT ON COLUMN public.chat_read_state.marked_unread IS
  'Manual unread flag. Does not change last_read_at, so the peer read receipt stays.';

COMMENT ON COLUMN public.chat_read_state.peer_user_id IS
  'The other participant in a direct conversation. They may read this cursor. Null for groups.';

-- Fill and guard peer_user_id. Identity columns still cannot move, and a peer
-- must be the other person in this same conversation.
CREATE OR REPLACE FUNCTION public.protect_chat_read_state_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  other_user uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
      OR NEW.user_id IS DISTINCT FROM OLD.user_id
      OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
    THEN
      RAISE EXCEPTION 'chat read state identity cannot change' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NOT public.chat_tenant_matches(NEW.conversation_id, NEW.tenant_id) THEN
    RAISE EXCEPTION 'chat read state tenant does not match the conversation' USING ERRCODE = '42501';
  END IF;

  IF NEW.peer_user_id IS NULL THEN
    SELECT participant.user_id
    INTO other_user
    FROM public.chat_participants AS participant
    JOIN public.chat_conversations AS conversation
      ON conversation.id = participant.conversation_id
     AND conversation.tenant_id = participant.tenant_id
    WHERE participant.conversation_id = NEW.conversation_id
      AND participant.tenant_id = NEW.tenant_id
      AND participant.user_id <> NEW.user_id
      AND conversation.type = 'direct'
      AND (
        SELECT count(*)
        FROM public.chat_participants AS extra
        WHERE extra.conversation_id = NEW.conversation_id
          AND extra.tenant_id = NEW.tenant_id
          AND extra.user_id <> NEW.user_id
      ) = 1;

    IF other_user IS NOT NULL THEN
      NEW.peer_user_id := other_user;
    END IF;
  END IF;

  IF NEW.peer_user_id IS NOT NULL THEN
    IF NEW.peer_user_id = NEW.user_id THEN
      RAISE EXCEPTION 'chat read state peer cannot be the reader' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM public.chat_participants AS participant
      WHERE participant.conversation_id = NEW.conversation_id
        AND participant.tenant_id = NEW.tenant_id
        AND participant.user_id = NEW.peer_user_id
    ) THEN
      RAISE EXCEPTION 'chat read state peer is not in this conversation' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.protect_chat_read_state_row() IS
  'Keeps a read cursor in its conversation and tenant, and limits peer_user_id to the other direct participant.';

-- Existing direct threads were inserted before peer_user_id existed.
UPDATE public.chat_read_state AS state
SET peer_user_id = other.user_id
FROM public.chat_participants AS other
JOIN public.chat_conversations AS conversation
  ON conversation.id = other.conversation_id
 AND conversation.tenant_id = other.tenant_id
 AND conversation.type = 'direct'
WHERE state.peer_user_id IS NULL
  AND other.conversation_id = state.conversation_id
  AND other.tenant_id = state.tenant_id
  AND other.user_id <> state.user_id
  AND NOT EXISTS (
    SELECT 1
    FROM public.chat_participants AS extra
    WHERE extra.conversation_id = state.conversation_id
      AND extra.tenant_id = state.tenant_id
      AND extra.user_id <> state.user_id
      AND extra.user_id <> other.user_id
  );

CREATE INDEX IF NOT EXISTS chat_read_state_peer_tenant_idx
  ON public.chat_read_state (peer_user_id, tenant_id)
  WHERE peer_user_id IS NOT NULL;

-- A participant can read the other person's cursor for a shared conversation
-- in a tenant they belong to. Own-row policies are unchanged. Writes stay
-- limited to user_id = auth.uid().
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'chat_read_state'
      AND policyname = 'chat_read_state_select_peer'
  ) THEN
    CREATE POLICY chat_read_state_select_peer
      ON public.chat_read_state
      FOR SELECT
      TO authenticated
      USING (
        peer_user_id = (SELECT auth.uid())
        AND tenant_id IN (SELECT public.user_tenant_ids())
        AND (SELECT public.chat_tenant_matches(conversation_id, tenant_id))
        AND (SELECT public.is_chat_participant(conversation_id))
      );
  END IF;
END
$$;

COMMENT ON POLICY chat_read_state_select_peer ON public.chat_read_state IS
  'Read the peer cursor only when peer_user_id is the caller, the row tenant is one of the caller''s active tenants, and the caller is in that conversation.';

ALTER TABLE public.chat_read_state REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_publication
    WHERE pubname = 'supabase_realtime'
  ) THEN
    RAISE EXCEPTION 'publication supabase_realtime does not exist';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'chat_read_state'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_read_state;
  END IF;
END
$$;
