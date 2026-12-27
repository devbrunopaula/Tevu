-- Remember who was To and who was Cc.
--
-- Drafts and sent mail both keep the split, so reopening a draft or choosing
-- Reply All can restore the same people. Every id must be an active member of
-- the message's tenant. The signed-in user is never stored as To or Cc.

ALTER TABLE public.mail_messages
  ADD COLUMN IF NOT EXISTS to_recipient_ids uuid[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS cc_recipient_ids uuid[] NOT NULL DEFAULT '{}';

COMMENT ON COLUMN public.mail_messages.to_recipient_ids IS
  'Primary To people. Active members of this tenant. Kept on drafts and sent mail.';

COMMENT ON COLUMN public.mail_messages.cc_recipient_ids IS
  'Cc people. Active members of this tenant. Kept on drafts and sent mail so Reply All can restore them.';

UPDATE public.mail_messages AS message
SET to_recipient_ids = COALESCE((
  SELECT array_agg(DISTINCT member_id)
  FROM unnest(message.draft_recipient_ids) AS member_id
  WHERE member_id IS NOT NULL
    AND member_id IS DISTINCT FROM message.sender_id
), '{}'::uuid[])
WHERE COALESCE(cardinality(message.to_recipient_ids), 0) = 0
  AND COALESCE(cardinality(message.draft_recipient_ids), 0) > 0;

CREATE OR REPLACE FUNCTION public.protect_mail_message_row()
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
      OR NEW.draft_recipient_ids IS DISTINCT FROM OLD.draft_recipient_ids
      OR NEW.to_recipient_ids IS DISTINCT FROM OLD.to_recipient_ids
      OR NEW.cc_recipient_ids IS DISTINCT FROM OLD.cc_recipient_ids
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

-- Splits To and Cc and rejects anyone who is not an active member of the tenant.
-- Not granted to clients. deliver_mail, save_mail_draft, and send_saved_draft call it.
CREATE OR REPLACE FUNCTION public.mail_collect_recipients(
  p_tenant_id uuid,
  p_caller uuid,
  p_recipient_ids uuid[],
  p_cc_ids uuid[]
)
RETURNS TABLE (
  stored_ids uuid[],
  to_ids uuid[],
  cc_ids uuid[],
  other_ids uuid[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  recipient uuid;
  stored uuid[];
  copied uuid[];
  primary_ids uuid[];
  others uuid[];
BEGIN
  SELECT ARRAY(
    SELECT DISTINCT member_id
    FROM unnest(COALESCE(p_recipient_ids, '{}'::uuid[]) || COALESCE(p_cc_ids, '{}'::uuid[])) AS member_id
    WHERE member_id IS NOT NULL
  )
  INTO stored;

  IF COALESCE(array_length(stored, 1), 0) < 1 THEN
    RAISE EXCEPTION 'choose at least one recipient' USING ERRCODE = '22023';
  END IF;

  FOREACH recipient IN ARRAY stored LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM public.tenant_memberships AS membership
      WHERE membership.tenant_id = p_tenant_id
        AND membership.user_id = recipient
        AND membership.status = 'active'
    ) THEN
      RAISE EXCEPTION 'a recipient is not in this tenant' USING ERRCODE = '42501';
    END IF;
  END LOOP;

  SELECT ARRAY(
    SELECT DISTINCT member_id
    FROM unnest(COALESCE(p_cc_ids, '{}'::uuid[])) AS member_id
    WHERE member_id IS NOT NULL
      AND member_id IS DISTINCT FROM p_caller
  )
  INTO copied;

  SELECT ARRAY(
    SELECT DISTINCT member_id
    FROM unnest(stored) AS member_id
    WHERE member_id IS DISTINCT FROM p_caller
      AND NOT (member_id = ANY(COALESCE(copied, '{}'::uuid[])))
  )
  INTO primary_ids;

  IF COALESCE(array_length(primary_ids, 1), 0) < 1 THEN
    RAISE EXCEPTION 'choose at least one recipient' USING ERRCODE = '22023';
  END IF;

  SELECT ARRAY(
    SELECT DISTINCT member_id
    FROM unnest(stored) AS member_id
    WHERE member_id IS DISTINCT FROM p_caller
  )
  INTO others;

  stored_ids := COALESCE(stored, '{}'::uuid[]);
  to_ids := COALESCE(primary_ids, '{}'::uuid[]);
  cc_ids := COALESCE(copied, '{}'::uuid[]);
  other_ids := COALESCE(others, '{}'::uuid[]);
  RETURN NEXT;
END;
$$;

COMMENT ON FUNCTION public.mail_collect_recipients(uuid, uuid, uuid[], uuid[]) IS
  'Active To and Cc members of one tenant. Cc ids are copied; everyone else except the sender is To.';

DROP FUNCTION IF EXISTS public.deliver_mail(uuid, text, text, text, uuid, uuid[], boolean);

CREATE FUNCTION public.deliver_mail(
  p_tenant_id uuid,
  p_subject text,
  p_body text,
  p_label text,
  p_parent_id uuid,
  p_recipient_ids uuid[],
  p_as_draft boolean,
  p_cc_ids uuid[] DEFAULT '{}'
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
  stored_recipients uuid[];
  to_ids uuid[];
  cc_ids uuid[];
  other_recipients uuid[];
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

  SELECT collected.stored_ids, collected.to_ids, collected.cc_ids, collected.other_ids
  INTO stored_recipients, to_ids, cc_ids, other_recipients
  FROM public.mail_collect_recipients(p_tenant_id, caller, p_recipient_ids, p_cc_ids) AS collected;

  INSERT INTO public.mail_messages (
    tenant_id, sender_id, subject, body, label, parent_id, draft_recipient_ids, to_recipient_ids, cc_recipient_ids
  )
  VALUES (
    p_tenant_id,
    caller,
    btrim(p_subject),
    COALESCE(p_body, ''),
    p_label,
    p_parent_id,
    CASE WHEN COALESCE(p_as_draft, false) THEN COALESCE(stored_recipients, '{}'::uuid[]) ELSE '{}'::uuid[] END,
    COALESCE(to_ids, '{}'::uuid[]),
    COALESCE(cc_ids, '{}'::uuid[])
  )
  RETURNING id INTO mail_id;

  INSERT INTO public.mail_recipients (tenant_id, mail_id, recipient_id, folder, is_read)
  VALUES (
    p_tenant_id,
    mail_id,
    caller,
    CASE WHEN COALESCE(p_as_draft, false) THEN 'draft' ELSE 'sent' END,
    true
  );

  IF NOT COALESCE(p_as_draft, false) AND other_recipients IS NOT NULL THEN
    FOREACH recipient IN ARRAY other_recipients LOOP
      INSERT INTO public.mail_recipients (tenant_id, mail_id, recipient_id, folder, is_read)
      VALUES (p_tenant_id, mail_id, recipient, 'inbox', false);
    END LOOP;
  END IF;

  RETURN mail_id;
END;
$$;

COMMENT ON FUNCTION public.deliver_mail(uuid, text, text, text, uuid, uuid[], boolean, uuid[]) IS
  'Sends mail or saves a private draft. To and Cc stay on the message. A draft does not create recipient rows for other people.';

DROP FUNCTION IF EXISTS public.save_mail_draft(uuid, uuid, text, text, text, uuid, uuid[]);

CREATE FUNCTION public.save_mail_draft(
  p_tenant_id uuid,
  p_mail_id uuid,
  p_subject text,
  p_body text,
  p_label text,
  p_parent_id uuid,
  p_recipient_ids uuid[],
  p_cc_ids uuid[] DEFAULT '{}'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  caller uuid := auth.uid();
  stored_recipients uuid[];
  to_ids uuid[];
  cc_ids uuid[];
  other_recipients uuid[];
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
  IF NOT EXISTS (
    SELECT 1
    FROM public.mail_messages AS message
    WHERE message.id = p_mail_id
      AND message.tenant_id = p_tenant_id
      AND message.sender_id = caller
  ) OR NOT EXISTS (
    SELECT 1
    FROM public.mail_recipients AS recipient_row
    WHERE recipient_row.mail_id = p_mail_id
      AND recipient_row.tenant_id = p_tenant_id
      AND recipient_row.recipient_id = caller
      AND recipient_row.folder = 'draft'
  ) THEN
    RAISE EXCEPTION 'that draft is not yours' USING ERRCODE = '42501';
  END IF;

  SELECT collected.stored_ids, collected.to_ids, collected.cc_ids, collected.other_ids
  INTO stored_recipients, to_ids, cc_ids, other_recipients
  FROM public.mail_collect_recipients(p_tenant_id, caller, p_recipient_ids, p_cc_ids) AS collected;

  UPDATE public.mail_messages
  SET subject = btrim(p_subject),
      body = COALESCE(p_body, ''),
      label = COALESCE(p_label, label),
      parent_id = COALESCE(p_parent_id, parent_id),
      draft_recipient_ids = COALESCE(stored_recipients, '{}'::uuid[]),
      to_recipient_ids = COALESCE(to_ids, '{}'::uuid[]),
      cc_recipient_ids = COALESCE(cc_ids, '{}'::uuid[])
  WHERE id = p_mail_id
    AND tenant_id = p_tenant_id
    AND sender_id = caller;

  RETURN p_mail_id;
END;
$$;

COMMENT ON FUNCTION public.save_mail_draft(uuid, uuid, text, text, text, uuid, uuid[], uuid[]) IS
  'Updates a draft the caller still holds, including its To and Cc people. Does not create recipient rows.';

DROP FUNCTION IF EXISTS public.send_saved_draft(uuid, uuid, text, text, text, uuid, uuid[]);

CREATE FUNCTION public.send_saved_draft(
  p_tenant_id uuid,
  p_mail_id uuid,
  p_subject text,
  p_body text,
  p_label text,
  p_parent_id uuid,
  p_recipient_ids uuid[],
  p_cc_ids uuid[] DEFAULT '{}'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  caller uuid := auth.uid();
  recipient uuid;
  stored_recipients uuid[];
  to_ids uuid[];
  cc_ids uuid[];
  other_recipients uuid[];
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
  IF NOT EXISTS (
    SELECT 1
    FROM public.mail_messages AS message
    WHERE message.id = p_mail_id
      AND message.tenant_id = p_tenant_id
      AND message.sender_id = caller
  ) OR NOT EXISTS (
    SELECT 1
    FROM public.mail_recipients AS recipient_row
    WHERE recipient_row.mail_id = p_mail_id
      AND recipient_row.tenant_id = p_tenant_id
      AND recipient_row.recipient_id = caller
      AND recipient_row.folder = 'draft'
  ) THEN
    RAISE EXCEPTION 'that draft is not yours' USING ERRCODE = '42501';
  END IF;

  SELECT collected.stored_ids, collected.to_ids, collected.cc_ids, collected.other_ids
  INTO stored_recipients, to_ids, cc_ids, other_recipients
  FROM public.mail_collect_recipients(p_tenant_id, caller, p_recipient_ids, p_cc_ids) AS collected;

  UPDATE public.mail_messages
  SET subject = btrim(p_subject),
      body = COALESCE(p_body, ''),
      label = COALESCE(p_label, label),
      parent_id = COALESCE(p_parent_id, parent_id),
      draft_recipient_ids = '{}'::uuid[],
      to_recipient_ids = COALESCE(to_ids, '{}'::uuid[]),
      cc_recipient_ids = COALESCE(cc_ids, '{}'::uuid[])
  WHERE id = p_mail_id
    AND tenant_id = p_tenant_id
    AND sender_id = caller;

  UPDATE public.mail_recipients
  SET folder = 'sent',
      is_read = true
  WHERE mail_id = p_mail_id
    AND tenant_id = p_tenant_id
    AND recipient_id = caller
    AND folder = 'draft';

  IF other_recipients IS NOT NULL THEN
    FOREACH recipient IN ARRAY other_recipients LOOP
      INSERT INTO public.mail_recipients (tenant_id, mail_id, recipient_id, folder, is_read)
      VALUES (p_tenant_id, p_mail_id, recipient, 'inbox', false);
    END LOOP;
  END IF;

  RETURN p_mail_id;
END;
$$;

COMMENT ON FUNCTION public.send_saved_draft(uuid, uuid, text, text, text, uuid, uuid[], uuid[]) IS
  'Sends a draft the caller still holds. Keeps To and Cc, moves the sender copy to sent, and creates inbox rows once.';

REVOKE ALL ON FUNCTION public.mail_collect_recipients(uuid, uuid, uuid[], uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.deliver_mail(uuid, text, text, text, uuid, uuid[], boolean, uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_mail_draft(uuid, uuid, text, text, text, uuid, uuid[], uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.send_saved_draft(uuid, uuid, text, text, text, uuid, uuid[], uuid[]) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.deliver_mail(uuid, text, text, text, uuid, uuid[], boolean, uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_mail_draft(uuid, uuid, text, text, text, uuid, uuid[], uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.send_saved_draft(uuid, uuid, text, text, text, uuid, uuid[], uuid[]) TO authenticated;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.deliver_mail(uuid, text, text, text, uuid, uuid[], boolean, uuid[]) TO service_role;
    GRANT EXECUTE ON FUNCTION public.save_mail_draft(uuid, uuid, text, text, text, uuid, uuid[], uuid[]) TO service_role;
    GRANT EXECUTE ON FUNCTION public.send_saved_draft(uuid, uuid, text, text, text, uuid, uuid[], uuid[]) TO service_role;
  END IF;
END
$grants$;
