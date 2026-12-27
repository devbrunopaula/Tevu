-- One active sign-in per user.
--
-- Supabase access tokens stay cryptographically valid until they expire, even
-- after signOut(scope => others) revokes the other refresh tokens. This table
-- stores the nonce of the newest sign-in. Middleware compares it with the
-- HttpOnly tevu_active_session cookie and rejects the previous device on its
-- next request.
--
-- Authenticated users may read only their own nonce. They cannot insert or
-- update a row, so a still-valid JWT cannot appoint itself the active session.
-- rotate_active_session is service-role only. It writes a new nonce solely when
-- p_auth_session_id is the newest auth.sessions row for that user.

CREATE TABLE public.user_active_sessions (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  tenant_id uuid REFERENCES public.tenants (id) ON DELETE CASCADE,
  session_nonce text NOT NULL,
  auth_session_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT user_active_sessions_nonce_check CHECK (session_nonce ~ '^[A-Za-z0-9_-]{43,128}$')
);

COMMENT ON TABLE public.user_active_sessions IS
  'The single active sign-in nonce for a user. Visible only to that user, and only inside their tenant when the row names one.';

COMMENT ON COLUMN public.user_active_sessions.session_nonce IS
  'Random nonce set at sign-in and copied into the HttpOnly tevu_active_session cookie.';

COMMENT ON COLUMN public.user_active_sessions.auth_session_id IS
  'auth.sessions.id of the sign-in that owns the nonce. An older session cannot replace it.';

COMMENT ON COLUMN public.user_active_sessions.tenant_id IS
  'Active tenant at sign-in. Null for a platform admin or unassigned user with no membership.';

CREATE INDEX user_active_sessions_tenant_id_idx
  ON public.user_active_sessions (tenant_id);

CREATE TRIGGER trg_user_active_sessions_set_updated_at
  BEFORE UPDATE ON public.user_active_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Rotation
--
-- SECURITY DEFINER so the service role can read auth.sessions and write this
-- table under FORCE ROW LEVEL SECURITY. EXECUTE is revoked from PUBLIC, anon,
-- and authenticated. The body also requires a service_role JWT, so a later
-- GRANT to authenticated still cannot rotate someone else's session.
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.rotate_active_session(
  p_user_id uuid,
  p_auth_session_id uuid,
  p_nonce text,
  p_tenant_id uuid
)
RETURNS TABLE (active_nonce text, did_rotate boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_newest uuid;
  v_existing_nonce text;
  v_existing_session uuid;
BEGIN
  IF COALESCE(auth.jwt() ->> 'role', '') IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'active session rotation is server-only'
      USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL OR p_auth_session_id IS NULL THEN
    RETURN;
  END IF;

  IF p_nonce IS NULL OR p_nonce !~ '^[A-Za-z0-9_-]{43,128}$' THEN
    RAISE EXCEPTION 'invalid session nonce'
      USING ERRCODE = '22023';
  END IF;

  IF p_tenant_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.tenant_memberships AS membership
      WHERE membership.user_id = p_user_id
        AND membership.tenant_id = p_tenant_id
        AND membership.status = 'active'
    )
    AND NOT COALESCE((
      SELECT profile.is_platform_super_admin
      FROM public.user_profiles AS profile
      WHERE profile.id = p_user_id
    ), false)
  THEN
    RAISE EXCEPTION 'session tenant is not this user'
      USING ERRCODE = '42501';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_user_id::text)::bigint);

  SELECT sessions.id
  INTO v_newest
  FROM auth.sessions AS sessions
  WHERE sessions.user_id = p_user_id
  ORDER BY sessions.created_at DESC NULLS LAST, sessions.id DESC
  LIMIT 1;

  IF v_newest IS DISTINCT FROM p_auth_session_id THEN
    RETURN;
  END IF;

  SELECT active.session_nonce, active.auth_session_id
  INTO v_existing_nonce, v_existing_session
  FROM public.user_active_sessions AS active
  WHERE active.user_id = p_user_id;

  IF v_existing_session IS NOT DISTINCT FROM p_auth_session_id AND v_existing_nonce IS NOT NULL THEN
    active_nonce := v_existing_nonce;
    did_rotate := false;
    RETURN NEXT;
    RETURN;
  END IF;

  INSERT INTO public.user_active_sessions (user_id, tenant_id, session_nonce, auth_session_id)
  VALUES (p_user_id, p_tenant_id, p_nonce, p_auth_session_id)
  ON CONFLICT (user_id) DO UPDATE
  SET tenant_id = EXCLUDED.tenant_id,
      session_nonce = EXCLUDED.session_nonce,
      auth_session_id = EXCLUDED.auth_session_id;

  active_nonce := p_nonce;
  did_rotate := true;
  RETURN NEXT;
END;
$$;

COMMENT ON FUNCTION public.rotate_active_session(uuid, uuid, text, uuid) IS
  'Service-role sign-in stamp. Replaces the nonce only when p_auth_session_id is the newest auth session for the user.';

REVOKE ALL ON FUNCTION public.rotate_active_session(uuid, uuid, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rotate_active_session(uuid, uuid, text, uuid) FROM anon;
REVOKE ALL ON FUNCTION public.rotate_active_session(uuid, uuid, text, uuid) FROM authenticated;

ALTER TABLE public.user_active_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_active_sessions FORCE ROW LEVEL SECURITY;

CREATE POLICY user_active_sessions_select_own
  ON public.user_active_sessions
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND (
      tenant_id IS NULL
      OR (SELECT public.is_platform_super_admin())
      OR (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
    )
  );

REVOKE ALL ON TABLE public.user_active_sessions FROM PUBLIC;
REVOKE ALL ON TABLE public.user_active_sessions FROM anon;
REVOKE ALL ON TABLE public.user_active_sessions FROM authenticated;

GRANT SELECT ON TABLE public.user_active_sessions TO authenticated;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_active_sessions TO service_role;
    GRANT EXECUTE ON FUNCTION public.rotate_active_session(uuid, uuid, text, uuid) TO service_role;
  END IF;
END
$grants$;
