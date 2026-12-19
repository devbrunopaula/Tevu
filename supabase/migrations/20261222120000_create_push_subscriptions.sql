-- Device Web Push subscriptions.
--
-- Each row is one browser endpoint for one user inside one tenant. The p256dh
-- and auth values are the keys the push service uses to encrypt a payload, so
-- they are device secrets. A user may select, insert, update, and delete only
-- rows whose user_id is auth.uid() and whose tenant_id is an active membership
-- of theirs. There is no platform-admin read policy: a super admin must not
-- collect another tenant's push keys.
--
-- Delivery to other people uses the service role, which bypasses RLS. Expired
-- endpoints (HTTP 404 or 410) are deleted by that same server path.

CREATE TABLE public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT push_subscriptions_user_id_endpoint_key UNIQUE (user_id, endpoint),
  CONSTRAINT push_subscriptions_endpoint_check CHECK (
    char_length(btrim(endpoint)) > 0 AND char_length(endpoint) <= 2048
  ),
  CONSTRAINT push_subscriptions_p256dh_check CHECK (
    char_length(btrim(p256dh)) > 0 AND char_length(p256dh) <= 512
  ),
  CONSTRAINT push_subscriptions_auth_check CHECK (
    char_length(btrim(auth)) > 0 AND char_length(auth) <= 512
  ),
  CONSTRAINT push_subscriptions_user_agent_check CHECK (
    user_agent IS NULL OR char_length(user_agent) <= 512
  )
);

COMMENT ON TABLE public.push_subscriptions IS
  'Web Push endpoints for the signed-in user. Visible only to that user inside a tenant they belong to.';

COMMENT ON COLUMN public.push_subscriptions.endpoint IS
  'Push service URL from PushSubscription.endpoint. Unique together with user_id.';

COMMENT ON COLUMN public.push_subscriptions.p256dh IS
  'Client public key used to encrypt the push payload.';

COMMENT ON COLUMN public.push_subscriptions.auth IS
  'Client auth secret used to encrypt the push payload.';

-- Unique (user_id, endpoint) already indexes user_id. tenant_id needs its own
-- index so ON DELETE CASCADE from tenants does not scan the table.
CREATE INDEX push_subscriptions_tenant_id_idx
  ON public.push_subscriptions (tenant_id);

CREATE TRIGGER trg_push_subscriptions_set_updated_at
  BEFORE UPDATE ON public.push_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Identity guard
--
-- SECURITY INVOKER so current_user is the invoker. A signed-in user cannot
-- point a row at another auth user. Service role and superusers may repair a
-- row. The function does not read user_metadata.
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.protect_push_subscription_identity()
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

  IF privileged THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'push subscription identity cannot change'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.user_id IS DISTINCT FROM (SELECT auth.uid()) THEN
    RAISE EXCEPTION 'push subscriptions belong to the signed-in user'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.protect_push_subscription_identity() IS
  'Keeps a push subscription on auth.uid() unless the invoker bypasses RLS.';

CREATE TRIGGER trg_push_subscriptions_protect_identity
  BEFORE INSERT OR UPDATE ON public.push_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_push_subscription_identity();

REVOKE ALL ON FUNCTION public.protect_push_subscription_identity() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.protect_push_subscription_identity() FROM anon;
REVOKE ALL ON FUNCTION public.protect_push_subscription_identity() FROM authenticated;

-- ---------------------------------------------------------------------------
-- RLS
--
-- has_tenant_role is the same helper chat and mailbox use: an active
-- tenant_owner, dispatcher, or driver membership. auth.uid() is wrapped in a
-- scalar subquery so it is evaluated once per statement. UPDATE requires both
-- USING and WITH CHECK so a row cannot be moved to another user. Tenant moves
-- still have to land on a tenant the caller belongs to.
-- ---------------------------------------------------------------------------

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions FORCE ROW LEVEL SECURITY;

CREATE POLICY push_subscriptions_select_own
  ON public.push_subscriptions
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
  );

CREATE POLICY push_subscriptions_insert_own
  ON public.push_subscriptions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
  );

CREATE POLICY push_subscriptions_update_own
  ON public.push_subscriptions
  FOR UPDATE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
  );

CREATE POLICY push_subscriptions_delete_own
  ON public.push_subscriptions
  FOR DELETE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
  );

REVOKE ALL ON TABLE public.push_subscriptions FROM PUBLIC;
REVOKE ALL ON TABLE public.push_subscriptions FROM anon;
REVOKE ALL ON TABLE public.push_subscriptions FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.push_subscriptions TO authenticated;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.push_subscriptions TO service_role;
  END IF;
END
$grants$;
