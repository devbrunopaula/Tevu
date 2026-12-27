-- Tenant notifications for the top bar.
--
-- Billing and system alerts (trial_ending, plan_upgraded, plan_switched,
-- trial_started, system) are visible to the tenant owner and platform super
-- admins. Private messages are visible to the addressed member, or to every
-- member of the tenant when user_id is null.
--
-- Authenticated sessions may SELECT those rows and may UPDATE only read and
-- read_at. Inserts and every other column stay with the service role, which
-- is what the billing webhook and the trial-ending helper use. A dedupe key
-- keeps a retried webhook or a repeated trial check from inserting a second row.

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users (id) ON DELETE CASCADE,
  type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  href text,
  read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  sender_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  dedupe_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notifications_type_check CHECK (
    type IN ('trial_ending', 'plan_upgraded', 'plan_switched', 'trial_started', 'system', 'message')
  ),
  CONSTRAINT notifications_title_check CHECK (char_length(trim(title)) > 0),
  CONSTRAINT notifications_body_check CHECK (char_length(trim(body)) > 0),
  CONSTRAINT notifications_href_check CHECK (href IS NULL OR char_length(trim(href)) > 0),
  CONSTRAINT notifications_dedupe_key_check CHECK (dedupe_key IS NULL OR char_length(trim(dedupe_key)) > 0)
);

COMMENT ON TABLE public.notifications IS
  'Top-bar alerts and private messages. Tenant owners and platform admins see billing and system rows. A message is limited to its user_id, or to the whole tenant when user_id is null.';

COMMENT ON COLUMN public.notifications.user_id IS
  'Null for a tenant-wide owner alert. Set to the recipient for a private message or a targeted alert.';

COMMENT ON COLUMN public.notifications.type IS
  'trial_ending, plan_upgraded, plan_switched, trial_started, system, or message.';

COMMENT ON COLUMN public.notifications.href IS
  'Optional in-app path, for example /users/profile?tab=subscription.';

COMMENT ON COLUMN public.notifications.sender_id IS
  'Author of a message notification. Null for billing and system alerts.';

COMMENT ON COLUMN public.notifications.dedupe_key IS
  'Optional idempotency key. Unique per tenant when present so trial-ending and plan webhooks do not insert duplicates.';

CREATE INDEX notifications_tenant_id_idx
  ON public.notifications (tenant_id);

CREATE INDEX notifications_user_id_idx
  ON public.notifications (user_id);

CREATE INDEX notifications_sender_id_idx
  ON public.notifications (sender_id);

CREATE INDEX notifications_tenant_read_created_idx
  ON public.notifications (tenant_id, read, created_at DESC);

CREATE UNIQUE INDEX notifications_tenant_dedupe_key_idx
  ON public.notifications (tenant_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Write guard
--
-- Service role (BYPASSRLS) may insert and edit. Everyone else may change only
-- read and read_at, and only when a policy also allows the row.
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.protect_notifications()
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
  THEN
    RAISE EXCEPTION 'only read state can be updated'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.protect_notifications() IS
  'Rejects notification inserts and non-read updates unless the invoker bypasses RLS.';

CREATE TRIGGER trg_notifications_protect
  BEFORE INSERT OR UPDATE ON public.notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_notifications();

REVOKE ALL ON FUNCTION public.protect_notifications() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.protect_notifications() FROM anon;
REVOKE ALL ON FUNCTION public.protect_notifications() FROM authenticated;

-- ---------------------------------------------------------------------------
-- RLS
--
-- Membership is required, and user_id null means the row is shared with the
-- roles that may see that type. Billing and system types stay with the tenant
-- owner. Platform super admins can read and mark any tenant, matching the
-- other tenant tables. There is no INSERT or DELETE policy for authenticated.
-- ---------------------------------------------------------------------------

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications FORCE ROW LEVEL SECURITY;

CREATE POLICY notifications_select_visible
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.is_platform_super_admin())
    OR (
      (user_id IS NULL OR user_id = (SELECT auth.uid()))
      AND (
        (
          type = 'message'
          AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
        )
        OR (
          type IN ('trial_ending', 'plan_upgraded', 'plan_switched', 'trial_started', 'system')
          AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner']::text[]))
        )
      )
    )
  );

CREATE POLICY notifications_update_visible
  ON public.notifications
  FOR UPDATE
  TO authenticated
  USING (
    (SELECT public.is_platform_super_admin())
    OR (
      (user_id IS NULL OR user_id = (SELECT auth.uid()))
      AND (
        (
          type = 'message'
          AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
        )
        OR (
          type IN ('trial_ending', 'plan_upgraded', 'plan_switched', 'trial_started', 'system')
          AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner']::text[]))
        )
      )
    )
  )
  WITH CHECK (
    (SELECT public.is_platform_super_admin())
    OR (
      (user_id IS NULL OR user_id = (SELECT auth.uid()))
      AND (
        (
          type = 'message'
          AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
        )
        OR (
          type IN ('trial_ending', 'plan_upgraded', 'plan_switched', 'trial_started', 'system')
          AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner']::text[]))
        )
      )
    )
  );

REVOKE ALL ON TABLE public.notifications FROM PUBLIC;
REVOKE ALL ON TABLE public.notifications FROM anon;
REVOKE ALL ON TABLE public.notifications FROM authenticated;

GRANT SELECT (
  id,
  tenant_id,
  user_id,
  type,
  title,
  body,
  href,
  read,
  read_at,
  sender_id,
  dedupe_key,
  created_at
) ON TABLE public.notifications TO authenticated;

GRANT UPDATE (read, read_at) ON TABLE public.notifications TO authenticated;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.notifications TO service_role;
  END IF;
END
$grants$;
