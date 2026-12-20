-- Company contacts, internal notes, conversation history, and load links.
--
-- Every row carries tenant_id. Authenticated members of that company share
-- the rows. Another company cannot read or write them. Load links reference
-- existing loads and do not change how loads are inserted.

-- ---------------------------------------------------------------------------
-- Contacts
-- ---------------------------------------------------------------------------

CREATE TABLE public.contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 1 AND 160),
  company text CHECK (company IS NULL OR char_length(company) <= 160),
  role text CHECK (role IS NULL OR char_length(role) <= 120),
  contact_type text CHECK (contact_type IS NULL OR contact_type IN ('broker', 'shipper', 'receiver', 'vendor', 'other')),
  email text CHECK (email IS NULL OR (char_length(email) <= 180 AND position('@' IN email) > 1)),
  phone text CHECK (phone IS NULL OR char_length(phone) <= 40),
  street_address text CHECK (street_address IS NULL OR char_length(street_address) <= 400),
  location text CHECK (location IS NULL OR char_length(location) <= 160),
  customer_since date,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.contacts IS
  'People a company works with. Shared by every active member of that company.';

CREATE INDEX contacts_tenant_id_idx ON public.contacts (tenant_id);
CREATE INDEX contacts_tenant_name_idx ON public.contacts (tenant_id, full_name);

CREATE TRIGGER trg_contacts_set_updated_at
  BEFORE UPDATE ON public.contacts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Notes
-- ---------------------------------------------------------------------------

CREATE TABLE public.contact_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts (id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 4000),
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.contact_notes IS
  'Internal notes about a contact. Newest notes are listed first in the app.';

CREATE INDEX contact_notes_tenant_id_idx ON public.contact_notes (tenant_id);
CREATE INDEX contact_notes_contact_created_idx ON public.contact_notes (contact_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Conversations
-- ---------------------------------------------------------------------------

CREATE TABLE public.contact_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts (id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('email', 'call', 'message')),
  subject text NOT NULL CHECK (char_length(btrim(subject)) BETWEEN 1 AND 200),
  summary text CHECK (summary IS NULL OR char_length(summary) <= 2000),
  occurred_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.contact_conversations IS
  'Email, call, and message history for a contact.';

CREATE INDEX contact_conversations_tenant_id_idx ON public.contact_conversations (tenant_id);
CREATE INDEX contact_conversations_contact_occurred_idx ON public.contact_conversations (contact_id, occurred_at DESC);

-- ---------------------------------------------------------------------------
-- Load links
-- ---------------------------------------------------------------------------

CREATE TABLE public.contact_loads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts (id) ON DELETE CASCADE,
  load_id uuid NOT NULL REFERENCES public.loads (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (tenant_id, contact_id, load_id)
);

COMMENT ON TABLE public.contact_loads IS
  'Links a contact to an existing load. Does not insert or rewrite the load.';

CREATE INDEX contact_loads_tenant_id_idx ON public.contact_loads (tenant_id);
CREATE INDEX contact_loads_contact_id_idx ON public.contact_loads (contact_id);
CREATE INDEX contact_loads_load_id_idx ON public.contact_loads (load_id);

-- ---------------------------------------------------------------------------
-- Guards
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.protect_contact_company()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  privileged boolean;
BEGIN
  IF NEW.tenant_id IS NOT DISTINCT FROM OLD.tenant_id THEN
    RETURN NEW;
  END IF;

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

  RAISE EXCEPTION 'cannot move this record to another company'
    USING ERRCODE = '42501';
END;
$$;

COMMENT ON FUNCTION public.protect_contact_company() IS
  'Keeps tenant_id fixed unless the invoker bypasses row security.';

CREATE TRIGGER trg_contacts_protect_company
  BEFORE UPDATE ON public.contacts
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_contact_company();

CREATE TRIGGER trg_contact_notes_protect_company
  BEFORE UPDATE ON public.contact_notes
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_contact_company();

CREATE TRIGGER trg_contact_conversations_protect_company
  BEFORE UPDATE ON public.contact_conversations
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_contact_company();

CREATE TRIGGER trg_contact_loads_protect_company
  BEFORE UPDATE ON public.contact_loads
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_contact_company();

CREATE FUNCTION public.contact_child_same_company()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  contact_company uuid;
  load_company uuid;
BEGIN
  SELECT contact.tenant_id
  INTO contact_company
  FROM public.contacts AS contact
  WHERE contact.id = NEW.contact_id;

  IF contact_company IS NULL OR contact_company IS DISTINCT FROM NEW.tenant_id THEN
    RAISE EXCEPTION 'contact does not belong to this company'
      USING ERRCODE = '42501';
  END IF;

  IF TG_TABLE_NAME = 'contact_loads' THEN
    SELECT load.tenant_id
    INTO load_company
    FROM public.loads AS load
    WHERE load.id = NEW.load_id;

    IF load_company IS NULL OR load_company IS DISTINCT FROM NEW.tenant_id THEN
      RAISE EXCEPTION 'load does not belong to this company'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.contact_child_same_company() IS
  'Notes, conversations, and load links must stay on the same company as the contact. Load links must also match the load company.';

CREATE TRIGGER trg_contact_notes_same_company
  BEFORE INSERT OR UPDATE ON public.contact_notes
  FOR EACH ROW
  EXECUTE FUNCTION public.contact_child_same_company();

CREATE TRIGGER trg_contact_conversations_same_company
  BEFORE INSERT OR UPDATE ON public.contact_conversations
  FOR EACH ROW
  EXECUTE FUNCTION public.contact_child_same_company();

CREATE TRIGGER trg_contact_loads_same_company
  BEFORE INSERT OR UPDATE ON public.contact_loads
  FOR EACH ROW
  EXECUTE FUNCTION public.contact_child_same_company();

REVOKE ALL ON FUNCTION public.protect_contact_company() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.contact_child_same_company() FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- RLS
-- Members of the company share contacts. Another company cannot see them.
-- ---------------------------------------------------------------------------

ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contacts FORCE ROW LEVEL SECURITY;

ALTER TABLE public.contact_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_notes FORCE ROW LEVEL SECURITY;

ALTER TABLE public.contact_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_conversations FORCE ROW LEVEL SECURITY;

ALTER TABLE public.contact_loads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_loads FORCE ROW LEVEL SECURITY;

CREATE POLICY contacts_select_member
  ON public.contacts
  FOR SELECT
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

CREATE POLICY contacts_select_platform_admin
  ON public.contacts
  FOR SELECT
  TO authenticated
  USING (public.is_platform_super_admin());

CREATE POLICY contacts_insert_member
  ON public.contacts
  FOR INSERT
  TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver'])
  );

CREATE POLICY contacts_insert_platform_admin
  ON public.contacts
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_platform_super_admin()
    AND created_by = auth.uid()
  );

CREATE POLICY contacts_update_member
  ON public.contacts
  FOR UPDATE
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

CREATE POLICY contacts_update_platform_admin
  ON public.contacts
  FOR UPDATE
  TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

CREATE POLICY contacts_delete_member
  ON public.contacts
  FOR DELETE
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

CREATE POLICY contacts_delete_platform_admin
  ON public.contacts
  FOR DELETE
  TO authenticated
  USING (public.is_platform_super_admin());

CREATE POLICY contact_notes_select_member
  ON public.contact_notes
  FOR SELECT
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

CREATE POLICY contact_notes_select_platform_admin
  ON public.contact_notes
  FOR SELECT
  TO authenticated
  USING (public.is_platform_super_admin());

CREATE POLICY contact_notes_insert_member
  ON public.contact_notes
  FOR INSERT
  TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver'])
  );

CREATE POLICY contact_notes_insert_platform_admin
  ON public.contact_notes
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_platform_super_admin()
    AND created_by = auth.uid()
  );

CREATE POLICY contact_notes_update_member
  ON public.contact_notes
  FOR UPDATE
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

CREATE POLICY contact_notes_update_platform_admin
  ON public.contact_notes
  FOR UPDATE
  TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

CREATE POLICY contact_notes_delete_member
  ON public.contact_notes
  FOR DELETE
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

CREATE POLICY contact_notes_delete_platform_admin
  ON public.contact_notes
  FOR DELETE
  TO authenticated
  USING (public.is_platform_super_admin());

CREATE POLICY contact_conversations_select_member
  ON public.contact_conversations
  FOR SELECT
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

CREATE POLICY contact_conversations_select_platform_admin
  ON public.contact_conversations
  FOR SELECT
  TO authenticated
  USING (public.is_platform_super_admin());

CREATE POLICY contact_conversations_insert_member
  ON public.contact_conversations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver'])
  );

CREATE POLICY contact_conversations_insert_platform_admin
  ON public.contact_conversations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_platform_super_admin()
    AND created_by = auth.uid()
  );

CREATE POLICY contact_conversations_update_member
  ON public.contact_conversations
  FOR UPDATE
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

CREATE POLICY contact_conversations_update_platform_admin
  ON public.contact_conversations
  FOR UPDATE
  TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

CREATE POLICY contact_conversations_delete_member
  ON public.contact_conversations
  FOR DELETE
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

CREATE POLICY contact_conversations_delete_platform_admin
  ON public.contact_conversations
  FOR DELETE
  TO authenticated
  USING (public.is_platform_super_admin());

CREATE POLICY contact_loads_select_member
  ON public.contact_loads
  FOR SELECT
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

CREATE POLICY contact_loads_select_platform_admin
  ON public.contact_loads
  FOR SELECT
  TO authenticated
  USING (public.is_platform_super_admin());

CREATE POLICY contact_loads_insert_member
  ON public.contact_loads
  FOR INSERT
  TO authenticated
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

CREATE POLICY contact_loads_insert_platform_admin
  ON public.contact_loads
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_platform_super_admin());

CREATE POLICY contact_loads_update_member
  ON public.contact_loads
  FOR UPDATE
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']))
  WITH CHECK (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

CREATE POLICY contact_loads_update_platform_admin
  ON public.contact_loads
  FOR UPDATE
  TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

CREATE POLICY contact_loads_delete_member
  ON public.contact_loads
  FOR DELETE
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']));

CREATE POLICY contact_loads_delete_platform_admin
  ON public.contact_loads
  FOR DELETE
  TO authenticated
  USING (public.is_platform_super_admin());

-- ---------------------------------------------------------------------------
-- Grants
-- Table-level INSERT includes id. A column list that omits id breaks inserts
-- that send the primary key (see api_keys).
-- ---------------------------------------------------------------------------

REVOKE ALL ON TABLE public.contacts FROM PUBLIC;
REVOKE ALL ON TABLE public.contacts FROM anon;
REVOKE ALL ON TABLE public.contacts FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.contacts TO authenticated;

REVOKE ALL ON TABLE public.contact_notes FROM PUBLIC;
REVOKE ALL ON TABLE public.contact_notes FROM anon;
REVOKE ALL ON TABLE public.contact_notes FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.contact_notes TO authenticated;

REVOKE ALL ON TABLE public.contact_conversations FROM PUBLIC;
REVOKE ALL ON TABLE public.contact_conversations FROM anon;
REVOKE ALL ON TABLE public.contact_conversations FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.contact_conversations TO authenticated;

REVOKE ALL ON TABLE public.contact_loads FROM PUBLIC;
REVOKE ALL ON TABLE public.contact_loads FROM anon;
REVOKE ALL ON TABLE public.contact_loads FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.contact_loads TO authenticated;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.contacts TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.contact_notes TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.contact_conversations TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.contact_loads TO service_role;
  END IF;
END
$grants$;
