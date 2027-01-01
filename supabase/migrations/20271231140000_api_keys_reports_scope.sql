-- Allow the reports:read scope on company API keys.
-- Idempotent. Apply on Dev only. Never apply to production from this repo.

DO $$
DECLARE
  constraint_name text;
BEGIN
  SELECT con.conname INTO constraint_name
  FROM pg_catalog.pg_constraint AS con
  JOIN pg_catalog.pg_class AS rel ON rel.oid = con.conrelid
  JOIN pg_catalog.pg_namespace AS nsp ON nsp.oid = rel.relnamespace
  WHERE nsp.nspname = 'public'
    AND rel.relname = 'api_keys'
    AND con.contype = 'c'
    AND pg_catalog.pg_get_constraintdef(con.oid) ILIKE '%scopes%';

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.api_keys DROP CONSTRAINT %I', constraint_name);
  END IF;
END
$$;

ALTER TABLE public.api_keys
  ADD CONSTRAINT api_keys_scopes_check CHECK (
    cardinality(scopes) BETWEEN 1 AND 17
    AND scopes <@ ARRAY[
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
    ]::text[]
  );
