-- Chat and Mailbox directory RPCs should show display_name when set, like chat notifications.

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
  SELECT
    profile.id,
    COALESCE(
      NULLIF(pg_catalog.btrim(profile.display_name), ''),
      NULLIF(pg_catalog.btrim(profile.full_name), '')
    ),
    profile.email,
    profile.avatar_path,
    membership.role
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
  'Active members of one tenant. full_name prefers display_name when set. Empty when the caller is not a member of that tenant.';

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
  SELECT
    recipient.mail_id,
    recipient.recipient_id,
    COALESCE(
      NULLIF(pg_catalog.btrim(profile.display_name), ''),
      NULLIF(pg_catalog.btrim(profile.full_name), '')
    ),
    profile.email,
    profile.avatar_path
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
  'People the caller addressed on mail they sent in this tenant. full_name prefers display_name when set.';

REVOKE ALL ON FUNCTION public.list_tenant_members(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mail_counterparties(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.list_tenant_members(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mail_counterparties(uuid) TO authenticated;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.list_tenant_members(uuid) TO service_role;
    GRANT EXECUTE ON FUNCTION public.mail_counterparties(uuid) TO service_role;
  END IF;
END
$grants$;