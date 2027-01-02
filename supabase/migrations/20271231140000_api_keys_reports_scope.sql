-- Allow the reports:read scope on company API keys.
-- Idempotent. Apply on Dev only. Never apply to production from this repo.

-- Add scopes through public.api_scopes when that table exists.
-- Never recreate api_keys_scopes_check once the lookup table is present.
DO $$
DECLARE
  constraint_name text;
BEGIN
  IF to_regclass('public.api_scopes') IS NOT NULL THEN
    INSERT INTO public.api_scopes (scope)
    VALUES
    ('reports:read')
    ON CONFLICT (scope) DO NOTHING;
  END IF;

  IF to_regclass('public.api_keys') IS NULL THEN
    RETURN;
  END IF;

  IF to_regclass('public.api_scopes') IS NULL THEN
    RETURN;
  END IF;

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

