-- Migration: user profiles, tenant memberships, and membership-based RLS.
--
-- Dashve sessions are Supabase Auth users. Every new auth.users row gets a
-- profile with is_platform_super_admin forced false. Tenant access comes from
-- public.tenant_memberships. user_metadata is never an authorization source,
-- and the top-level JWT role claim (anon / authenticated / service_role) is
-- not an application role.
--
-- Application roles:
--   platform_super_admin  user_profiles.is_platform_super_admin
--   tenant_owner          active membership role
--   dispatcher            active membership role
--   driver                active membership role
--   unassigned            signed in, no active membership and not a platform admin
--
-- Helpers below are SECURITY DEFINER with an empty search_path so policies can
-- call them without recursive RLS. The table owner on Supabase is a superuser,
-- which bypasses FORCE ROW LEVEL SECURITY inside those helpers. The trigger
-- that guards is_platform_super_admin is SECURITY INVOKER on purpose: it must
-- observe the invoker's current_user. A JWT role claim is not trusted for that
-- flag. Only a superuser, a BYPASSRLS role such as service_role, or a user who
-- is already a platform super admin may change it.
--
-- public.tenants keeps the JWT policies from the previous migration and gains
-- membership and platform-admin policies. A member can read a tenant only when
-- they have an active membership there. Tenant A still cannot read Tenant B.
-- Authenticated still has no DELETE grant on public.tenants.

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------

CREATE TABLE public.user_profiles (
  id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  email text,
  full_name text,
  phone text,
  is_platform_super_admin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.user_profiles IS
  'One profile per auth user. is_platform_super_admin starts false and cannot be self-promoted.';

COMMENT ON COLUMN public.user_profiles.is_platform_super_admin IS
  'Platform-wide admin flag. Authenticated users cannot set this to true on their own row.';

COMMENT ON COLUMN public.user_profiles.phone IS
  'Optional contact number. Not used for sign-in.';

CREATE TRIGGER trg_user_profiles_set_updated_at
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Memberships
-- ---------------------------------------------------------------------------

CREATE TABLE public.tenant_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('tenant_owner', 'dispatcher', 'driver')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invited', 'suspended')),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (tenant_id, user_id)
);

COMMENT ON TABLE public.tenant_memberships IS
  'Binds an auth user to one tenant with a single role. Active rows grant tenant access. Invited and suspended rows do not.';

COMMENT ON COLUMN public.tenant_memberships.role IS
  'tenant_owner, dispatcher, or driver. Platform super admin is a profile flag, not a membership role.';

COMMENT ON COLUMN public.tenant_memberships.status IS
  'active, invited, or suspended. Only active memberships pass the access helpers.';

CREATE INDEX tenant_memberships_user_id_idx
  ON public.tenant_memberships (user_id);

CREATE INDEX tenant_memberships_active_tenant_idx
  ON public.tenant_memberships (tenant_id)
  WHERE status = 'active';

CREATE TRIGGER trg_tenant_memberships_set_updated_at
  BEFORE UPDATE ON public.tenant_memberships
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Profile row for every new auth user
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
BEGIN
  INSERT INTO public.user_profiles (id, email, full_name, is_platform_super_admin)
  VALUES (
    NEW.id,
    NEW.email,
    NULLIF(pg_catalog.btrim(COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')), ''),
    false
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.handle_new_user() IS
  'AFTER INSERT on auth.users. Creates a profile with is_platform_super_admin = false and ignores any admin flag in user metadata.';

CREATE TRIGGER trg_auth_users_create_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Authorization helpers
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.is_platform_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT COALESCE(
    (
      SELECT profile.is_platform_super_admin
      FROM public.user_profiles AS profile
      WHERE profile.id = auth.uid()
    ),
    false
  );
$$;

COMMENT ON FUNCTION public.is_platform_super_admin() IS
  'True when the signed-in user profile has is_platform_super_admin. Does not read user_metadata or the JWT role claim.';

CREATE FUNCTION public.user_tenant_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT membership.tenant_id
  FROM public.tenant_memberships AS membership
  WHERE membership.user_id = auth.uid()
    AND membership.status = 'active';
$$;

COMMENT ON FUNCTION public.user_tenant_ids() IS
  'Active tenant ids for the signed-in user. Invited and suspended memberships are excluded.';

CREATE FUNCTION public.has_tenant_role(p_tenant_id uuid, p_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tenant_memberships AS membership
    WHERE membership.user_id = auth.uid()
      AND membership.tenant_id = p_tenant_id
      AND membership.status = 'active'
      AND membership.role = ANY (p_roles)
  );
$$;

COMMENT ON FUNCTION public.has_tenant_role(uuid, text[]) IS
  'True when the signed-in user has an active membership on p_tenant_id whose role is in p_roles.';

REVOKE ALL ON FUNCTION public.is_platform_super_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_platform_super_admin() FROM anon;
GRANT EXECUTE ON FUNCTION public.is_platform_super_admin() TO authenticated;

REVOKE ALL ON FUNCTION public.user_tenant_ids() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.user_tenant_ids() FROM anon;
GRANT EXECUTE ON FUNCTION public.user_tenant_ids() TO authenticated;

REVOKE ALL ON FUNCTION public.has_tenant_role(uuid, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_tenant_role(uuid, text[]) FROM anon;
GRANT EXECUTE ON FUNCTION public.has_tenant_role(uuid, text[]) TO authenticated;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM anon;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM authenticated;

-- ---------------------------------------------------------------------------
-- Flag and membership identity guards
--
-- SECURITY INVOKER so current_user is the invoker. Do not trust a JWT role
-- claim here: an authenticated session must not become a platform admin by
-- writing request.jwt.claims.
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.protect_user_profile_admin_flag()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  privileged boolean;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.is_platform_super_admin IS NOT DISTINCT FROM OLD.is_platform_super_admin THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' AND NOT NEW.is_platform_super_admin THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_roles
    WHERE rolname = current_user
      AND (rolsuper OR rolbypassrls)
  )
  INTO privileged;

  IF privileged OR COALESCE(public.is_platform_super_admin(), false) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'cannot change is_platform_super_admin'
    USING ERRCODE = '42501';
END;
$$;

COMMENT ON FUNCTION public.protect_user_profile_admin_flag() IS
  'Rejects changes to is_platform_super_admin unless the invoker bypasses RLS or is already a platform super admin.';

CREATE TRIGGER trg_user_profiles_protect_admin_flag
  BEFORE INSERT OR UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_user_profile_admin_flag();

CREATE FUNCTION public.protect_tenant_membership_identity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  privileged boolean;
BEGIN
  IF NEW.user_id IS NOT DISTINCT FROM OLD.user_id
     AND NEW.tenant_id IS NOT DISTINCT FROM OLD.tenant_id THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_roles
    WHERE rolname = current_user
      AND (rolsuper OR rolbypassrls)
  )
  INTO privileged;

  IF privileged OR COALESCE(public.is_platform_super_admin(), false) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'cannot move a tenant membership to another user or tenant'
    USING ERRCODE = '42501';
END;
$$;

COMMENT ON FUNCTION public.protect_tenant_membership_identity() IS
  'Keeps tenant_id and user_id fixed for tenant owners. Platform admins and BYPASSRLS roles may reassign a row.';

CREATE TRIGGER trg_tenant_memberships_protect_identity
  BEFORE UPDATE ON public.tenant_memberships
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_tenant_membership_identity();

REVOKE ALL ON FUNCTION public.protect_user_profile_admin_flag() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.protect_tenant_membership_identity() FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- user_profiles policies
-- ---------------------------------------------------------------------------

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles FORCE ROW LEVEL SECURITY;

CREATE POLICY user_profiles_select_own
  ON public.user_profiles
  FOR SELECT
  TO authenticated
  USING (id = auth.uid());

CREATE POLICY user_profiles_select_tenant_staff
  ON public.user_profiles
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.tenant_memberships AS membership
      WHERE membership.user_id = user_profiles.id
        AND membership.status = 'active'
        AND public.has_tenant_role(membership.tenant_id, ARRAY['tenant_owner', 'dispatcher'])
    )
  );

CREATE POLICY user_profiles_select_platform_admin
  ON public.user_profiles
  FOR SELECT
  TO authenticated
  USING (public.is_platform_super_admin());

CREATE POLICY user_profiles_update_own
  ON public.user_profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND (
      is_platform_super_admin = false
      OR public.is_platform_super_admin()
    )
  );

CREATE POLICY user_profiles_update_platform_admin
  ON public.user_profiles
  FOR UPDATE
  TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

-- ---------------------------------------------------------------------------
-- tenant_memberships policies
-- ---------------------------------------------------------------------------

ALTER TABLE public.tenant_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_memberships FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_memberships_select_own
  ON public.tenant_memberships
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY tenant_memberships_select_tenant_staff
  ON public.tenant_memberships
  FOR SELECT
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

CREATE POLICY tenant_memberships_select_platform_admin
  ON public.tenant_memberships
  FOR SELECT
  TO authenticated
  USING (public.is_platform_super_admin());

CREATE POLICY tenant_memberships_insert_tenant_owner
  ON public.tenant_memberships
  FOR INSERT
  TO authenticated
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']));

CREATE POLICY tenant_memberships_update_tenant_owner
  ON public.tenant_memberships
  FOR UPDATE
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']));

CREATE POLICY tenant_memberships_delete_tenant_owner
  ON public.tenant_memberships
  FOR DELETE
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']));

CREATE POLICY tenant_memberships_insert_platform_admin
  ON public.tenant_memberships
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_platform_super_admin());

CREATE POLICY tenant_memberships_update_platform_admin
  ON public.tenant_memberships
  FOR UPDATE
  TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

CREATE POLICY tenant_memberships_delete_platform_admin
  ON public.tenant_memberships
  FOR DELETE
  TO authenticated
  USING (public.is_platform_super_admin());

-- ---------------------------------------------------------------------------
-- tenants: members read their own rows; platform admins manage rows
-- JWT policies from the previous migration stay in place.
-- ---------------------------------------------------------------------------

CREATE POLICY tenants_select_member
  ON public.tenants
  FOR SELECT
  TO authenticated
  USING (id IN (SELECT public.user_tenant_ids()));

CREATE POLICY tenants_platform_admin_select
  ON public.tenants
  FOR SELECT
  TO authenticated
  USING (public.is_platform_super_admin());

CREATE POLICY tenants_platform_admin_insert
  ON public.tenants
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_platform_super_admin());

CREATE POLICY tenants_platform_admin_update
  ON public.tenants
  FOR UPDATE
  TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

-- ---------------------------------------------------------------------------
-- Grants
-- Column update on is_platform_super_admin is granted so the trigger, not a
-- missing privilege, is what rejects self-promotion. INSERT and DELETE on
-- profiles stay with the auth trigger and cascade.
-- ---------------------------------------------------------------------------

REVOKE ALL ON TABLE public.user_profiles FROM PUBLIC;
REVOKE ALL ON TABLE public.user_profiles FROM anon;
REVOKE ALL ON TABLE public.user_profiles FROM authenticated;
GRANT SELECT ON TABLE public.user_profiles TO authenticated;
GRANT UPDATE (email, full_name, phone, is_platform_super_admin) ON TABLE public.user_profiles TO authenticated;

REVOKE ALL ON TABLE public.tenant_memberships FROM PUBLIC;
REVOKE ALL ON TABLE public.tenant_memberships FROM anon;
REVOKE ALL ON TABLE public.tenant_memberships FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.tenant_memberships TO authenticated;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_profiles TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.tenant_memberships TO service_role;
    GRANT SELECT, INSERT, UPDATE ON TABLE public.tenants TO service_role;
    GRANT EXECUTE ON FUNCTION public.is_platform_super_admin() TO service_role;
    GRANT EXECUTE ON FUNCTION public.user_tenant_ids() TO service_role;
    GRANT EXECUTE ON FUNCTION public.has_tenant_role(uuid, text[]) TO service_role;
  END IF;
END
$grants$;
