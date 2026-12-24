-- Public API v1: hashed keys, plan access, company pause, and request logs.
--
-- Plaintext keys are never stored. api_keys.key_hash is SHA-256 hex.
-- Authenticated sessions cannot SELECT key_hash. The public API looks keys
-- up with the service role after hashing the bearer token.
--
-- Every table is company-scoped with tenant_id (api_global_settings and
-- api_plan_settings are platform configuration, not company data) and
-- FORCE ROW LEVEL SECURITY.

-- ---------------------------------------------------------------------------
-- Platform configuration
-- ---------------------------------------------------------------------------

CREATE TABLE public.api_global_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  traffic_paused boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_by uuid REFERENCES auth.users (id)
);

COMMENT ON TABLE public.api_global_settings IS
  'Singleton platform switch. When traffic_paused is true, /api/v1 rejects every valid key with 503.';

INSERT INTO public.api_global_settings (id, traffic_paused)
VALUES (true, false);

CREATE TRIGGER trg_api_global_settings_set_updated_at
  BEFORE UPDATE ON public.api_global_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.api_plan_settings (
  plan_tier text PRIMARY KEY CHECK (plan_tier IN ('solo', 'fleet', 'enterprise')),
  api_enabled boolean NOT NULL,
  rate_limit_per_minute integer CHECK (rate_limit_per_minute IS NULL OR rate_limit_per_minute BETWEEN 1 AND 10000),
  max_keys integer CHECK (max_keys IS NULL OR max_keys BETWEEN 0 AND 1000),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_by uuid REFERENCES auth.users (id)
);

COMMENT ON TABLE public.api_plan_settings IS
  'Which commercial plans include API access, and the default per-minute and key limits for each plan.';

COMMENT ON COLUMN public.api_plan_settings.max_keys IS
  'Maximum active keys for a company on this plan. NULL means unlimited.';

INSERT INTO public.api_plan_settings (plan_tier, api_enabled, rate_limit_per_minute, max_keys)
VALUES
  ('solo', false, NULL, NULL),
  ('fleet', true, 60, 3),
  ('enterprise', true, 300, NULL);

CREATE TRIGGER trg_api_plan_settings_set_updated_at
  BEFORE UPDATE ON public.api_plan_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.api_company_controls (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants (id) ON DELETE CASCADE,
  paused boolean NOT NULL DEFAULT false,
  paused_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_by uuid REFERENCES auth.users (id)
);

COMMENT ON TABLE public.api_company_controls IS
  'Per-company API pause. A paused company cannot call /api/v1 until access is resumed.';

CREATE TRIGGER trg_api_company_controls_set_updated_at
  BEFORE UPDATE ON public.api_company_controls
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Keys and usage
-- ---------------------------------------------------------------------------

CREATE TABLE public.api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  key_prefix text NOT NULL CHECK (key_prefix ~ '^tv_live_[0-9a-f]{4}$'),
  key_hash text NOT NULL CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  scopes text[] NOT NULL CHECK (
    cardinality(scopes) BETWEEN 1 AND 6
    AND scopes <@ ARRAY['loads:read', 'loads:write', 'documents:read', 'documents:write', 'costs:read', 'costs:write']::text[]
  ),
  expires_at timestamptz,
  rate_limit_per_minute integer NOT NULL CHECK (rate_limit_per_minute BETWEEN 1 AND 10000),
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_by uuid REFERENCES auth.users (id),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.api_keys IS
  'Company API keys. key_hash is SHA-256 of the plaintext key. The plaintext is shown once at creation and is not stored.';

COMMENT ON COLUMN public.api_keys.key_prefix IS
  'Non-secret display prefix, for example tv_live_9f2a. The remaining secret is not stored.';

COMMENT ON COLUMN public.api_keys.key_hash IS
  'SHA-256 hex of the full plaintext key. Authenticated roles cannot select this column.';

CREATE UNIQUE INDEX api_keys_key_hash_key ON public.api_keys (key_hash);

CREATE INDEX api_keys_tenant_created_idx ON public.api_keys (tenant_id, created_at DESC);

CREATE TRIGGER trg_api_keys_set_updated_at
  BEFORE UPDATE ON public.api_keys
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.api_key_usage_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  api_key_id uuid NOT NULL REFERENCES public.api_keys (id) ON DELETE CASCADE,
  method text NOT NULL CHECK (method IN ('GET', 'POST', 'PATCH', 'PUT', 'DELETE')),
  path text NOT NULL CHECK (char_length(path) BETWEEN 1 AND 240),
  status_code integer NOT NULL CHECK (status_code BETWEEN 100 AND 599),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.api_key_usage_logs IS
  'One row per authenticated /api/v1 attempt. Used for per-key rate limits and the 24 hour admin summary.';

CREATE INDEX api_key_usage_logs_key_created_idx ON public.api_key_usage_logs (api_key_id, created_at DESC);

CREATE INDEX api_key_usage_logs_tenant_created_idx ON public.api_key_usage_logs (tenant_id, created_at DESC);

CREATE INDEX api_key_usage_logs_created_idx ON public.api_key_usage_logs (created_at DESC);

-- ---------------------------------------------------------------------------
-- Key insert and update guards
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.enforce_api_key_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  privileged boolean;
  plan_enabled boolean;
  plan_limit integer;
  key_cap integer;
  active_count integer;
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

  IF NEW.created_by IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'cannot create an API key for another user'
      USING ERRCODE = '42501';
  END IF;

  SELECT settings.api_enabled, settings.rate_limit_per_minute, settings.max_keys
  INTO plan_enabled, plan_limit, key_cap
  FROM public.api_plan_settings AS settings
  JOIN public.tenants AS company ON company.plan_tier = settings.plan_tier
  WHERE company.id = NEW.tenant_id;

  IF NOT COALESCE(plan_enabled, false) THEN
    RAISE EXCEPTION 'API access is not included on the current plan'
      USING ERRCODE = '42501';
  END IF;

  IF plan_limit IS NOT NULL AND NEW.rate_limit_per_minute > plan_limit THEN
    RAISE EXCEPTION 'API key rate limit exceeds the plan limit'
      USING ERRCODE = '42501';
  END IF;

  IF key_cap IS NOT NULL THEN
    SELECT count(*)
    INTO active_count
    FROM public.api_keys AS existing
    WHERE existing.tenant_id = NEW.tenant_id
      AND existing.revoked_at IS NULL
      AND (existing.expires_at IS NULL OR existing.expires_at > pg_catalog.now());

    IF active_count >= key_cap THEN
      RAISE EXCEPTION 'API key limit reached for this plan'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.enforce_api_key_insert() IS
  'Rejects API key inserts that skip the plan, exceed the key cap, or set created_by to someone else. Bypass roles are allowed.';

CREATE TRIGGER trg_api_keys_enforce_insert
  BEFORE INSERT ON public.api_keys
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_api_key_insert();

CREATE FUNCTION public.protect_api_key_update()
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

  IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
     OR NEW.name IS DISTINCT FROM OLD.name
     OR NEW.key_prefix IS DISTINCT FROM OLD.key_prefix
     OR NEW.key_hash IS DISTINCT FROM OLD.key_hash
     OR NEW.scopes IS DISTINCT FROM OLD.scopes
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
     OR NEW.rate_limit_per_minute IS DISTINCT FROM OLD.rate_limit_per_minute
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.last_used_at IS DISTINCT FROM OLD.last_used_at THEN
    RAISE EXCEPTION 'API keys can only be revoked'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at THEN
    RAISE EXCEPTION 'a revoked API key stays revoked'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.protect_api_key_update() IS
  'Signed-in users may set revoked_at and nothing else. last_used_at is updated by the service role.';

CREATE TRIGGER trg_api_keys_protect_update
  BEFORE UPDATE ON public.api_keys
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_api_key_update();

REVOKE ALL ON FUNCTION public.enforce_api_key_insert() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.protect_api_key_update() FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

ALTER TABLE public.api_global_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_global_settings FORCE ROW LEVEL SECURITY;

ALTER TABLE public.api_plan_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_plan_settings FORCE ROW LEVEL SECURITY;

ALTER TABLE public.api_company_controls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_company_controls FORCE ROW LEVEL SECURITY;

ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_keys FORCE ROW LEVEL SECURITY;

ALTER TABLE public.api_key_usage_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_key_usage_logs FORCE ROW LEVEL SECURITY;

CREATE POLICY api_global_settings_select
  ON public.api_global_settings
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY api_global_settings_update_admin
  ON public.api_global_settings
  FOR UPDATE
  TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

CREATE POLICY api_plan_settings_select
  ON public.api_plan_settings
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY api_plan_settings_update_admin
  ON public.api_plan_settings
  FOR UPDATE
  TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

CREATE POLICY api_company_controls_select_member
  ON public.api_company_controls
  FOR SELECT
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

CREATE POLICY api_company_controls_select_admin
  ON public.api_company_controls
  FOR SELECT
  TO authenticated
  USING (public.is_platform_super_admin());

CREATE POLICY api_company_controls_insert_admin
  ON public.api_company_controls
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_platform_super_admin());

CREATE POLICY api_company_controls_update_admin
  ON public.api_company_controls
  FOR UPDATE
  TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

CREATE POLICY api_keys_select_owner
  ON public.api_keys
  FOR SELECT
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

CREATE POLICY api_keys_select_admin
  ON public.api_keys
  FOR SELECT
  TO authenticated
  USING (public.is_platform_super_admin());

CREATE POLICY api_keys_insert_owner
  ON public.api_keys
  FOR INSERT
  TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND public.has_tenant_role(tenant_id, ARRAY['tenant_owner'])
  );

CREATE POLICY api_keys_insert_admin
  ON public.api_keys
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_platform_super_admin()
    AND created_by = auth.uid()
  );

CREATE POLICY api_keys_update_owner
  ON public.api_keys
  FOR UPDATE
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner']));

CREATE POLICY api_keys_update_admin
  ON public.api_keys
  FOR UPDATE
  TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

CREATE POLICY api_key_usage_logs_select_member
  ON public.api_key_usage_logs
  FOR SELECT
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

CREATE POLICY api_key_usage_logs_select_admin
  ON public.api_key_usage_logs
  FOR SELECT
  TO authenticated
  USING (public.is_platform_super_admin());

-- ---------------------------------------------------------------------------
-- Privileges
-- Authenticated clients never receive key_hash. Insert still includes it so
-- the creating request can store the hash without reading it back.
-- ---------------------------------------------------------------------------

REVOKE ALL ON TABLE public.api_global_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON TABLE public.api_global_settings TO authenticated;

REVOKE ALL ON TABLE public.api_plan_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON TABLE public.api_plan_settings TO authenticated;

REVOKE ALL ON TABLE public.api_company_controls FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.api_company_controls TO authenticated;

REVOKE ALL ON TABLE public.api_keys FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  id,
  tenant_id,
  name,
  key_prefix,
  scopes,
  expires_at,
  rate_limit_per_minute,
  last_used_at,
  revoked_at,
  created_by,
  created_at,
  updated_at
) ON TABLE public.api_keys TO authenticated;
GRANT INSERT (
  tenant_id,
  name,
  key_prefix,
  key_hash,
  scopes,
  expires_at,
  rate_limit_per_minute,
  created_by
) ON TABLE public.api_keys TO authenticated;
GRANT UPDATE (revoked_at) ON TABLE public.api_keys TO authenticated;

REVOKE ALL ON TABLE public.api_key_usage_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.api_key_usage_logs TO authenticated;

GRANT ALL ON TABLE public.api_global_settings TO service_role;
GRANT ALL ON TABLE public.api_plan_settings TO service_role;
GRANT ALL ON TABLE public.api_company_controls TO service_role;
GRANT ALL ON TABLE public.api_keys TO service_role;
GRANT ALL ON TABLE public.api_key_usage_logs TO service_role;
