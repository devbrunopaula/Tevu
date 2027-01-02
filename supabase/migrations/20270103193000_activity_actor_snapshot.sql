-- Actor snapshots for activity_log.
-- Every row records who acted, with the name, email, and role frozen at write time.
-- Apply on Dev only.

ALTER TABLE public.activity_log
  ADD COLUMN IF NOT EXISTS actor_user_id uuid,
  ADD COLUMN IF NOT EXISTS actor_staff_id uuid,
  ADD COLUMN IF NOT EXISTS api_key_id uuid,
  ADD COLUMN IF NOT EXISTS actor_name text,
  ADD COLUMN IF NOT EXISTS actor_email text,
  ADD COLUMN IF NOT EXISTS ip_address text,
  ADD COLUMN IF NOT EXISTS device text;

UPDATE public.activity_log
SET ip_address = COALESCE(ip_address, ip)
WHERE ip_address IS NULL AND ip IS NOT NULL;

ALTER TABLE public.activity_log DROP CONSTRAINT IF EXISTS activity_log_actor_type_check;

UPDATE public.activity_log
SET actor_type = CASE actor_type
  WHEN 'tenant_user' THEN 'user'
  WHEN 'platform_staff' THEN 'staff'
  ELSE actor_type
END
WHERE actor_type IN ('tenant_user', 'platform_staff');

UPDATE public.activity_log AS log
SET
  actor_user_id = CASE WHEN log.actor_type = 'user' THEN COALESCE(log.actor_user_id, log.actor_id) ELSE log.actor_user_id END,
  actor_staff_id = CASE WHEN log.actor_type = 'staff' THEN COALESCE(log.actor_staff_id, log.actor_id) ELSE log.actor_staff_id END,
  actor_name = COALESCE(
    NULLIF(log.actor_name, ''),
    CASE
      WHEN log.actor_type = 'system' THEN COALESCE(NULLIF(log.actor_role, ''), 'System')
      WHEN log.actor_type = 'api_key' THEN COALESCE(NULLIF(log.target, ''), NULLIF(log.actor_role, ''), 'API key')
      ELSE NULL
    END,
    NULLIF(profile.full_name, ''),
    NULLIF(profile.email, ''),
    'Unknown actor'
  ),
  actor_email = COALESCE(NULLIF(log.actor_email, ''), profile.email),
  actor_role = COALESCE(NULLIF(log.actor_role, ''), CASE WHEN log.actor_type = 'system' THEN 'system' WHEN log.actor_type = 'api_key' THEN 'api_key' ELSE 'user' END),
  request_id = COALESCE(NULLIF(log.request_id, ''), log.id::text),
  device = COALESCE(NULLIF(log.device, ''), NULLIF(log.user_agent, ''))
FROM public.user_profiles AS profile
WHERE profile.id = COALESCE(log.actor_user_id, log.actor_staff_id, log.actor_id);

UPDATE public.activity_log
SET actor_user_id = actor_id
WHERE actor_type = 'user' AND actor_user_id IS NULL AND actor_id IS NOT NULL;

UPDATE public.activity_log
SET actor_staff_id = actor_id
WHERE actor_type = 'staff' AND actor_staff_id IS NULL AND actor_id IS NOT NULL;

UPDATE public.activity_log
SET
  actor_name = COALESCE(NULLIF(actor_name, ''), CASE WHEN actor_type = 'system' THEN 'System' WHEN actor_type = 'api_key' THEN COALESCE(NULLIF(target, ''), 'API key') ELSE 'Unknown actor' END),
  actor_role = COALESCE(NULLIF(actor_role, ''), actor_type),
  actor_email = CASE WHEN actor_type IN ('user', 'staff') THEN COALESCE(NULLIF(actor_email, ''), 'unknown@invalid') ELSE actor_email END,
  request_id = COALESCE(NULLIF(request_id, ''), id::text)
WHERE actor_name IS NULL OR actor_role IS NULL OR request_id IS NULL OR (actor_type IN ('user', 'staff') AND actor_email IS NULL);

ALTER TABLE public.activity_log
  ALTER COLUMN actor_name SET NOT NULL,
  ALTER COLUMN actor_role SET NOT NULL,
  ALTER COLUMN request_id SET NOT NULL;

ALTER TABLE public.activity_log
  ADD CONSTRAINT activity_log_actor_type_check CHECK (actor_type IN ('user', 'staff', 'system', 'api_key'));

ALTER TABLE public.activity_log
  ADD CONSTRAINT activity_log_actor_snapshot_check CHECK (
    (actor_type = 'user' AND actor_user_id IS NOT NULL AND actor_email IS NOT NULL)
    OR (actor_type = 'staff' AND actor_staff_id IS NOT NULL AND actor_email IS NOT NULL)
    OR (actor_type = 'system')
    OR (actor_type = 'api_key')
  );

CREATE OR REPLACE FUNCTION public.activity_staff_short_name(p_name text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_name IS NULL OR length(trim(p_name)) = 0 THEN 'Support'
    WHEN position(' ' IN trim(p_name)) = 0 THEN trim(p_name)
    ELSE split_part(trim(p_name), ' ', 1) || ' ' || upper(left(regexp_replace(trim(p_name), '^.*\s', ''), 1)) || '.'
  END;
$$;

CREATE OR REPLACE FUNCTION public.log_activity(
  p_tenant_id uuid,
  p_actor_id uuid,
  p_actor_type text,
  p_actor_role text,
  p_visibility text,
  p_area text,
  p_entity_type text,
  p_entity_id text,
  p_action text,
  p_summary text,
  p_target text,
  p_before jsonb,
  p_after jsonb,
  p_reason text,
  p_ip text,
  p_user_agent text,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_id uuid;
  v_type text;
  v_name text;
  v_email text;
  v_role text;
  v_user uuid;
  v_staff uuid;
  v_key uuid;
BEGIN
  v_type := CASE p_actor_type
    WHEN 'tenant_user' THEN 'user'
    WHEN 'platform_staff' THEN 'staff'
    ELSE p_actor_type
  END;

  IF v_type IS NULL OR v_type NOT IN ('user', 'staff', 'system', 'api_key') THEN
    RAISE EXCEPTION 'invalid actor_type' USING ERRCODE = '22023';
  END IF;
  IF p_visibility IS NULL OR p_visibility NOT IN ('tenant', 'platform_only') THEN
    RAISE EXCEPTION 'invalid visibility' USING ERRCODE = '22023';
  END IF;
  IF p_action IS NULL OR length(trim(p_action)) = 0 OR p_summary IS NULL OR length(trim(p_summary)) = 0 THEN
    RAISE EXCEPTION 'action and summary are required' USING ERRCODE = '22023';
  END IF;

  IF v_type = 'user' THEN
    IF p_actor_id IS NULL THEN
      RAISE EXCEPTION 'actor_user_id is required' USING ERRCODE = '22023';
    END IF;
    v_user := p_actor_id;
    SELECT
      COALESCE(NULLIF(profile.full_name, ''), NULLIF(profile.email, ''), 'User'),
      COALESCE(NULLIF(profile.email, ''), 'unknown@invalid'),
      COALESCE(NULLIF(p_actor_role, ''), 'user')
    INTO v_name, v_email, v_role
    FROM public.user_profiles AS profile
    WHERE profile.id = p_actor_id;
    IF v_name IS NULL THEN
      RAISE EXCEPTION 'actor snapshot is required' USING ERRCODE = '22023';
    END IF;
  ELSIF v_type = 'staff' THEN
    IF p_actor_id IS NULL THEN
      RAISE EXCEPTION 'actor_staff_id is required' USING ERRCODE = '22023';
    END IF;
    v_staff := p_actor_id;
    SELECT
      COALESCE(NULLIF(profile.full_name, ''), NULLIF(profile.email, ''), 'Staff'),
      COALESCE(NULLIF(profile.email, ''), 'unknown@invalid'),
      COALESCE(NULLIF(p_actor_role, ''), staff.role::text, 'staff')
    INTO v_name, v_email, v_role
    FROM public.user_profiles AS profile
    LEFT JOIN public.platform_staff AS staff ON staff.user_id = profile.id
    WHERE profile.id = p_actor_id;
    IF v_name IS NULL THEN
      RAISE EXCEPTION 'actor snapshot is required' USING ERRCODE = '22023';
    END IF;
  ELSIF v_type = 'api_key' THEN
    v_key := p_actor_id;
    IF v_key IS NULL THEN
      RAISE EXCEPTION 'api_key_id is required' USING ERRCODE = '22023';
    END IF;
    v_name := COALESCE(NULLIF(p_target, ''), NULLIF(p_actor_role, ''), 'API key');
    v_role := COALESCE(NULLIF(p_actor_role, ''), 'api_key');
  ELSE
    v_name := COALESCE(NULLIF(p_actor_role, ''), NULLIF(p_target, ''), 'System');
    v_role := 'system';
  END IF;

  INSERT INTO public.activity_log (
    tenant_id, actor_id, actor_type, actor_role, actor_user_id, actor_staff_id, api_key_id,
    actor_name, actor_email, visibility, area, entity_type, entity_id, action, summary, target,
    before, after, reason, ip, ip_address, user_agent, device, request_id
  )
  VALUES (
    p_tenant_id, p_actor_id, v_type, v_role, v_user, v_staff, v_key,
    v_name, v_email, p_visibility, COALESCE(NULLIF(trim(p_area), ''), 'admin'),
    p_entity_type, p_entity_id, trim(p_action), trim(p_summary), p_target, p_before, p_after,
    p_reason, p_ip, p_ip, p_user_agent, p_user_agent, COALESCE(NULLIF(p_request_id, ''), gen_random_uuid()::text)
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.log_activity(uuid, uuid, text, text, text, text, text, text, text, text, text, jsonb, jsonb, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_activity(uuid, uuid, text, text, text, text, text, text, text, text, text, jsonb, jsonb, text, text, text, text) TO service_role;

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
    AND (p_actor_id IS NULL OR log.actor_user_id = p_actor_id OR log.actor_staff_id = p_actor_id OR log.api_key_id = p_actor_id OR log.actor_id = p_actor_id)
    AND (p_area IS NULL OR length(trim(p_area)) = 0 OR log.area = trim(p_area))
    AND (p_action IS NULL OR length(trim(p_action)) = 0 OR log.action = trim(p_action) OR log.action ILIKE '%.' || trim(p_action));

  SELECT COALESCE(jsonb_agg(item ORDER BY item ->> 'created_at' DESC), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT jsonb_build_object(
      'id', log.id,
      'created_at', log.created_at,
      'actor_id', COALESCE(log.actor_user_id, log.actor_staff_id, log.api_key_id),
      'actor_type', log.actor_type,
      'actor_role', log.actor_role,
      'actor_name', CASE
        WHEN log.actor_type = 'staff' THEN 'Tevu Support · ' || public.activity_staff_short_name(log.actor_name)
        ELSE log.actor_name
      END,
      'actor_label', CASE
        WHEN log.actor_type = 'staff' THEN 'Tevu Support'
        WHEN log.actor_type = 'system' THEN 'System'
        WHEN log.actor_type = 'api_key' THEN 'API key'
        WHEN log.actor_role = 'tenant_owner' THEN 'Account Owner'
        WHEN log.actor_role = 'dispatcher' THEN 'Office admin'
        WHEN log.actor_role = 'driver' THEN 'Driver'
        ELSE log.actor_role
      END,
      'actor_email', CASE WHEN log.actor_type = 'user' THEN log.actor_email ELSE NULL END,
      'ip_address', log.ip_address,
      'user_agent', log.user_agent,
      'device', log.device,
      'request_id', log.request_id,
      'area', log.area,
      'action', log.action,
      'summary', log.summary,
      'target', log.target,
      'before', log.before,
      'after', log.after,
      'reason', log.reason
    ) AS item
    FROM public.activity_log AS log
    WHERE log.tenant_id = p_tenant_id
      AND log.visibility = 'tenant'
      AND (p_from IS NULL OR log.created_at >= p_from)
      AND (p_to IS NULL OR log.created_at <= p_to)
      AND (p_actor_id IS NULL OR log.actor_user_id = p_actor_id OR log.actor_staff_id = p_actor_id OR log.api_key_id = p_actor_id OR log.actor_id = p_actor_id)
      AND (p_area IS NULL OR length(trim(p_area)) = 0 OR log.area = trim(p_area))
      AND (p_action IS NULL OR length(trim(p_action)) = 0 OR log.action = trim(p_action) OR log.action ILIKE '%.' || trim(p_action))
    ORDER BY log.created_at DESC
    LIMIT v_limit OFFSET v_offset
  ) AS page;

  RETURN jsonb_build_object('total', v_total, 'rows', v_rows);
END;
$$;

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
        COALESCE(log.actor_user_id, log.actor_staff_id, log.api_key_id) AS actor_id,
        CASE
          WHEN log.actor_type = 'staff' THEN 'Tevu Support · ' || public.activity_staff_short_name(log.actor_name)
          ELSE log.actor_name
        END AS actor_name
      FROM public.activity_log AS log
      WHERE log.tenant_id = p_tenant_id
        AND log.visibility = 'tenant'
        AND COALESCE(log.actor_user_id, log.actor_staff_id, log.api_key_id) IS NOT NULL
    ) AS actors
  ), '[]'::jsonb);
END;
$$;
