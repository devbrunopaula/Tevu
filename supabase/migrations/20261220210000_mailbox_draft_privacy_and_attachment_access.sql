-- Drafts stay with the sender. Attachment reads follow the mail, not the tenant folder.
--
-- The mailbox migration is already applied on Tevu Dev, so this file only
-- adds the draft recipient list, replaces the send function, and tightens
-- the storage SELECT policy.

ALTER TABLE public.mail_messages
  ADD COLUMN IF NOT EXISTS draft_recipient_ids uuid[] NOT NULL DEFAULT '{}';

COMMENT ON COLUMN public.mail_messages.draft_recipient_ids IS
  'People a draft is addressed to. No recipient row is created until the draft is sent.';

UPDATE public.mail_messages AS message
SET draft_recipient_ids = COALESCE((
  SELECT array_agg(DISTINCT recipient.recipient_id)
  FROM public.mail_recipients AS recipient
  WHERE recipient.mail_id = message.id
    AND recipient.tenant_id = message.tenant_id
    AND recipient.folder = 'draft'
    AND recipient.recipient_id IS DISTINCT FROM message.sender_id
), '{}'::uuid[])
WHERE EXISTS (
  SELECT 1
  FROM public.mail_recipients AS recipient
  WHERE recipient.mail_id = message.id
    AND recipient.folder = 'draft'
    AND recipient.recipient_id IS DISTINCT FROM message.sender_id
);

DELETE FROM public.mail_recipients AS recipient
USING public.mail_messages AS message
WHERE recipient.mail_id = message.id
  AND recipient.tenant_id = message.tenant_id
  AND recipient.folder = 'draft'
  AND recipient.recipient_id IS DISTINCT FROM message.sender_id;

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

CREATE OR REPLACE FUNCTION public.deliver_mail(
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
  stored_recipients uuid[];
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

  SELECT ARRAY(
    SELECT DISTINCT member_id
    FROM unnest(p_recipient_ids) AS member_id
    WHERE member_id IS NOT NULL
  )
  INTO stored_recipients;

  SELECT ARRAY(
    SELECT DISTINCT member_id
    FROM unnest(stored_recipients) AS member_id
    WHERE member_id IS DISTINCT FROM caller
  )
  INTO other_recipients;

  INSERT INTO public.mail_messages (tenant_id, sender_id, subject, body, label, parent_id, draft_recipient_ids)
  VALUES (
    p_tenant_id,
    caller,
    btrim(p_subject),
    COALESCE(p_body, ''),
    p_label,
    p_parent_id,
    CASE WHEN COALESCE(p_as_draft, false) THEN COALESCE(stored_recipients, '{}'::uuid[]) ELSE '{}'::uuid[] END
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

COMMENT ON FUNCTION public.deliver_mail(uuid, text, text, text, uuid, uuid[], boolean) IS
  'Sends mail or saves a private draft. A draft stores intended recipients on the message and does not create their recipient rows.';

CREATE OR REPLACE FUNCTION public.save_mail_draft(
  p_tenant_id uuid,
  p_mail_id uuid,
  p_subject text,
  p_body text,
  p_label text,
  p_parent_id uuid,
  p_recipient_ids uuid[]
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

  SELECT ARRAY(
    SELECT DISTINCT member_id
    FROM unnest(p_recipient_ids) AS member_id
    WHERE member_id IS NOT NULL
  )
  INTO stored_recipients;

  UPDATE public.mail_messages
  SET subject = btrim(p_subject),
      body = COALESCE(p_body, ''),
      label = COALESCE(p_label, label),
      parent_id = COALESCE(p_parent_id, parent_id),
      draft_recipient_ids = COALESCE(stored_recipients, '{}'::uuid[])
  WHERE id = p_mail_id
    AND tenant_id = p_tenant_id
    AND sender_id = caller;

  RETURN p_mail_id;
END;
$$;

COMMENT ON FUNCTION public.save_mail_draft(uuid, uuid, text, text, text, uuid, uuid[]) IS
  'Updates a draft the caller still holds. Does not create recipient rows.';

CREATE OR REPLACE FUNCTION public.send_saved_draft(
  p_tenant_id uuid,
  p_mail_id uuid,
  p_subject text,
  p_body text,
  p_label text,
  p_parent_id uuid,
  p_recipient_ids uuid[]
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

  SELECT ARRAY(
    SELECT DISTINCT member_id
    FROM unnest(p_recipient_ids) AS member_id
    WHERE member_id IS NOT NULL
      AND member_id IS DISTINCT FROM caller
  )
  INTO other_recipients;

  UPDATE public.mail_messages
  SET subject = btrim(p_subject),
      body = COALESCE(p_body, ''),
      label = COALESCE(p_label, label),
      parent_id = COALESCE(p_parent_id, parent_id),
      draft_recipient_ids = '{}'::uuid[]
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

COMMENT ON FUNCTION public.send_saved_draft(uuid, uuid, text, text, text, uuid, uuid[]) IS
  'Sends a draft the caller still holds. Moves the sender copy to sent and creates inbox rows once.';

DROP FUNCTION public.list_tenant_members(uuid);

CREATE FUNCTION public.list_tenant_members(p_tenant_id uuid)
RETURNS TABLE (
  user_id uuid,
  full_name text,
  email text,
  avatar_path text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT profile.id, profile.full_name, profile.email, profile.avatar_path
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
  'Active members of one tenant, including a private avatar path. Empty when the caller is not a member of that tenant.';

DROP FUNCTION public.mail_counterparties(uuid);

CREATE FUNCTION public.mail_counterparties(p_tenant_id uuid)
RETURNS TABLE (
  mail_id uuid,
  user_id uuid,
  full_name text,
  email text,
  avatar_path text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT recipient.mail_id, recipient.recipient_id, profile.full_name, profile.email, profile.avatar_path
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

CREATE OR REPLACE FUNCTION public.mail_attachment_object_visible(object_name text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  mail_id uuid;
BEGIN
  BEGIN
    mail_id := NULLIF(pg_catalog.split_part(object_name, '/', 2), '')::uuid;
  EXCEPTION
    WHEN invalid_text_representation THEN
      RETURN false;
  END;
  IF mail_id IS NULL THEN
    RETURN false;
  END IF;
  RETURN public.can_access_mail(mail_id);
END;
$$;

COMMENT ON FUNCTION public.mail_attachment_object_visible(text) IS
  'True when the object path is <tenant>/<mail id>/... and the caller sent that mail or has a recipient row.';

REVOKE ALL ON FUNCTION public.list_tenant_members(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mail_counterparties(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_mail_draft(uuid, uuid, text, text, text, uuid, uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.send_saved_draft(uuid, uuid, text, text, text, uuid, uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mail_attachment_object_visible(text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.list_tenant_members(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mail_counterparties(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_mail_draft(uuid, uuid, text, text, text, uuid, uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.send_saved_draft(uuid, uuid, text, text, text, uuid, uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mail_attachment_object_visible(text) TO authenticated;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.list_tenant_members(uuid) TO service_role;
    GRANT EXECUTE ON FUNCTION public.mail_counterparties(uuid) TO service_role;
    GRANT EXECUTE ON FUNCTION public.save_mail_draft(uuid, uuid, text, text, text, uuid, uuid[]) TO service_role;
    GRANT EXECUTE ON FUNCTION public.send_saved_draft(uuid, uuid, text, text, text, uuid, uuid[]) TO service_role;
    GRANT EXECUTE ON FUNCTION public.mail_attachment_object_visible(text) TO service_role;
  END IF;
END
$grants$;

DO $storage$
BEGIN
  IF to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL THEN
    RAISE NOTICE 'storage schema is not present; skipping mail attachment select policy';
    RETURN;
  END IF;

  DROP POLICY IF EXISTS mail_attachments_storage_select ON storage.objects;

  IF to_regproc('storage.allow_any_operation') IS NOT NULL THEN
    CREATE POLICY mail_attachments_storage_select
      ON storage.objects
      FOR SELECT
      TO authenticated
      USING (
        bucket_id = 'mail-attachments'
        AND (SELECT public.mail_attachment_object_visible(name))
        AND storage.allow_any_operation(ARRAY['storage.object.sign', 'storage.object.sign_many', 'storage.object.delete_many']::text[])
      );
  ELSE
    CREATE POLICY mail_attachments_storage_select
      ON storage.objects
      FOR SELECT
      TO authenticated
      USING (
        bucket_id = 'mail-attachments'
        AND (SELECT public.mail_attachment_object_visible(name))
      );
  END IF;
END
$storage$;
