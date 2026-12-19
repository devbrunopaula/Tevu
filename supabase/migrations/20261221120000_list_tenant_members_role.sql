-- Directory rows include the membership role so mailbox autocomplete can match
-- "dispatcher" or "driver" even when that word is not in the person's name.

DROP FUNCTION public.list_tenant_members(uuid);

CREATE FUNCTION public.list_tenant_members(p_tenant_id uuid)
RETURNS TABLE (
  user_id uuid,
  full_name text,
  email text,
  avatar_path text,
  role text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT profile.id, profile.full_name, profile.email, profile.avatar_path, membership.role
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
  'Active members of one tenant, including a private avatar path and membership role. Empty when the caller is not a member of that tenant.';

REVOKE ALL ON FUNCTION public.list_tenant_members(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_tenant_members(uuid) TO authenticated;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.list_tenant_members(uuid) TO service_role;
  END IF;
END
$grants$;
