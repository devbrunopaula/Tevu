-- Contact delete (office-only), load contact FK snapshots, contacts API scopes.
-- Idempotent. Dev-only migration path.
--
-- Merge-safe API scopes: this migration introduces public.api_scopes and a trigger
-- on public.api_keys. Each feature PR adds rows only, e.g.
--   INSERT INTO public.api_scopes (scope) VALUES ('billing:read') ON CONFLICT DO NOTHING;
-- Do not drop/recreate a hardcoded api_keys_scopes_check list (see PRs #226 billing, #227 audit).

-- ---------------------------------------------------------------------------
-- Loads keep a nullable contact FK and denormalized name/address snapshots.
-- ---------------------------------------------------------------------------

ALTER TABLE public.loads ADD COLUMN IF NOT EXISTS contact_id uuid;
ALTER TABLE public.loads ADD COLUMN IF NOT EXISTS linked_contact_full_name text;
ALTER TABLE public.loads ADD COLUMN IF NOT EXISTS linked_contact_street_address text;
ALTER TABLE public.loads ADD COLUMN IF NOT EXISTS linked_contact_location text;

DO $loads_contact_fk$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conname = 'loads_contact_id_fkey'
  ) THEN
    ALTER TABLE public.loads
      ADD CONSTRAINT loads_contact_id_fkey
      FOREIGN KEY (contact_id) REFERENCES public.contacts (id) ON DELETE SET NULL;
  END IF;
END
$loads_contact_fk$;

CREATE INDEX IF NOT EXISTS loads_tenant_contact_id_idx ON public.loads (tenant_id, contact_id);

COMMENT ON COLUMN public.loads.contact_id IS
  'Optional CRM contact linked to this load. Null after the contact is deleted.';

COMMENT ON COLUMN public.loads.linked_contact_full_name IS
  'Snapshot of the linked contact name preserved when the contact row is removed.';

COMMENT ON COLUMN public.loads.linked_contact_street_address IS
  'Snapshot of the linked contact street address preserved when the contact row is removed.';

COMMENT ON COLUMN public.loads.linked_contact_location IS
  'Snapshot of the linked contact city/state preserved when the contact row is removed.';

-- ---------------------------------------------------------------------------
-- Only office staff may delete contacts (drivers can still read and update).
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS contacts_delete_member ON public.contacts;
DROP POLICY IF EXISTS contacts_delete_platform_admin ON public.contacts;

CREATE POLICY contacts_delete_member
  ON public.contacts
  FOR DELETE
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

CREATE POLICY contacts_delete_platform_admin
  ON public.contacts
  FOR DELETE
  TO authenticated
  USING (public.is_platform_super_admin());

-- ---------------------------------------------------------------------------
-- API scopes lookup + trigger (additive, merge-safe across PRs)
-- ---------------------------------------------------------------------------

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
  ('contacts:read', 'Read company contacts'),
  ('contacts:write', 'Delete company contacts')
ON CONFLICT (scope) DO NOTHING;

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