-- Add billing:read to api_keys without dropping scopes added by other migrations.
-- Later files on this branch, and open PRs, still rewrite api_keys_scopes_check.
-- This file runs after those known timestamps and unions billing:read into
-- whatever the current constraint already allows. Apply on Dev only.

DO $$
DECLARE
  constraint_name text;
  constraint_def text;
  allowed text[] := ARRAY[]::text[];
  scope text;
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
    AND pg_catalog.pg_get_constraintdef(con.oid) ILIKE '%scopes%'
  LIMIT 1;

  IF constraint_def IS NOT NULL THEN
    FOR scope IN
      SELECT match[1]
      FROM regexp_matches(constraint_def, '([a-z][a-z0-9_]*:[a-z][a-z0-9_]*)', 'g') AS match
    LOOP
      IF NOT scope = ANY (allowed) THEN
        allowed := array_append(allowed, scope);
      END IF;
    END LOOP;
  END IF;

  FOR scope IN
    SELECT DISTINCT stored.scope
    FROM public.api_keys AS keys
    CROSS JOIN LATERAL unnest(keys.scopes) AS stored(scope)
  LOOP
    IF scope IS NOT NULL AND NOT scope = ANY (allowed) THEN
      allowed := array_append(allowed, scope);
    END IF;
  END LOOP;

  IF cardinality(allowed) = 0 THEN
    RAISE EXCEPTION 'api_keys_scopes_check has no existing scopes to keep';
  END IF;

  IF NOT 'billing:read' = ANY (allowed) THEN
    allowed := array_append(allowed, 'billing:read');
  END IF;

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.api_keys DROP CONSTRAINT %I', constraint_name);
  END IF;

  EXECUTE format(
    'ALTER TABLE public.api_keys ADD CONSTRAINT api_keys_scopes_check CHECK (cardinality(scopes) BETWEEN 1 AND %s AND scopes <@ %L::text[])',
    cardinality(allowed),
    allowed
  );
END
$$;
