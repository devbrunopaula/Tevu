-- Office-only contact deletion, load contact FK with snapshots, contacts API scopes.
-- Idempotent. Dev-only migration path.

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
-- API keys: contacts:read and contacts:write
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  constraint_name text;
BEGIN
  IF to_regclass('public.api_keys') IS NULL THEN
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

  ALTER TABLE public.api_keys
    ADD CONSTRAINT api_keys_scopes_check CHECK (
      cardinality(scopes) BETWEEN 1 AND 19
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
        'reports:read',
        'contacts:read',
        'contacts:write'
      ]::text[]
    );
END
$$;