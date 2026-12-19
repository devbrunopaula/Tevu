-- Tenant mailbox and chat.
--
-- Every row carries tenant_id. RLS is enabled and forced. A member of tenant A
-- cannot read or write tenant B's conversations, messages, mail, or files.
-- Inbox delivery also writes a lightweight public.notifications row so the
-- top-bar envelope can open /apps/mailbox?mail=<id>.
--
-- Attachments live in the private mail-attachments bucket. Object names start
-- with the tenant id. Clients read them with short-lived signed URLs.

-- ---------------------------------------------------------------------------
-- Chat
-- ---------------------------------------------------------------------------

CREATE TABLE public.chat_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('direct', 'group')),
  title text CHECK (title IS NULL OR char_length(btrim(title)) > 0),
  created_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_message_at timestamptz
);

COMMENT ON TABLE public.chat_conversations IS
  'Direct or group chat thread. Visible only to participants in the same tenant, plus a platform super admin.';

CREATE TABLE public.chat_participants (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.chat_conversations (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id)
);

COMMENT ON TABLE public.chat_participants IS
  'Membership of a chat thread. tenant_id matches the conversation and is what RLS filters on.';

CREATE TABLE public.chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.chat_conversations (id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(btrim(body)) > 0 AND char_length(body) <= 4000),
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz,
  deleted_at timestamptz
);

COMMENT ON TABLE public.chat_messages IS
  'Chat message body. deleted_at hides a message without removing the row.';

CREATE TABLE public.chat_read_state (
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.chat_conversations (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  last_read_message_id uuid REFERENCES public.chat_messages (id) ON DELETE SET NULL,
  last_read_at timestamptz,
  PRIMARY KEY (conversation_id, user_id)
);

COMMENT ON TABLE public.chat_read_state IS
  'Per-user read cursor for a conversation.';

CREATE INDEX chat_conversations_tenant_last_message_idx
  ON public.chat_conversations (tenant_id, last_message_at DESC NULLS LAST);

CREATE INDEX chat_participants_tenant_user_idx
  ON public.chat_participants (tenant_id, user_id);

CREATE INDEX chat_messages_conversation_created_idx
  ON public.chat_messages (conversation_id, created_at);

CREATE INDEX chat_messages_tenant_idx
  ON public.chat_messages (tenant_id);

CREATE INDEX chat_read_state_tenant_user_idx
  ON public.chat_read_state (tenant_id, user_id);

-- ---------------------------------------------------------------------------
-- Mailbox
-- ---------------------------------------------------------------------------

CREATE TABLE public.mail_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  subject text NOT NULL CHECK (char_length(btrim(subject)) > 0 AND char_length(subject) <= 200),
  body text NOT NULL CHECK (char_length(body) <= 50000),
  label text CHECK (label IS NULL OR label IN ('dispatch', 'billing', 'safety', 'maintenance')),
  parent_id uuid REFERENCES public.mail_messages (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.mail_messages IS
  'Mailbox message. label is the Dispatch, Billing, Safety, or Maintenance category.';

COMMENT ON COLUMN public.mail_messages.label IS
  'dispatch, billing, safety, or maintenance. Null until someone assigns a category.';

CREATE TABLE public.mail_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  mail_id uuid NOT NULL REFERENCES public.mail_messages (id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  folder text NOT NULL CHECK (folder IN ('inbox', 'sent', 'draft', 'trash', 'spam', 'archive')),
  is_read boolean NOT NULL DEFAULT false,
  is_starred boolean NOT NULL DEFAULT false,
  is_important boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (mail_id, recipient_id, folder)
);

COMMENT ON TABLE public.mail_recipients IS
  'Per-person mailbox placement. The sender has a sent or draft row. Each recipient has an inbox or draft row.';

CREATE TABLE public.mail_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  mail_id uuid NOT NULL REFERENCES public.mail_messages (id) ON DELETE CASCADE,
  storage_path text NOT NULL CHECK (char_length(btrim(storage_path)) > 0 AND storage_path LIKE tenant_id::text || '/%'),
  file_name text NOT NULL CHECK (char_length(btrim(file_name)) > 0),
  mime_type text NOT NULL CHECK (char_length(btrim(mime_type)) > 0),
  size_bytes bigint NOT NULL CHECK (size_bytes >= 0 AND size_bytes <= 10485760),
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.mail_attachments IS
  'Metadata for a file in the private mail-attachments bucket. storage_path starts with tenant_id/.';

CREATE INDEX mail_messages_tenant_created_idx
  ON public.mail_messages (tenant_id, created_at DESC);

CREATE INDEX mail_messages_parent_idx
  ON public.mail_messages (parent_id);

CREATE INDEX mail_recipients_recipient_folder_idx
  ON public.mail_recipients (tenant_id, recipient_id, folder);

CREATE INDEX mail_recipients_mail_idx
  ON public.mail_recipients (mail_id);

CREATE INDEX mail_attachments_mail_idx
  ON public.mail_attachments (mail_id);

-- ---------------------------------------------------------------------------
-- Helpers
--
-- SECURITY DEFINER so policies can look up membership without recursive RLS.
-- Each function checks auth.uid() and does not trust user_metadata.
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.is_chat_participant(p_conversation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.chat_participants AS participant
    WHERE participant.conversation_id = p_conversation_id
      AND participant.user_id = (SELECT auth.uid())
  );
$$;

COMMENT ON FUNCTION public.is_chat_participant(uuid) IS
  'True when the signed-in user is a participant of the conversation.';

CREATE FUNCTION public.chat_tenant_matches(p_conversation_id uuid, p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.chat_conversations AS conversation
    WHERE conversation.id = p_conversation_id
      AND conversation.tenant_id = p_tenant_id
  );
$$;

CREATE FUNCTION public.can_access_chat(p_conversation_id uuid, p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT
    public.chat_tenant_matches(p_conversation_id, p_tenant_id)
    AND (
      (SELECT public.is_platform_super_admin())
      OR (
        (SELECT public.is_chat_participant(p_conversation_id))
        AND (SELECT public.has_tenant_role(p_tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
      )
    );
$$;

COMMENT ON FUNCTION public.can_access_chat(uuid, uuid) IS
  'True when the conversation belongs to p_tenant_id and the caller is a participant of that tenant, or a platform super admin.';

CREATE FUNCTION public.caller_can_add_chat_participant(p_conversation_id uuid, p_user_id uuid, p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.chat_conversations AS conversation
    WHERE conversation.id = p_conversation_id
      AND conversation.tenant_id = p_tenant_id
      AND (
        conversation.created_by = (SELECT auth.uid())
        OR (SELECT public.is_chat_participant(p_conversation_id))
      )
      AND EXISTS (
        SELECT 1
        FROM public.tenant_memberships AS membership
        WHERE membership.tenant_id = p_tenant_id
          AND membership.user_id = p_user_id
          AND membership.status = 'active'
      )
      AND (
        (SELECT public.is_platform_super_admin())
        OR (SELECT public.has_tenant_role(p_tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
      )
  );
$$;

CREATE FUNCTION public.can_access_mail(p_mail_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.mail_messages AS message
    WHERE message.id = p_mail_id
      AND (
        (SELECT public.is_platform_super_admin())
        OR (
          (SELECT public.has_tenant_role(message.tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
          AND (
            message.sender_id = (SELECT auth.uid())
            OR EXISTS (
              SELECT 1
              FROM public.mail_recipients AS recipient
              WHERE recipient.mail_id = message.id
                AND recipient.recipient_id = (SELECT auth.uid())
                AND recipient.tenant_id = message.tenant_id
            )
          )
        )
      )
  );
$$;

COMMENT ON FUNCTION public.can_access_mail(uuid) IS
  'True when the signed-in user sent the message or has a recipient row, and belongs to that tenant.';

CREATE FUNCTION public.mail_recipient_allowed(p_mail_id uuid, p_recipient_id uuid, p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.mail_messages AS message
    WHERE message.id = p_mail_id
      AND message.tenant_id = p_tenant_id
      AND message.sender_id = (SELECT auth.uid())
      AND EXISTS (
        SELECT 1
        FROM public.tenant_memberships AS membership
        WHERE membership.tenant_id = p_tenant_id
          AND membership.user_id = p_recipient_id
          AND membership.status = 'active'
      )
      AND (SELECT public.has_tenant_role(p_tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
  );
$$;

COMMENT ON FUNCTION public.mail_recipient_allowed(uuid, uuid, uuid) IS
  'True when the caller sent the message and the recipient is an active member of the same tenant.';

CREATE FUNCTION public.list_tenant_members(p_tenant_id uuid)
RETURNS TABLE (
  user_id uuid,
  full_name text,
  email text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT profile.id, profile.full_name, profile.email
  FROM public.tenant_memberships AS membership
  JOIN public.user_profiles AS profile ON profile.id = membership.user_id
  WHERE membership.tenant_id = p_tenant_id
    AND membership.status = 'active'
    AND (
      (SELECT public.is_platform_super_admin())
      OR (SELECT public.has_tenant_role(p_tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
    );
$$;

COMMENT ON FUNCTION public.list_tenant_members(uuid) IS
  'Active members of one tenant. Empty when the caller is not a member of that tenant.';

CREATE FUNCTION public.ensure_direct_conversation(p_tenant_id uuid, p_other_user_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  caller uuid := auth.uid();
  existing uuid;
BEGIN
  IF caller IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_other_user_id IS NULL OR p_other_user_id = caller THEN
    RAISE EXCEPTION 'choose another person in this tenant' USING ERRCODE = '22023';
  END IF;
  IF NOT COALESCE(public.is_platform_super_admin(), false)
     AND NOT public.has_tenant_role(p_tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]) THEN
    RAISE EXCEPTION 'not a member of this tenant' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.tenant_memberships AS membership
    WHERE membership.tenant_id = p_tenant_id
      AND membership.user_id = p_other_user_id
      AND membership.status = 'active'
  ) THEN
    RAISE EXCEPTION 'that person is not in this tenant' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(
      p_tenant_id::text || ':' || LEAST(caller::text, p_other_user_id::text) || ':' || GREATEST(caller::text, p_other_user_id::text)
    )
  );

  SELECT conversation.id
  INTO existing
  FROM public.chat_conversations AS conversation
  WHERE conversation.tenant_id = p_tenant_id
    AND conversation.type = 'direct'
    AND (
      SELECT count(*)
      FROM public.chat_participants AS participant
      WHERE participant.conversation_id = conversation.id
    ) = 2
    AND EXISTS (
      SELECT 1
      FROM public.chat_participants AS participant
      WHERE participant.conversation_id = conversation.id
        AND participant.user_id = caller
        AND participant.tenant_id = p_tenant_id
    )
    AND EXISTS (
      SELECT 1
      FROM public.chat_participants AS participant
      WHERE participant.conversation_id = conversation.id
        AND participant.user_id = p_other_user_id
        AND participant.tenant_id = p_tenant_id
    )
  LIMIT 1;

  IF existing IS NOT NULL THEN
    RETURN existing;
  END IF;

  INSERT INTO public.chat_conversations (tenant_id, type, created_by)
  VALUES (p_tenant_id, 'direct', caller)
  RETURNING id INTO existing;

  INSERT INTO public.chat_participants (tenant_id, conversation_id, user_id)
  VALUES
    (p_tenant_id, existing, caller),
    (p_tenant_id, existing, p_other_user_id);

  INSERT INTO public.chat_read_state (tenant_id, conversation_id, user_id)
  VALUES
    (p_tenant_id, existing, caller),
    (p_tenant_id, existing, p_other_user_id);

  RETURN existing;
END;
$$;

COMMENT ON FUNCTION public.ensure_direct_conversation(uuid, uuid) IS
  'Opens or creates a direct chat between the caller and another active member of the same tenant.';

CREATE FUNCTION public.deliver_mail(
  p_tenant_id uuid,
  p_subject text,
  p_body text,
  p_label text,
  p_parent_id uuid,
  p_recipient_ids uuid[],
  p_as_draft boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  caller uuid := auth.uid();
  mail_id uuid;
  recipient uuid;
  other_recipients uuid[];
  folder_for_others text;
  folder_for_sender text;
BEGIN
  IF caller IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.has_tenant_role(p_tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]) THEN
    RAISE EXCEPTION 'not a member of this tenant' USING ERRCODE = '42501';
  END IF;
  IF p_subject IS NULL OR char_length(btrim(p_subject)) = 0 OR char_length(p_subject) > 200 THEN
    RAISE EXCEPTION 'subject is required' USING ERRCODE = '22023';
  END IF;
  IF p_body IS NULL OR char_length(p_body) > 50000 THEN
    RAISE EXCEPTION 'message body is too long' USING ERRCODE = '22023';
  END IF;
  IF p_label IS NOT NULL AND p_label NOT IN ('dispatch', 'billing', 'safety', 'maintenance') THEN
    RAISE EXCEPTION 'unknown mail label' USING ERRCODE = '22023';
  END IF;
  IF COALESCE(array_length(p_recipient_ids, 1), 0) < 1 THEN
    RAISE EXCEPTION 'choose at least one recipient' USING ERRCODE = '22023';
  END IF;
  IF p_parent_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.mail_messages AS message
    WHERE message.id = p_parent_id
      AND message.tenant_id = p_tenant_id
      AND (
        message.sender_id = caller
        OR EXISTS (
          SELECT 1
          FROM public.mail_recipients AS recipient_row
          WHERE recipient_row.mail_id = message.id
            AND recipient_row.recipient_id = caller
            AND recipient_row.tenant_id = p_tenant_id
        )
      )
  ) THEN
    RAISE EXCEPTION 'reply target is not in this tenant' USING ERRCODE = '42501';
  END IF;

  FOREACH recipient IN ARRAY p_recipient_ids LOOP
    IF recipient IS NULL OR NOT EXISTS (
      SELECT 1
      FROM public.tenant_memberships AS membership
      WHERE membership.tenant_id = p_tenant_id
        AND membership.user_id = recipient
        AND membership.status = 'active'
    ) THEN
      RAISE EXCEPTION 'a recipient is not in this tenant' USING ERRCODE = '42501';
    END IF;
  END LOOP;

  folder_for_sender := CASE WHEN COALESCE(p_as_draft, false) THEN 'draft' ELSE 'sent' END;
  folder_for_others := CASE WHEN COALESCE(p_as_draft, false) THEN 'draft' ELSE 'inbox' END;

  INSERT INTO public.mail_messages (tenant_id, sender_id, subject, body, label, parent_id)
  VALUES (p_tenant_id, caller, btrim(p_subject), COALESCE(p_body, ''), p_label, p_parent_id)
  RETURNING id INTO mail_id;

  INSERT INTO public.mail_recipients (tenant_id, mail_id, recipient_id, folder, is_read)
  VALUES (p_tenant_id, mail_id, caller, folder_for_sender, true);

  SELECT ARRAY(
    SELECT DISTINCT member_id
    FROM unnest(p_recipient_ids) AS member_id
    WHERE member_id IS DISTINCT FROM caller
  )
  INTO other_recipients;

  IF other_recipients IS NOT NULL THEN
    FOREACH recipient IN ARRAY other_recipients LOOP
      INSERT INTO public.mail_recipients (tenant_id, mail_id, recipient_id, folder, is_read)
      VALUES (p_tenant_id, mail_id, recipient, folder_for_others, false);
    END LOOP;
  END IF;

  RETURN mail_id;
END;
$$;

COMMENT ON FUNCTION public.deliver_mail(uuid, text, text, text, uuid, uuid[], boolean) IS
  'Sends or saves a tenant mail. Inbox rows notify the recipient. Draft rows do not.';

CREATE FUNCTION public.mail_counterparties(p_tenant_id uuid)
RETURNS TABLE (
  mail_id uuid,
  user_id uuid,
  full_name text,
  email text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT recipient.mail_id, recipient.recipient_id, profile.full_name, profile.email
  FROM public.mail_recipients AS recipient
  JOIN public.mail_messages AS message ON message.id = recipient.mail_id AND message.tenant_id = recipient.tenant_id
  JOIN public.user_profiles AS profile ON profile.id = recipient.recipient_id
  WHERE recipient.tenant_id = p_tenant_id
    AND message.sender_id = (SELECT auth.uid())
    AND recipient.recipient_id IS DISTINCT FROM (SELECT auth.uid())
    AND (
      (SELECT public.is_platform_super_admin())
      OR (SELECT public.has_tenant_role(p_tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
    );
$$;

COMMENT ON FUNCTION public.mail_counterparties(uuid) IS
  'People the caller addressed on mail they sent in this tenant. Does not reveal another tenant.';

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.touch_chat_conversation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
BEGIN
  UPDATE public.chat_conversations
  SET last_message_at = NEW.created_at
  WHERE id = NEW.conversation_id
    AND tenant_id = NEW.tenant_id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_chat_messages_touch_conversation
  AFTER INSERT ON public.chat_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_chat_conversation();

CREATE TRIGGER trg_chat_conversations_updated_at
  BEFORE UPDATE ON public.chat_conversations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE FUNCTION public.protect_chat_conversation_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
    OR NEW.created_by IS DISTINCT FROM OLD.created_by
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR NEW.type IS DISTINCT FROM OLD.type
  THEN
    RAISE EXCEPTION 'chat conversation identity cannot change' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_chat_conversations_protect
  BEFORE UPDATE ON public.chat_conversations
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_chat_conversation_update();

CREATE FUNCTION public.protect_chat_participant_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
      OR NEW.user_id IS DISTINCT FROM OLD.user_id
      OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
    THEN
      RAISE EXCEPTION 'chat participant identity cannot change' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF NOT public.chat_tenant_matches(NEW.conversation_id, NEW.tenant_id) THEN
    RAISE EXCEPTION 'chat participant tenant does not match the conversation' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_chat_participants_protect
  BEFORE INSERT OR UPDATE ON public.chat_participants
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_chat_participant_row();

CREATE FUNCTION public.protect_chat_message_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
      OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
      OR NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
      OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
      OR NEW.created_at IS DISTINCT FROM OLD.created_at
    THEN
      RAISE EXCEPTION 'chat message identity cannot change' USING ERRCODE = '42501';
    END IF;
    IF NEW.sender_id IS DISTINCT FROM (SELECT auth.uid())
      AND NOT COALESCE(public.is_platform_super_admin(), false)
    THEN
      RAISE EXCEPTION 'only the sender can edit this message' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF NOT public.chat_tenant_matches(NEW.conversation_id, NEW.tenant_id) THEN
    RAISE EXCEPTION 'chat message tenant does not match the conversation' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_chat_messages_protect
  BEFORE INSERT OR UPDATE ON public.chat_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_chat_message_row();

CREATE FUNCTION public.protect_chat_read_state_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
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
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_chat_read_state_protect
  BEFORE INSERT OR UPDATE ON public.chat_read_state
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_chat_read_state_row();

CREATE FUNCTION public.protect_mail_message_row()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.parent_id IS NOT NULL AND NOT EXISTS (
      SELECT 1
      FROM public.mail_messages AS parent
      WHERE parent.id = NEW.parent_id
        AND parent.tenant_id = NEW.tenant_id
    ) THEN
      RAISE EXCEPTION 'mail reply must stay in the same tenant' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
    OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
  THEN
    RAISE EXCEPTION 'mail identity cannot change' USING ERRCODE = '42501';
  END IF;

  IF NEW.sender_id IS DISTINCT FROM (SELECT auth.uid())
    AND NOT COALESCE(public.is_platform_super_admin(), false)
  THEN
    IF NEW.subject IS DISTINCT FROM OLD.subject
      OR NEW.body IS DISTINCT FROM OLD.body
      OR NEW.parent_id IS DISTINCT FROM OLD.parent_id
    THEN
      RAISE EXCEPTION 'only the sender can edit this message' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.parent_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.mail_messages AS parent
    WHERE parent.id = NEW.parent_id
      AND parent.tenant_id = NEW.tenant_id
  ) THEN
    RAISE EXCEPTION 'mail reply must stay in the same tenant' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_mail_messages_protect
  BEFORE INSERT OR UPDATE ON public.mail_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_mail_message_row();

CREATE FUNCTION public.protect_mail_recipient_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
      OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
      OR NEW.mail_id IS DISTINCT FROM OLD.mail_id
      OR NEW.recipient_id IS DISTINCT FROM OLD.recipient_id
      OR NEW.created_at IS DISTINCT FROM OLD.created_at
    THEN
      RAISE EXCEPTION 'mail recipient identity cannot change' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.mail_messages AS message
    WHERE message.id = NEW.mail_id
      AND message.tenant_id = NEW.tenant_id
  ) THEN
    RAISE EXCEPTION 'mail recipient tenant does not match the message' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_mail_recipients_protect
  BEFORE INSERT OR UPDATE ON public.mail_recipients
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_mail_recipient_row();

CREATE FUNCTION public.protect_mail_attachment_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
BEGIN
  IF NEW.storage_path NOT LIKE NEW.tenant_id::text || '/%' THEN
    RAISE EXCEPTION 'attachment path must stay inside the tenant folder' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.mail_messages AS message
    WHERE message.id = NEW.mail_id
      AND message.tenant_id = NEW.tenant_id
  ) THEN
    RAISE EXCEPTION 'attachment tenant does not match the message' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_mail_attachments_protect
  BEFORE INSERT OR UPDATE ON public.mail_attachments
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_mail_attachment_row();

CREATE FUNCTION public.notify_mail_inbox()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  message_subject text;
  message_body text;
  message_sender uuid;
  preview text;
  notice_title text;
BEGIN
  IF NEW.folder IS DISTINCT FROM 'inbox' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.folder = 'inbox' THEN
    RETURN NEW;
  END IF;

  SELECT message.subject, message.body, message.sender_id
  INTO message_subject, message_body, message_sender
  FROM public.mail_messages AS message
  WHERE message.id = NEW.mail_id
    AND message.tenant_id = NEW.tenant_id;

  IF message_sender IS NULL OR message_sender = NEW.recipient_id THEN
    RETURN NEW;
  END IF;

  preview := left(
    btrim(
      regexp_replace(
        regexp_replace(COALESCE(message_body, ''), '<[^>]*>', ' ', 'g'),
        '[[:space:]]+',
        ' ',
        'g'
      )
    ),
    240
  );
  IF preview IS NULL OR preview = '' THEN
    preview := 'New message';
  END IF;

  notice_title := left(btrim(COALESCE(message_subject, '')), 180);
  IF notice_title IS NULL OR notice_title = '' THEN
    notice_title := 'Message';
  END IF;

  BEGIN
    INSERT INTO public.notifications (tenant_id, user_id, type, title, body, href, sender_id, dedupe_key)
    VALUES (
      NEW.tenant_id,
      NEW.recipient_id,
      'message',
      notice_title,
      preview,
      '/apps/mailbox?mail=' || NEW.mail_id::text,
      message_sender,
      'mail-message:' || NEW.mail_id::text || ':' || NEW.recipient_id::text
    );
  EXCEPTION
    WHEN unique_violation THEN
      NULL;
  END;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.notify_mail_inbox() IS
  'Writes a type=message notification when a mailbox row lands in inbox. Existing messages without a mail id are left untouched.';

CREATE TRIGGER trg_mail_recipients_notify
  AFTER INSERT OR UPDATE OF folder ON public.mail_recipients
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_mail_inbox();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

ALTER TABLE public.chat_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_conversations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.chat_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_participants FORCE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages FORCE ROW LEVEL SECURITY;
ALTER TABLE public.chat_read_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_read_state FORCE ROW LEVEL SECURITY;
ALTER TABLE public.mail_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mail_messages FORCE ROW LEVEL SECURITY;
ALTER TABLE public.mail_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mail_recipients FORCE ROW LEVEL SECURITY;
ALTER TABLE public.mail_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mail_attachments FORCE ROW LEVEL SECURITY;

CREATE POLICY chat_conversations_select
  ON public.chat_conversations
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.is_platform_super_admin())
    OR (SELECT public.can_access_chat(id, tenant_id))
    OR (
      created_by = (SELECT auth.uid())
      AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
    )
  );

CREATE POLICY chat_conversations_insert
  ON public.chat_conversations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    created_by = (SELECT auth.uid())
    AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
  );

CREATE POLICY chat_conversations_update
  ON public.chat_conversations
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.can_access_chat(id, tenant_id)))
  WITH CHECK ((SELECT public.can_access_chat(id, tenant_id)));

CREATE POLICY chat_participants_select
  ON public.chat_participants
  FOR SELECT
  TO authenticated
  USING ((SELECT public.can_access_chat(conversation_id, tenant_id)));

CREATE POLICY chat_participants_insert
  ON public.chat_participants
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.caller_can_add_chat_participant(conversation_id, user_id, tenant_id)));

CREATE POLICY chat_messages_select
  ON public.chat_messages
  FOR SELECT
  TO authenticated
  USING ((SELECT public.can_access_chat(conversation_id, tenant_id)));

CREATE POLICY chat_messages_insert
  ON public.chat_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_id = (SELECT auth.uid())
    AND deleted_at IS NULL
    AND edited_at IS NULL
    AND (SELECT public.can_access_chat(conversation_id, tenant_id))
  );

CREATE POLICY chat_messages_update
  ON public.chat_messages
  FOR UPDATE
  TO authenticated
  USING (
    sender_id = (SELECT auth.uid())
    AND (SELECT public.can_access_chat(conversation_id, tenant_id))
  )
  WITH CHECK (
    sender_id = (SELECT auth.uid())
    AND (SELECT public.can_access_chat(conversation_id, tenant_id))
  );

CREATE POLICY chat_read_state_select
  ON public.chat_read_state
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND (SELECT public.can_access_chat(conversation_id, tenant_id))
  );

CREATE POLICY chat_read_state_insert
  ON public.chat_read_state
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (SELECT public.can_access_chat(conversation_id, tenant_id))
  );

CREATE POLICY chat_read_state_update
  ON public.chat_read_state
  FOR UPDATE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND (SELECT public.can_access_chat(conversation_id, tenant_id))
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (SELECT public.can_access_chat(conversation_id, tenant_id))
  );

CREATE POLICY mail_messages_select
  ON public.mail_messages
  FOR SELECT
  TO authenticated
  USING ((SELECT public.can_access_mail(id)));

CREATE POLICY mail_messages_insert
  ON public.mail_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_id = (SELECT auth.uid())
    AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
  );

CREATE POLICY mail_messages_update
  ON public.mail_messages
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.can_access_mail(id)))
  WITH CHECK ((SELECT public.can_access_mail(id)));

CREATE POLICY mail_recipients_select
  ON public.mail_recipients
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.is_platform_super_admin())
    OR (
      recipient_id = (SELECT auth.uid())
      AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
    )
  );

CREATE POLICY mail_recipients_insert
  ON public.mail_recipients
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.mail_recipient_allowed(mail_id, recipient_id, tenant_id)));

CREATE POLICY mail_recipients_update
  ON public.mail_recipients
  FOR UPDATE
  TO authenticated
  USING (
    recipient_id = (SELECT auth.uid())
    AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
  )
  WITH CHECK (
    recipient_id = (SELECT auth.uid())
    AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
  );

CREATE POLICY mail_recipients_delete
  ON public.mail_recipients
  FOR DELETE
  TO authenticated
  USING (
    recipient_id = (SELECT auth.uid())
    AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
  );

CREATE POLICY mail_attachments_select
  ON public.mail_attachments
  FOR SELECT
  TO authenticated
  USING ((SELECT public.can_access_mail(mail_id)));

CREATE POLICY mail_attachments_insert
  ON public.mail_attachments
  FOR INSERT
  TO authenticated
  WITH CHECK (
    storage_path LIKE tenant_id::text || '/%'
    AND (SELECT public.mail_recipient_allowed(mail_id, (SELECT auth.uid()), tenant_id))
  );

-- The sender's own recipient row is folder sent/draft, so mail_recipient_allowed
-- requires sender_id = auth.uid(). That matches attachment inserts.

CREATE POLICY mail_attachments_delete
  ON public.mail_attachments
  FOR DELETE
  TO authenticated
  USING (
    (SELECT public.mail_recipient_allowed(mail_id, (SELECT auth.uid()), tenant_id))
  );

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.is_chat_participant(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chat_tenant_matches(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_access_chat(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.caller_can_add_chat_participant(uuid, uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_access_mail(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mail_recipient_allowed(uuid, uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_tenant_members(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ensure_direct_conversation(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.deliver_mail(uuid, text, text, text, uuid, uuid[], boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mail_counterparties(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.touch_chat_conversation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_chat_conversation_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_chat_participant_row() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_chat_message_row() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_chat_read_state_row() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_mail_message_row() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_mail_recipient_row() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_mail_attachment_row() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_mail_inbox() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.is_chat_participant(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.chat_tenant_matches(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_chat(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.caller_can_add_chat_participant(uuid, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_mail(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mail_recipient_allowed(uuid, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_tenant_members(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_direct_conversation(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.deliver_mail(uuid, text, text, text, uuid, uuid[], boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mail_counterparties(uuid) TO authenticated;

REVOKE ALL ON TABLE public.chat_conversations FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.chat_participants FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.chat_messages FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.chat_read_state FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.mail_messages FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.mail_recipients FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.mail_attachments FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE ON TABLE public.chat_conversations TO authenticated;
GRANT SELECT, INSERT ON TABLE public.chat_participants TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.chat_messages TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.chat_read_state TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.mail_messages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.mail_recipients TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.mail_attachments TO authenticated;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.chat_conversations TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.chat_participants TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.chat_messages TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.chat_read_state TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.mail_messages TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.mail_recipients TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.mail_attachments TO service_role;
    GRANT EXECUTE ON FUNCTION public.list_tenant_members(uuid) TO service_role;
    GRANT EXECUTE ON FUNCTION public.ensure_direct_conversation(uuid, uuid) TO service_role;
    GRANT EXECUTE ON FUNCTION public.deliver_mail(uuid, text, text, text, uuid, uuid[], boolean) TO service_role;
    GRANT EXECUTE ON FUNCTION public.mail_counterparties(uuid) TO service_role;
  END IF;
END
$grants$;

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------

ALTER TABLE public.chat_messages REPLICA IDENTITY FULL;
ALTER TABLE public.chat_conversations REPLICA IDENTITY FULL;
ALTER TABLE public.mail_messages REPLICA IDENTITY FULL;
ALTER TABLE public.mail_recipients REPLICA IDENTITY FULL;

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
    SELECT 1 FROM pg_catalog.pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chat_messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chat_conversations'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_conversations;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'mail_messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.mail_messages;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'mail_recipients'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.mail_recipients;
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- Private attachment bucket. Skipped when the Storage schema is absent.
-- ---------------------------------------------------------------------------

DO $storage$
BEGIN
  IF to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL THEN
    RAISE NOTICE 'storage schema is not present; skipping mail-attachments bucket policies';
    RETURN;
  END IF;

  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES (
    'mail-attachments',
    'mail-attachments',
    false,
    10485760,
    ARRAY[
      'image/jpeg',
      'image/png',
      'image/gif',
      'image/webp',
      'application/pdf',
      'application/zip',
      'application/x-zip-compressed',
      'text/plain',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ]::text[]
  )
  ON CONFLICT (id) DO UPDATE
    SET public = false,
        file_size_limit = EXCLUDED.file_size_limit,
        allowed_mime_types = EXCLUDED.allowed_mime_types;

  IF to_regproc('storage.allow_any_operation') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'mail_attachments_storage_select'
    ) THEN
      EXECUTE $policy$
        CREATE POLICY mail_attachments_storage_select
          ON storage.objects
          FOR SELECT
          TO authenticated
          USING (
            bucket_id = 'mail-attachments'
            AND (
              (SELECT public.is_platform_super_admin())
              OR (
                (storage.foldername(name))[1] IN (
                  SELECT active_tenant.tenant_id::text
                  FROM public.user_tenant_ids() AS active_tenant(tenant_id)
                )
                AND (SELECT public.has_tenant_role(
                  public.storage_tenant_id(name),
                  ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]
                ))
              )
            )
            AND storage.allow_any_operation(ARRAY['storage.object.sign', 'storage.object.sign_many', 'storage.object.delete_many']::text[])
          )
      $policy$;
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'mail_attachments_storage_select'
    ) THEN
      EXECUTE $policy$
        CREATE POLICY mail_attachments_storage_select
          ON storage.objects
          FOR SELECT
          TO authenticated
          USING (
            bucket_id = 'mail-attachments'
            AND (
              (SELECT public.is_platform_super_admin())
              OR (
                (storage.foldername(name))[1] IN (
                  SELECT active_tenant.tenant_id::text
                  FROM public.user_tenant_ids() AS active_tenant(tenant_id)
                )
                AND (SELECT public.has_tenant_role(
                  public.storage_tenant_id(name),
                  ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]
                ))
              )
            )
          )
      $policy$;
    END IF;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'mail_attachments_storage_insert'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY mail_attachments_storage_insert
        ON storage.objects
        FOR INSERT
        TO authenticated
        WITH CHECK (
          bucket_id = 'mail-attachments'
          AND lower(storage.extension(name)) IN ('pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'zip', 'txt', 'doc', 'docx', 'xls', 'xlsx')
          AND (
            owner_id IS NULL
            OR owner_id = (SELECT auth.uid()::text)
          )
          AND (
            (SELECT public.is_platform_super_admin())
            OR (
              (storage.foldername(name))[1] IN (
                SELECT active_tenant.tenant_id::text
                FROM public.user_tenant_ids() AS active_tenant(tenant_id)
              )
              AND (SELECT public.has_tenant_role(
                public.storage_tenant_id(name),
                ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]
              ))
            )
          )
        )
    $policy$;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'mail_attachments_storage_delete'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY mail_attachments_storage_delete
        ON storage.objects
        FOR DELETE
        TO authenticated
        USING (
          bucket_id = 'mail-attachments'
          AND (
            (SELECT public.is_platform_super_admin())
            OR (
              owner_id = (SELECT auth.uid()::text)
              AND (SELECT public.has_tenant_role(
                public.storage_tenant_id(name),
                ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]
              ))
            )
          )
        )
    $policy$;
  END IF;
END
$storage$;
