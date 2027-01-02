-- Keep api_keys_scopes_check additive.
-- Dev already applied the earlier audit scope migration. This re-applies the
-- union so scopes added by other open pull requests, such as billing:read,
-- stay allowed. Apply on Dev only.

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
