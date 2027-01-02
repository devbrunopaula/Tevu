-- Tenant Settings > Audit Log.
-- Account Owners and office admins (dispatcher) can read visibility=tenant rows
-- for their own company. Drivers cannot. Apply on Dev only.

CREATE OR REPLACE FUNCTION public.tenant_can_view_audit(p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT p_tenant_id IS NOT NULL
    AND public.has_tenant_role(p_tenant_id, ARRAY['tenant_owner', 'dispatcher']::text[]);
$$;

REVOKE ALL ON FUNCTION public.tenant_can_view_audit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tenant_can_view_audit(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.tenant_list_activity(
  p_tenant_id uuid,
  p_from timestamptz DEFAULT NULL,
  p_to timestamptz DEFAULT NULL,
  p_actor_id uuid DEFAULT NULL,
  p_area text DEFAULT NULL,
  p_action text DEFAULT NULL,
  p_limit integer DEFAULT 8,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 8), 100));
  v_offset integer := GREATEST(0, COALESCE(p_offset, 0));
  v_total integer;
  v_rows jsonb;
BEGIN
  IF NOT COALESCE(public.tenant_can_view_audit(p_tenant_id), false) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT count(*)::integer INTO v_total
  FROM public.activity_log AS log
  WHERE log.tenant_id = p_tenant_id
    AND log.visibility = 'tenant'
    AND (p_from IS NULL OR log.created_at >= p_from)
    AND (p_to IS NULL OR log.created_at <= p_to)
    AND (p_actor_id IS NULL OR log.actor_id = p_actor_id)
    AND (p_area IS NULL OR length(trim(p_area)) = 0 OR log.area = trim(p_area))
    AND (p_action IS NULL OR length(trim(p_action)) = 0 OR log.action = trim(p_action) OR log.action ILIKE '%.' || trim(p_action));

  SELECT COALESCE(jsonb_agg(item ORDER BY item ->> 'created_at' DESC), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT jsonb_build_object(
      'id', log.id,
      'created_at', log.created_at,
      'actor_id', log.actor_id,
      'actor_type', log.actor_type,
      'actor_role', log.actor_role,
      'actor_name', CASE
        WHEN log.actor_type = 'platform_staff' THEN 'Tevu Support'
        WHEN log.actor_type = 'system' THEN 'System'
        WHEN log.actor_type = 'api_key' THEN COALESCE(NULLIF(log.target, ''), NULLIF(log.actor_role, ''), 'API key')
        ELSE COALESCE(NULLIF(to_jsonb(profile) ->> 'display_name', ''), NULLIF(profile.full_name, ''), profile.email, 'User')
      END,
      'actor_label', CASE
        WHEN log.actor_type = 'platform_staff' THEN 'Platform support'
        WHEN log.actor_type = 'system' THEN 'Automated'
        WHEN log.actor_type = 'api_key' THEN COALESCE(NULLIF(log.actor_role, ''), 'Dispatch integration')
        WHEN log.actor_role = 'tenant_owner' THEN 'Owner'
        WHEN log.actor_role = 'dispatcher' THEN 'Office Staff'
        WHEN log.actor_role = 'driver' THEN 'Driver'
        ELSE COALESCE(log.actor_role, 'User')
      END,
      'area', log.area,
      'action', log.action,
      'summary', log.summary,
      'target', log.target,
      'before', log.before,
      'after', log.after,
      'reason', log.reason
    ) AS item
    FROM public.activity_log AS log
    LEFT JOIN public.user_profiles AS profile ON profile.id = log.actor_id AND log.actor_type = 'tenant_user'
    WHERE log.tenant_id = p_tenant_id
      AND log.visibility = 'tenant'
      AND (p_from IS NULL OR log.created_at >= p_from)
      AND (p_to IS NULL OR log.created_at <= p_to)
      AND (p_actor_id IS NULL OR log.actor_id = p_actor_id)
      AND (p_area IS NULL OR length(trim(p_area)) = 0 OR log.area = trim(p_area))
      AND (p_action IS NULL OR length(trim(p_action)) = 0 OR log.action = trim(p_action) OR log.action ILIKE '%.' || trim(p_action))
    ORDER BY log.created_at DESC
    LIMIT v_limit OFFSET v_offset
  ) AS page;

  RETURN jsonb_build_object('total', v_total, 'rows', v_rows);
END;
$$;

REVOKE ALL ON FUNCTION public.tenant_list_activity(uuid, timestamptz, timestamptz, uuid, text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tenant_list_activity(uuid, timestamptz, timestamptz, uuid, text, text, integer, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.tenant_activity_actors(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
BEGIN
  IF NOT COALESCE(public.tenant_can_view_audit(p_tenant_id), false) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', actor_id, 'name', actor_name) ORDER BY actor_name)
    FROM (
      SELECT DISTINCT
        log.actor_id,
        COALESCE(NULLIF(to_jsonb(profile) ->> 'display_name', ''), NULLIF(profile.full_name, ''), profile.email, 'User') AS actor_name
      FROM public.activity_log AS log
      JOIN public.user_profiles AS profile ON profile.id = log.actor_id
      WHERE log.tenant_id = p_tenant_id
        AND log.visibility = 'tenant'
        AND log.actor_type = 'tenant_user'
        AND log.actor_id IS NOT NULL
    ) AS actors
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.tenant_activity_actors(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tenant_activity_actors(uuid) TO authenticated;

-- Add audit:read without replacing scopes already allowed by other migrations.
-- The allowed list is the union of the current constraint and audit:read.
DO $$
DECLARE
  constraint_name text;
  constraint_def text;
  existing text[];
  allowed text[];
BEGIN
  IF to_regclass('public.api_keys') IS NULL THEN
    RETURN;
  END IF;

  SELECT con.conname, pg_catalog.pg_get_constraintdef(con.oid)
    INTO constraint_name, constraint_def
  FROM pg_catalog.pg_constraint AS con
  JOIN pg_catalog.pg_class AS rel ON rel.oid = con.conrelid
  JOIN pg_catalog.pg_namespace AS nsp ON nsp.oid = rel.relnamespace
  WHERE nsp.nspname = 'public'
    AND rel.relname = 'api_keys'
    AND con.contype = 'c'
    AND pg_catalog.pg_get_constraintdef(con.oid) ILIKE '%scopes%';

  SELECT COALESCE(array_agg(DISTINCT matched.scope), ARRAY[]::text[])
    INTO existing
  FROM regexp_matches(COALESCE(constraint_def, ''), '''([a-z][a-z0-9_]*:[a-z][a-z0-9_]*)''', 'g') AS matched(scope);

  IF existing IS NULL OR cardinality(existing) = 0 THEN
    existing := ARRAY[
      'loads:read',
      'loads:write',
      'documents:read',
      'documents:write',
      'costs:read',
      'costs:write',
      'settlements:read',
      'settlements:write',
      'equipment:read',
      'equipment:write',
      'ifta:read',
      'eld:write',
      'telematics:write',
      'freight_intel:read',
      'freight_intel:write',
      'integrations:read',
      'reports:read'
    ];
  END IF;

  SELECT ARRAY(
    SELECT DISTINCT scope
    FROM unnest(existing || ARRAY['audit:read']) AS scope
    ORDER BY scope
  ) INTO allowed;

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.api_keys DROP CONSTRAINT %I', constraint_name);
  END IF;

  EXECUTE
    'ALTER TABLE public.api_keys ADD CONSTRAINT api_keys_scopes_check CHECK ('
    || 'cardinality(scopes) BETWEEN 1 AND ' || cardinality(allowed)::text
    || ' AND scopes <@ ' || quote_literal(allowed::text) || '::text[])';
END
$$;
