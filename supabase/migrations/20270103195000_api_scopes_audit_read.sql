-- Add audit:read through public.api_scopes.
-- Same table shape as PR #228. Inserts are additive. The legacy
-- api_keys_scopes_check is dropped when present and is never recreated.
-- Apply on Dev only.

CREATE TABLE IF NOT EXISTS public.api_scopes (
  scope text PRIMARY KEY CHECK (char_length(scope) BETWEEN 3 AND 64),
  description text
);

COMMENT ON TABLE public.api_scopes IS
  'Allowed Tevu Public API key scopes. Feature migrations insert new rows; api_keys validate against this table.';

INSERT INTO public.api_scopes (scope, description)
VALUES
  ('loads:read', 'Read loads'),
  ('loads:write', 'Create and update loads'),
  ('documents:read', 'Read load documents'),
  ('documents:write', 'Upload load documents'),
  ('costs:read', 'Read Cost Per Mile'),
  ('costs:write', 'Update Cost Per Mile'),
  ('settlements:read', 'Read settlements'),
  ('settlements:write', 'Create and update settlements'),
  ('equipment:read', 'Read equipment and maintenance'),
  ('equipment:write', 'Create and update equipment and maintenance'),
  ('ifta:read', 'Read IFTA reports and smart fuel optimization'),
  ('eld:write', 'Import ELD logs'),
  ('telematics:write', 'Post GPS breadcrumbs'),
  ('freight_intel:read', 'Read Freight Intel snapshots'),
  ('freight_intel:write', 'Calculate Freight Intel verdicts'),
  ('integrations:read', 'Read marketplace integration status'),
  ('reports:read', 'Read company reports and exports'),
  ('audit:read', 'Read company audit log activity')
ON CONFLICT (scope) DO NOTHING;

-- Keep scopes already allowed by the live check or already stored on keys,
-- including scopes added by other open pull requests.
DO $$
DECLARE
  constraint_def text;
BEGIN
  IF to_regclass('public.api_keys') IS NULL THEN
    RETURN;
  END IF;

  SELECT pg_catalog.pg_get_constraintdef(con.oid)
    INTO constraint_def
  FROM pg_catalog.pg_constraint AS con
  JOIN pg_catalog.pg_class AS rel ON rel.oid = con.conrelid
  JOIN pg_catalog.pg_namespace AS nsp ON nsp.oid = rel.relnamespace
  WHERE nsp.nspname = 'public'
    AND rel.relname = 'api_keys'
    AND con.contype = 'c'
    AND pg_catalog.pg_get_constraintdef(con.oid) ILIKE '%scopes%'
  LIMIT 1;

  INSERT INTO public.api_scopes (scope)
  SELECT DISTINCT matched.scope[1]
  FROM regexp_matches(COALESCE(constraint_def, ''), '''([a-z][a-z0-9_]*:[a-z][a-z0-9_]*)''', 'g') AS matched(scope)
  ON CONFLICT (scope) DO NOTHING;

  INSERT INTO public.api_scopes (scope)
  SELECT DISTINCT scope
  FROM public.api_keys, unnest(scopes) AS scope
  ON CONFLICT (scope) DO NOTHING;
END
$$;

CREATE OR REPLACE FUNCTION public.validate_api_key_scopes()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  allowed text[];
  unknown text[];
BEGIN
  IF NEW.scopes IS NULL OR cardinality(NEW.scopes) < 1 THEN
    RAISE EXCEPTION 'api key must include at least one scope'
      USING ERRCODE = '23514';
  END IF;

  SELECT coalesce(array_agg(s.scope), ARRAY[]::text[])
  INTO allowed
  FROM public.api_scopes AS s;

  SELECT coalesce(array_agg(distinct u), ARRAY[]::text[])
  INTO unknown
  FROM unnest(NEW.scopes) AS u
  WHERE NOT (u = ANY (allowed));

  IF cardinality(unknown) > 0 THEN
    RAISE EXCEPTION 'unknown api key scope(s): %', array_to_string(unknown, ', ')
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.validate_api_key_scopes() IS
  'Ensures api_keys.scopes is non-empty and each entry exists in public.api_scopes.';

DO $api_keys_scopes_trigger$
DECLARE
  constraint_name text;
BEGIN
  IF to_regclass('public.api_keys') IS NULL THEN
    RETURN;
  END IF;

  SELECT con.conname
  INTO constraint_name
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

  DROP TRIGGER IF EXISTS trg_api_keys_validate_scopes ON public.api_keys;

  CREATE TRIGGER trg_api_keys_validate_scopes
    BEFORE INSERT OR UPDATE OF scopes ON public.api_keys
    FOR EACH ROW
    EXECUTE FUNCTION public.validate_api_key_scopes();
END
$api_keys_scopes_trigger$;
