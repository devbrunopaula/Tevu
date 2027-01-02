-- Staff directory for the Admin Console. Emails come from user_profiles
-- through a SECURITY DEFINER function so staff.view does not need a broad
-- user_profiles policy.

CREATE OR REPLACE FUNCTION public.admin_list_staff()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
BEGIN
  PERFORM public.admin_require('staff.view');
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'user_id', staff.user_id,
      'role', staff.role,
      'status', staff.status,
      'invited_by', staff.invited_by,
      'created_at', staff.created_at,
      'last_active_at', staff.last_active_at,
      'email', profile.email,
      'name', COALESCE(NULLIF(profile.display_name, ''), NULLIF(profile.full_name, ''), profile.email)
    ) ORDER BY staff.created_at)
    FROM public.platform_staff AS staff
    LEFT JOIN public.user_profiles AS profile ON profile.id = staff.user_id
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_staff() TO authenticated;
