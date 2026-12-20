-- Onboarding workspace provisioning, team invites, truck/share setup, and active workspace preference.
-- Additive and idempotent where practical.

-- ---------------------------------------------------------------------------
-- Profile preference: which workspace is active for multi-company Enterprise users
-- ---------------------------------------------------------------------------

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS active_tenant_id uuid REFERENCES public.tenants (id) ON DELETE SET NULL;

COMMENT ON COLUMN public.user_profiles.active_tenant_id IS
  'Preferred active workspace when the user belongs to multiple companies (Enterprise).';

-- ---------------------------------------------------------------------------
-- Launch step completion on membership
-- ---------------------------------------------------------------------------

ALTER TABLE public.tenant_memberships
  ADD COLUMN IF NOT EXISTS onboarding_launch_completed_at timestamptz;

COMMENT ON COLUMN public.tenant_memberships.onboarding_launch_completed_at IS
  'When the owner finished Step 2 Launch and entered the dashboard.';

-- ---------------------------------------------------------------------------
-- Truck & revenue share setup (workspace scoped)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.tenant_truck_setup (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants (id) ON DELETE CASCADE,
  equipment_type text,
  revenue_share_percent numeric(5, 2) CHECK (revenue_share_percent IS NULL OR (revenue_share_percent >= 0 AND revenue_share_percent <= 100)),
  setup_completed_at timestamptz,
  dismissed_nudge_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.tenant_truck_setup IS
  'Owner truck/equipment and revenue share % captured during trial onboarding.';

CREATE TRIGGER trg_tenant_truck_setup_set_updated_at
  BEFORE UPDATE ON public.tenant_truck_setup
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Team invites
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.tenant_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  invited_email text,
  invite_role text NOT NULL CHECK (invite_role IN ('admin', 'dispatch', 'accounting', 'driver')),
  invite_token text NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(24), 'hex'),
  message text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '14 days'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (char_length(trim(COALESCE(invited_email, invite_token))) > 0)
);

COMMENT ON TABLE public.tenant_invites IS
  'Pending and historical team invitations for a workspace.';

CREATE INDEX IF NOT EXISTS tenant_invites_tenant_id_idx ON public.tenant_invites (tenant_id);
CREATE INDEX IF NOT EXISTS tenant_invites_email_idx ON public.tenant_invites (lower(invited_email));

CREATE TRIGGER trg_tenant_invites_set_updated_at
  BEFORE UPDATE ON public.tenant_invites
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Reserved slug helper
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_reserved_workspace_slug(p_slug text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT lower(trim(p_slug)) = ANY (
    ARRAY[
      'admin','api','app','auth','billing','dev','mail','support','tevu','www'
    ]::text[]
  );
$$;

COMMENT ON FUNCTION public.is_reserved_workspace_slug(text) IS
  'True for platform-reserved workspace URL segments.';

REVOKE ALL ON FUNCTION public.is_reserved_workspace_slug(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_reserved_workspace_slug(text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Slug availability (boolean only; does not leak tenant names)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.check_workspace_slug_available(p_slug text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_slug text;
BEGIN
  v_slug := lower(trim(p_slug));
  IF v_slug IS NULL OR v_slug = '' OR char_length(v_slug) < 2 OR char_length(v_slug) > 48 THEN
    RETURN false;
  END IF;
  IF v_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' THEN
    RETURN false;
  END IF;
  IF public.is_reserved_workspace_slug(v_slug) THEN
    RETURN false;
  END IF;
  RETURN NOT EXISTS (SELECT 1 FROM public.tenants AS tenant WHERE tenant.slug = v_slug);
END;
$$;

REVOKE ALL ON FUNCTION public.check_workspace_slug_available(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_workspace_slug_available(text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Create first workspace during onboarding (unassigned users only)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_onboarding_workspace(
  p_name text,
  p_slug text,
  p_plan_tier text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_user_id uuid;
  v_name text;
  v_slug text;
  v_tenant_id uuid;
  v_trial_end timestamptz;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'sign in required' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.tenant_memberships AS membership
    WHERE membership.user_id = v_user_id
      AND membership.status = 'active'
  ) THEN
    RAISE EXCEPTION 'workspace already exists for this account' USING ERRCODE = '42501';
  END IF;

  v_name := trim(p_name);
  v_slug := lower(trim(p_slug));
  IF char_length(v_name) < 2 OR char_length(v_name) > 160 THEN
    RAISE EXCEPTION 'invalid company name' USING ERRCODE = '22023';
  END IF;
  IF NOT public.check_workspace_slug_available(v_slug) THEN
    RAISE EXCEPTION 'workspace url unavailable' USING ERRCODE = '23505';
  END IF;
  IF p_plan_tier IS NULL OR p_plan_tier NOT IN ('solo', 'fleet', 'enterprise') THEN
    RAISE EXCEPTION 'invalid plan' USING ERRCODE = '22023';
  END IF;

  v_trial_end := pg_catalog.now() + interval '14 days';

  INSERT INTO public.tenants (
    name,
    slug,
    plan_tier,
    status,
    subscription_status,
    trial_ends_at
  )
  VALUES (
    v_name,
    v_slug,
    p_plan_tier,
    'trialing',
    'trialing',
    v_trial_end
  )
  RETURNING id INTO v_tenant_id;

  INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status)
  VALUES (v_tenant_id, v_user_id, 'tenant_owner', 'active');

  UPDATE public.user_profiles
  SET active_tenant_id = v_tenant_id
  WHERE id = v_user_id;

  INSERT INTO public.tenant_truck_setup (tenant_id)
  VALUES (v_tenant_id)
  ON CONFLICT (tenant_id) DO NOTHING;

  RETURN v_tenant_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_onboarding_workspace(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_onboarding_workspace(text, text, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Enterprise: additional workspace (owner of an Enterprise plan only)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_additional_workspace(
  p_name text,
  p_slug text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_user_id uuid;
  v_plan text;
  v_name text;
  v_slug text;
  v_tenant_id uuid;
  v_trial_end timestamptz;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'sign in required' USING ERRCODE = '42501';
  END IF;

  SELECT tenant.plan_tier
  INTO v_plan
  FROM public.tenant_memberships AS membership
  INNER JOIN public.tenants AS tenant ON tenant.id = membership.tenant_id
  WHERE membership.user_id = v_user_id
    AND membership.status = 'active'
    AND membership.role = 'tenant_owner'
  ORDER BY membership.created_at ASC
  LIMIT 1;

  IF v_plan IS DISTINCT FROM 'enterprise' THEN
    RAISE EXCEPTION 'enterprise plan required' USING ERRCODE = '42501';
  END IF;

  v_name := trim(p_name);
  v_slug := lower(trim(p_slug));
  IF char_length(v_name) < 2 OR char_length(v_name) > 160 THEN
    RAISE EXCEPTION 'invalid company name' USING ERRCODE = '22023';
  END IF;
  IF NOT public.check_workspace_slug_available(v_slug) THEN
    RAISE EXCEPTION 'workspace url unavailable' USING ERRCODE = '23505';
  END IF;

  v_trial_end := pg_catalog.now() + interval '14 days';

  INSERT INTO public.tenants (name, slug, plan_tier, status, subscription_status, trial_ends_at)
  VALUES (v_name, v_slug, 'enterprise', 'trialing', 'trialing', v_trial_end)
  RETURNING id INTO v_tenant_id;

  INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status, onboarding_launch_completed_at)
  VALUES (v_tenant_id, v_user_id, 'tenant_owner', 'active', pg_catalog.now());

  UPDATE public.user_profiles SET active_tenant_id = v_tenant_id WHERE id = v_user_id;

  INSERT INTO public.tenant_truck_setup (tenant_id) VALUES (v_tenant_id) ON CONFLICT DO NOTHING;

  RETURN v_tenant_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_additional_workspace(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_additional_workspace(text, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- RLS: tenant_truck_setup
-- ---------------------------------------------------------------------------

ALTER TABLE public.tenant_truck_setup ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_truck_setup FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_truck_setup_select_member
  ON public.tenant_truck_setup FOR SELECT TO authenticated
  USING (tenant_id IN (SELECT public.user_tenant_ids()));

CREATE POLICY tenant_truck_setup_insert_owner
  ON public.tenant_truck_setup FOR INSERT TO authenticated
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']));

CREATE POLICY tenant_truck_setup_update_owner
  ON public.tenant_truck_setup FOR UPDATE TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']));

CREATE POLICY tenant_truck_setup_platform_admin
  ON public.tenant_truck_setup FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

-- ---------------------------------------------------------------------------
-- RLS: tenant_invites
-- ---------------------------------------------------------------------------

ALTER TABLE public.tenant_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_invites FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_invites_select_staff
  ON public.tenant_invites FOR SELECT TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

CREATE POLICY tenant_invites_insert_owner
  ON public.tenant_invites FOR INSERT TO authenticated
  WITH CHECK (
    public.has_tenant_role(tenant_id, ARRAY['tenant_owner'])
    AND created_by = auth.uid()
  );

CREATE POLICY tenant_invites_update_owner
  ON public.tenant_invites FOR UPDATE TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']));

CREATE POLICY tenant_invites_platform_admin
  ON public.tenant_invites FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

REVOKE ALL ON TABLE public.tenant_truck_setup FROM PUBLIC;
REVOKE ALL ON TABLE public.tenant_truck_setup FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.tenant_truck_setup TO authenticated;

REVOKE ALL ON TABLE public.tenant_invites FROM PUBLIC;
REVOKE ALL ON TABLE public.tenant_invites FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.tenant_invites TO authenticated;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON TABLE public.tenant_truck_setup TO service_role;
    GRANT ALL ON TABLE public.tenant_invites TO service_role;
    GRANT EXECUTE ON FUNCTION public.check_workspace_slug_available(text) TO service_role;
    GRANT EXECUTE ON FUNCTION public.create_onboarding_workspace(text, text, text) TO service_role;
    GRANT EXECUTE ON FUNCTION public.create_additional_workspace(text, text) TO service_role;
  END IF;
END
$grants$;