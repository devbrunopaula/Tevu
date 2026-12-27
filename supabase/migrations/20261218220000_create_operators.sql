-- Personal operator records.
--
-- A person has an operator record only when public.user_profiles.drives is
-- true. Membership role (tenant_owner, dispatcher, driver) and tenants.plan_tier
-- are never consulted. A solo owner-operator is a tenant_owner with drives
-- true. A dispatcher or office member who does not drive stays drives false
-- and has no operator row, so they have no CDL or medical-card columns.
--
-- The operator row has no tenant_id. It stays the same row when a fleet
-- changes from solo to fleet and hires other people who drive. This migration
-- does not backfill drives from existing roles and does not update tenants,
-- memberships, loads, or login emails.
--
-- user_profiles.theme (light, dark, system) is the shell preference added in
-- 20261218210000_user_profile_theme.sql and is left as it is. Operator
-- preferences below are a separate personal record: language, light/dark
-- theme, and notification settings. Fleet staff cannot read that record.
--
-- Fleet staff can read operational details only during an open tenure on
-- their fleet: contact, CDL expiration, medical-card expiration, and
-- certification name/issuer/dates. They cannot read or write personal
-- documents. Platform super admins can, including the private storage
-- objects. Loads, PODs, and rate confirmations stay on the fleet-owned
-- tables from earlier migrations.

ALTER TABLE public.user_profiles
  ADD COLUMN drives boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.user_profiles.drives IS
  'True when this person drives. Independent of tenant_memberships.role and tenants.plan_tier. An operator row is created only after this becomes true. Defaults false, including for dispatchers and office staff who do not drive.';

GRANT UPDATE (drives) ON TABLE public.user_profiles TO authenticated;

-- Fleet owners may set drives on a member. They may not change any other
-- profile column while they do it. The person and a platform admin still
-- update their own columns through the policies already on user_profiles.
CREATE FUNCTION public.protect_user_profile_member_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  privileged boolean;
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS NOT DISTINCT FROM OLD.id
     AND NEW.email IS NOT DISTINCT FROM OLD.email
     AND NEW.full_name IS NOT DISTINCT FROM OLD.full_name
     AND NEW.phone IS NOT DISTINCT FROM OLD.phone
     AND NEW.is_platform_super_admin IS NOT DISTINCT FROM OLD.is_platform_super_admin
     AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at
     AND NEW.theme IS NOT DISTINCT FROM OLD.theme THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_roles
    WHERE rolname = current_user
      AND (rolsuper OR rolbypassrls)
  )
  INTO privileged;

  IF privileged OR NEW.id = auth.uid() OR COALESCE(public.is_platform_super_admin(), false) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'fleet staff can update only whether a member drives'
    USING ERRCODE = '42501';
END;
$$;

COMMENT ON FUNCTION public.protect_user_profile_member_columns() IS
  'Tenant owners who are allowed to mark that a member drives cannot change name, contact, theme, or the platform-admin flag on that profile.';

CREATE TRIGGER trg_user_profiles_guard_member_columns
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_user_profile_member_columns();

CREATE POLICY user_profiles_update_drives_by_tenant_owner
  ON public.user_profiles
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.tenant_memberships AS membership
      WHERE membership.user_id = user_profiles.id
        AND (SELECT public.has_tenant_role(membership.tenant_id, ARRAY['tenant_owner']))
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.tenant_memberships AS membership
      WHERE membership.user_id = user_profiles.id
        AND (SELECT public.has_tenant_role(membership.tenant_id, ARRAY['tenant_owner']))
    )
  );

-- ---------------------------------------------------------------------------
-- Operator. One row per person who drives. No fleet owner.
-- ---------------------------------------------------------------------------

CREATE TABLE public.operators (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users (id) ON DELETE CASCADE,
  contact_email text CHECK (contact_email IS NULL OR char_length(btrim(contact_email)) > 0),
  contact_phone text CHECK (contact_phone IS NULL OR char_length(btrim(contact_phone)) > 0),
  cdl_expires_on date,
  medical_card_expires_on date,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.operators IS
  'Personal operator record for a person with user_profiles.drives = true. No tenant_id. The same row follows the person from one fleet to the next. CDL and medical dates are operational status, not uploaded files.';

COMMENT ON COLUMN public.operators.user_id IS
  'Login this operator record belongs to. Unique: one personal record per person.';

COMMENT ON COLUMN public.operators.cdl_expires_on IS
  'CDL expiration. The current fleet can read it during an open tenure. The card image, if uploaded, is a private operator document.';

COMMENT ON COLUMN public.operators.medical_card_expires_on IS
  'Medical card expiration. Visible to the current fleet as operational status during an open tenure.';

CREATE TRIGGER trg_operators_set_updated_at
  BEFORE UPDATE ON public.operators
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.operator_certifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id uuid NOT NULL REFERENCES public.operators (id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  issuer text CHECK (issuer IS NULL OR char_length(btrim(issuer)) BETWEEN 1 AND 120),
  issued_on date,
  expires_on date,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CHECK (expires_on IS NULL OR issued_on IS NULL OR expires_on >= issued_on)
);

COMMENT ON TABLE public.operator_certifications IS
  'Qualifications that travel with the operator, such as an endorsement. The current fleet can read them during an open tenure. Uploaded certificate files are private documents, not rows here.';

CREATE INDEX operator_certifications_operator_id_idx
  ON public.operator_certifications (operator_id);

CREATE TRIGGER trg_operator_certifications_set_updated_at
  BEFORE UPDATE ON public.operator_certifications
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.operator_preferences (
  operator_id uuid PRIMARY KEY REFERENCES public.operators (id) ON DELETE CASCADE,
  language text NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'es', 'pt')),
  theme text NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark')),
  notifications jsonb NOT NULL DEFAULT '{"load_updates":true,"document_expirations":true,"messages":true}'::jsonb
    CHECK (pg_catalog.jsonb_typeof(notifications) = 'object'),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.operator_preferences IS
  'Language, light/dark theme, and notification settings for the operator. Personal. Fleets cannot read or write this table. The shell appearance column user_profiles.theme is separate.';

COMMENT ON COLUMN public.operator_preferences.theme IS
  'Operator preference: light or dark. Not the signed-out device theme and not user_profiles.theme.';

COMMENT ON COLUMN public.operator_preferences.notifications IS
  'Object of notification toggles. Defaults: load_updates, document_expirations, and messages.';

CREATE TRIGGER trg_operator_preferences_set_updated_at
  BEFORE UPDATE ON public.operator_preferences
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.operator_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id uuid NOT NULL REFERENCES public.operators (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  doc_type text NOT NULL CHECK (doc_type IN ('resume', 'training', 'other')),
  storage_path text NOT NULL CHECK (
    char_length(storage_path) BETWEEN 3 AND 512
    AND storage_path LIKE user_id::text || '/%'
    AND storage_path !~ '\.\.'
    AND position(chr(92) IN storage_path) = 0
    AND position('//' IN storage_path) = 0
  ),
  file_name text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 180),
  mime_type text NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes >= 0 AND file_size_bytes <= 10485760),
  uploaded_by uuid REFERENCES auth.users (id),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.operator_documents IS
  'Private personal files such as a resume or training record. The path starts with the driver user id, never a tenant id. Fleets cannot read these rows. The owning driver and a platform super admin can.';

COMMENT ON COLUMN public.operator_documents.storage_path IS
  'Private operator-documents object key. First segment is the driver user id, for example <user_id>/resume/<file>.';

CREATE UNIQUE INDEX operator_documents_storage_path_key
  ON public.operator_documents (storage_path);

CREATE INDEX operator_documents_operator_id_idx
  ON public.operator_documents (operator_id);

CREATE INDEX operator_documents_user_id_idx
  ON public.operator_documents (user_id);

CREATE TABLE public.operator_fleet_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id uuid NOT NULL REFERENCES public.operators (id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  started_on date NOT NULL DEFAULT current_date,
  ended_on date,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CHECK (ended_on IS NULL OR ended_on >= started_on)
);

COMMENT ON TABLE public.operator_fleet_history IS
  'Which fleet an operator worked for, with start and end dates. Ended rows stay with that fleet. Loads are not stored here and are not moved when a tenure ends.';

COMMENT ON COLUMN public.operator_fleet_history.ended_on IS
  'Null while the person still has an active membership on this fleet and drives. Set when that membership is no longer active.';

CREATE INDEX operator_fleet_history_tenant_id_idx
  ON public.operator_fleet_history (tenant_id);

CREATE INDEX operator_fleet_history_operator_id_idx
  ON public.operator_fleet_history (operator_id);

CREATE UNIQUE INDEX operator_fleet_history_one_open_tenure_idx
  ON public.operator_fleet_history (operator_id, tenant_id)
  WHERE ended_on IS NULL;

CREATE TRIGGER trg_operator_fleet_history_set_updated_at
  BEFORE UPDATE ON public.operator_fleet_history
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Creating and reconciling the personal record.
-- Role and plan tier are not read. drives false never inserts an operator.
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.operators_require_drives()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.user_profiles AS profile
    WHERE profile.id = NEW.user_id
      AND profile.drives
  ) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'operator records are only for people who drive'
    USING ERRCODE = '42501';
END;
$$;

COMMENT ON FUNCTION public.operators_require_drives() IS
  'Rejects an operator row unless that login has user_profiles.drives = true.';

CREATE TRIGGER trg_operators_require_drives
  BEFORE INSERT OR UPDATE OF user_id ON public.operators
  FOR EACH ROW
  EXECUTE FUNCTION public.operators_require_drives();

CREATE FUNCTION public.ensure_operator_roster(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_operator_id uuid;
  v_drives boolean;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN;
  END IF;

  SELECT profile.drives
  INTO v_drives
  FROM public.user_profiles AS profile
  WHERE profile.id = p_user_id;

  IF NOT COALESCE(v_drives, false) THEN
    UPDATE public.operator_fleet_history AS history
    SET ended_on = current_date
    WHERE history.ended_on IS NULL
      AND history.operator_id IN (
        SELECT operator.id
        FROM public.operators AS operator
        WHERE operator.user_id = p_user_id
      );
    RETURN;
  END IF;

  INSERT INTO public.operators AS operator (user_id, contact_email, contact_phone)
  SELECT profile.id, profile.email, profile.phone
  FROM public.user_profiles AS profile
  WHERE profile.id = p_user_id
  ON CONFLICT (user_id) DO NOTHING;

  SELECT operator.id
  INTO v_operator_id
  FROM public.operators AS operator
  WHERE operator.user_id = p_user_id;

  IF v_operator_id IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.operator_preferences AS preference (operator_id)
  VALUES (v_operator_id)
  ON CONFLICT (operator_id) DO NOTHING;

  UPDATE public.operator_fleet_history AS history
  SET ended_on = current_date
  WHERE history.operator_id = v_operator_id
    AND history.ended_on IS NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.tenant_memberships AS membership
      WHERE membership.user_id = p_user_id
        AND membership.tenant_id = history.tenant_id
        AND membership.status = 'active'
    );

  INSERT INTO public.operator_fleet_history AS history (operator_id, tenant_id, started_on)
  SELECT v_operator_id, membership.tenant_id, current_date
  FROM public.tenant_memberships AS membership
  WHERE membership.user_id = p_user_id
    AND membership.status = 'active'
    AND NOT EXISTS (
      SELECT 1
      FROM public.operator_fleet_history AS open_history
      WHERE open_history.operator_id = v_operator_id
        AND open_history.tenant_id = membership.tenant_id
        AND open_history.ended_on IS NULL
    );
END;
$$;

COMMENT ON FUNCTION public.ensure_operator_roster(uuid) IS
  'When drives is true, ensures one operator row, default preferences, and one open fleet-history row per active membership. When drives is false, does not create an operator row. Does not read membership role or plan tier.';

CREATE FUNCTION public.sync_operator_from_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.drives IS NOT DISTINCT FROM OLD.drives THEN
    RETURN NEW;
  END IF;

  PERFORM public.ensure_operator_roster(NEW.id);
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_user_profiles_sync_operator
  AFTER INSERT OR UPDATE OF drives ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_operator_from_profile();

CREATE FUNCTION public.sync_operator_from_membership()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.user_id IS DISTINCT FROM NEW.user_id THEN
    PERFORM public.ensure_operator_roster(OLD.user_id);
  END IF;

  PERFORM public.ensure_operator_roster(
    CASE WHEN TG_OP = 'DELETE' THEN OLD.user_id ELSE NEW.user_id END
  );

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_tenant_memberships_sync_operator
  AFTER INSERT OR UPDATE OR DELETE ON public.tenant_memberships
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_operator_from_membership();

CREATE FUNCTION public.current_operator_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT operator.id
  FROM public.operators AS operator
  WHERE operator.user_id = auth.uid();
$$;

COMMENT ON FUNCTION public.current_operator_id() IS
  'Operator id for the signed-in user, or NULL when that person has no operator record.';

CREATE FUNCTION public.fleet_can_view_operator(p_operator_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.operators AS operator
    JOIN public.operator_fleet_history AS history
      ON history.operator_id = operator.id
     AND history.ended_on IS NULL
    JOIN public.tenant_memberships AS membership
      ON membership.user_id = operator.user_id
     AND membership.tenant_id = history.tenant_id
     AND membership.status = 'active'
    WHERE operator.id = p_operator_id
      AND public.has_tenant_role(history.tenant_id, ARRAY['tenant_owner', 'dispatcher'])
  );
$$;

COMMENT ON FUNCTION public.fleet_can_view_operator(uuid) IS
  'True when the signed-in tenant owner or dispatcher has an open tenure with this operator. Used for operational fields only, never for documents or preferences.';

CREATE FUNCTION public.operator_has_membership(p_operator_id uuid, p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.operators AS operator
    JOIN public.tenant_memberships AS membership
      ON membership.user_id = operator.user_id
     AND membership.tenant_id = p_tenant_id
    WHERE operator.id = p_operator_id
      AND public.has_tenant_role(p_tenant_id, ARRAY['tenant_owner'])
  );
$$;

COMMENT ON FUNCTION public.operator_has_membership(uuid, uuid) IS
  'True when the operator''s login has a membership on that tenant and the caller is a tenant owner there.';

CREATE FUNCTION public.protect_operator_identity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  privileged boolean;
BEGIN
  IF NEW.user_id IS NOT DISTINCT FROM OLD.user_id THEN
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

  RAISE EXCEPTION 'cannot move an operator record to another login'
    USING ERRCODE = '42501';
END;
$$;

CREATE TRIGGER trg_operators_protect_identity
  BEFORE UPDATE ON public.operators
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_operator_identity();

CREATE FUNCTION public.protect_operator_document()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  owner_user uuid;
  privileged boolean;
BEGIN
  SELECT operator.user_id
  INTO owner_user
  FROM public.operators AS operator
  WHERE operator.id = NEW.operator_id;

  IF owner_user IS NULL THEN
    RAISE EXCEPTION 'operator document needs an operator record'
      USING ERRCODE = '42501';
  END IF;

  NEW.user_id := owner_user;

  IF TG_OP = 'INSERT' AND auth.uid() IS NOT NULL THEN
    NEW.uploaded_by := auth.uid();
  END IF;

  IF TG_OP = 'UPDATE'
     AND (
       NEW.operator_id IS DISTINCT FROM OLD.operator_id
       OR NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.uploaded_by IS DISTINCT FROM OLD.uploaded_by
     ) THEN
    SELECT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_roles
      WHERE rolname = current_user
        AND (rolsuper OR rolbypassrls)
    )
    INTO privileged;

    IF NOT COALESCE(privileged, false) THEN
      RAISE EXCEPTION 'cannot move a personal document to another operator'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_operator_documents_protect
  BEFORE INSERT OR UPDATE ON public.operator_documents
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_operator_document();

CREATE FUNCTION public.protect_operator_fleet_history()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  privileged boolean;
BEGIN
  IF NEW.operator_id IS NOT DISTINCT FROM OLD.operator_id
     AND NEW.tenant_id IS NOT DISTINCT FROM OLD.tenant_id THEN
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

  RAISE EXCEPTION 'cannot move fleet history to another operator or fleet'
    USING ERRCODE = '42501';
END;
$$;

CREATE TRIGGER trg_operator_fleet_history_protect
  BEFORE UPDATE ON public.operator_fleet_history
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_operator_fleet_history();

REVOKE ALL ON FUNCTION public.protect_user_profile_member_columns() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.operators_require_drives() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ensure_operator_roster(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_operator_from_profile() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_operator_from_membership() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.protect_operator_identity() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.protect_operator_document() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.protect_operator_fleet_history() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.current_operator_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.current_operator_id() FROM anon;
GRANT EXECUTE ON FUNCTION public.current_operator_id() TO authenticated;

REVOKE ALL ON FUNCTION public.fleet_can_view_operator(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fleet_can_view_operator(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.fleet_can_view_operator(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.operator_has_membership(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.operator_has_membership(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.operator_has_membership(uuid, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

ALTER TABLE public.operators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operators FORCE ROW LEVEL SECURITY;

ALTER TABLE public.operator_certifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operator_certifications FORCE ROW LEVEL SECURITY;

ALTER TABLE public.operator_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operator_preferences FORCE ROW LEVEL SECURITY;

ALTER TABLE public.operator_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operator_documents FORCE ROW LEVEL SECURITY;

ALTER TABLE public.operator_fleet_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operator_fleet_history FORCE ROW LEVEL SECURITY;

CREATE POLICY operators_select_self
  ON public.operators
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY operators_select_current_fleet
  ON public.operators
  FOR SELECT
  TO authenticated
  USING ((SELECT public.fleet_can_view_operator(id)));

CREATE POLICY operators_select_platform_admin
  ON public.operators
  FOR SELECT
  TO authenticated
  USING ((SELECT public.is_platform_super_admin()));

CREATE POLICY operators_update_self
  ON public.operators
  FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY operators_update_platform_admin
  ON public.operators
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_platform_super_admin()))
  WITH CHECK ((SELECT public.is_platform_super_admin()));

CREATE POLICY operator_certifications_select_self
  ON public.operator_certifications
  FOR SELECT
  TO authenticated
  USING (operator_id = (SELECT public.current_operator_id()));

CREATE POLICY operator_certifications_select_current_fleet
  ON public.operator_certifications
  FOR SELECT
  TO authenticated
  USING ((SELECT public.fleet_can_view_operator(operator_id)));

CREATE POLICY operator_certifications_select_platform_admin
  ON public.operator_certifications
  FOR SELECT
  TO authenticated
  USING ((SELECT public.is_platform_super_admin()));

CREATE POLICY operator_certifications_insert_self
  ON public.operator_certifications
  FOR INSERT
  TO authenticated
  WITH CHECK (operator_id = (SELECT public.current_operator_id()));

CREATE POLICY operator_certifications_update_self
  ON public.operator_certifications
  FOR UPDATE
  TO authenticated
  USING (operator_id = (SELECT public.current_operator_id()))
  WITH CHECK (operator_id = (SELECT public.current_operator_id()));

CREATE POLICY operator_certifications_delete_self
  ON public.operator_certifications
  FOR DELETE
  TO authenticated
  USING (operator_id = (SELECT public.current_operator_id()));

CREATE POLICY operator_certifications_insert_platform_admin
  ON public.operator_certifications
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.is_platform_super_admin()));

CREATE POLICY operator_certifications_update_platform_admin
  ON public.operator_certifications
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_platform_super_admin()))
  WITH CHECK ((SELECT public.is_platform_super_admin()));

CREATE POLICY operator_certifications_delete_platform_admin
  ON public.operator_certifications
  FOR DELETE
  TO authenticated
  USING ((SELECT public.is_platform_super_admin()));

-- Preferences and documents have no fleet policy.
CREATE POLICY operator_preferences_select_self
  ON public.operator_preferences
  FOR SELECT
  TO authenticated
  USING (operator_id = (SELECT public.current_operator_id()));

CREATE POLICY operator_preferences_select_platform_admin
  ON public.operator_preferences
  FOR SELECT
  TO authenticated
  USING ((SELECT public.is_platform_super_admin()));

CREATE POLICY operator_preferences_insert_self
  ON public.operator_preferences
  FOR INSERT
  TO authenticated
  WITH CHECK (operator_id = (SELECT public.current_operator_id()));

CREATE POLICY operator_preferences_update_self
  ON public.operator_preferences
  FOR UPDATE
  TO authenticated
  USING (operator_id = (SELECT public.current_operator_id()))
  WITH CHECK (operator_id = (SELECT public.current_operator_id()));

CREATE POLICY operator_preferences_delete_self
  ON public.operator_preferences
  FOR DELETE
  TO authenticated
  USING (operator_id = (SELECT public.current_operator_id()));

CREATE POLICY operator_preferences_insert_platform_admin
  ON public.operator_preferences
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.is_platform_super_admin()));

CREATE POLICY operator_preferences_update_platform_admin
  ON public.operator_preferences
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_platform_super_admin()))
  WITH CHECK ((SELECT public.is_platform_super_admin()));

CREATE POLICY operator_preferences_delete_platform_admin
  ON public.operator_preferences
  FOR DELETE
  TO authenticated
  USING ((SELECT public.is_platform_super_admin()));

CREATE POLICY operator_documents_select_self
  ON public.operator_documents
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY operator_documents_select_platform_admin
  ON public.operator_documents
  FOR SELECT
  TO authenticated
  USING ((SELECT public.is_platform_super_admin()));

CREATE POLICY operator_documents_insert_self
  ON public.operator_documents
  FOR INSERT
  TO authenticated
  WITH CHECK (
    operator_id = (SELECT public.current_operator_id())
    AND user_id = (SELECT auth.uid())
    AND uploaded_by = (SELECT auth.uid())
  );

CREATE POLICY operator_documents_update_self
  ON public.operator_documents
  FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND uploaded_by = (SELECT auth.uid())
  );

CREATE POLICY operator_documents_delete_self
  ON public.operator_documents
  FOR DELETE
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY operator_documents_insert_platform_admin
  ON public.operator_documents
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT public.is_platform_super_admin())
    AND uploaded_by = (SELECT auth.uid())
  );

CREATE POLICY operator_documents_update_platform_admin
  ON public.operator_documents
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_platform_super_admin()))
  WITH CHECK ((SELECT public.is_platform_super_admin()));

CREATE POLICY operator_documents_delete_platform_admin
  ON public.operator_documents
  FOR DELETE
  TO authenticated
  USING ((SELECT public.is_platform_super_admin()));

CREATE POLICY operator_fleet_history_select_self
  ON public.operator_fleet_history
  FOR SELECT
  TO authenticated
  USING (operator_id = (SELECT public.current_operator_id()));

CREATE POLICY operator_fleet_history_select_fleet
  ON public.operator_fleet_history
  FOR SELECT
  TO authenticated
  USING ((SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher'])));

CREATE POLICY operator_fleet_history_select_platform_admin
  ON public.operator_fleet_history
  FOR SELECT
  TO authenticated
  USING ((SELECT public.is_platform_super_admin()));

CREATE POLICY operator_fleet_history_insert_owner
  ON public.operator_fleet_history
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner']))
    AND (SELECT public.operator_has_membership(operator_id, tenant_id))
  );

CREATE POLICY operator_fleet_history_update_owner
  ON public.operator_fleet_history
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner'])))
  WITH CHECK (
    (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner']))
    AND (SELECT public.operator_has_membership(operator_id, tenant_id))
  );

CREATE POLICY operator_fleet_history_delete_owner
  ON public.operator_fleet_history
  FOR DELETE
  TO authenticated
  USING ((SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner'])));

CREATE POLICY operator_fleet_history_insert_platform_admin
  ON public.operator_fleet_history
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.is_platform_super_admin()));

CREATE POLICY operator_fleet_history_update_platform_admin
  ON public.operator_fleet_history
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_platform_super_admin()))
  WITH CHECK ((SELECT public.is_platform_super_admin()));

CREATE POLICY operator_fleet_history_delete_platform_admin
  ON public.operator_fleet_history
  FOR DELETE
  TO authenticated
  USING ((SELECT public.is_platform_super_admin()));

-- ---------------------------------------------------------------------------
-- Grants. Authenticated cannot insert or delete operator rows directly.
-- The drives trigger creates the row. Fleets are read-only on it.
-- ---------------------------------------------------------------------------

REVOKE ALL ON TABLE public.operators FROM PUBLIC;
REVOKE ALL ON TABLE public.operators FROM anon;
REVOKE ALL ON TABLE public.operators FROM authenticated;
GRANT SELECT, UPDATE ON TABLE public.operators TO authenticated;

REVOKE ALL ON TABLE public.operator_certifications FROM PUBLIC;
REVOKE ALL ON TABLE public.operator_certifications FROM anon;
REVOKE ALL ON TABLE public.operator_certifications FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.operator_certifications TO authenticated;

REVOKE ALL ON TABLE public.operator_preferences FROM PUBLIC;
REVOKE ALL ON TABLE public.operator_preferences FROM anon;
REVOKE ALL ON TABLE public.operator_preferences FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.operator_preferences TO authenticated;

REVOKE ALL ON TABLE public.operator_documents FROM PUBLIC;
REVOKE ALL ON TABLE public.operator_documents FROM anon;
REVOKE ALL ON TABLE public.operator_documents FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.operator_documents TO authenticated;

REVOKE ALL ON TABLE public.operator_fleet_history FROM PUBLIC;
REVOKE ALL ON TABLE public.operator_fleet_history FROM anon;
REVOKE ALL ON TABLE public.operator_fleet_history FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.operator_fleet_history TO authenticated;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.operators TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.operator_certifications TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.operator_preferences TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.operator_documents TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.operator_fleet_history TO service_role;
    GRANT EXECUTE ON FUNCTION public.current_operator_id() TO service_role;
    GRANT EXECUTE ON FUNCTION public.fleet_can_view_operator(uuid) TO service_role;
    GRANT EXECUTE ON FUNCTION public.operator_has_membership(uuid, uuid) TO service_role;
    GRANT EXECUTE ON FUNCTION public.ensure_operator_roster(uuid) TO service_role;
  END IF;
END
$grants$;

-- ---------------------------------------------------------------------------
-- Private storage. The first folder is the driver user id. A fleet member
-- whose login does not match that folder gets no rows. Platform super
-- admins can sign the object the same way they can read the document row.
-- Skipped when the storage schema is absent.
-- ---------------------------------------------------------------------------

DO $storage$
BEGIN
  IF to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL THEN
    RAISE NOTICE 'storage schema is not present; skipping operator-documents bucket policies';
    RETURN;
  END IF;

  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES (
    'operator-documents',
    'operator-documents',
    false,
    10485760,
    ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']::text[]
  )
  ON CONFLICT (id) DO UPDATE
    SET public = false,
        file_size_limit = EXCLUDED.file_size_limit,
        allowed_mime_types = EXCLUDED.allowed_mime_types;

  IF to_regproc('storage.allow_any_operation') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'operator_documents_storage_select'
    ) THEN
      EXECUTE $policy$
        CREATE POLICY operator_documents_storage_select
          ON storage.objects
          FOR SELECT
          TO authenticated
          USING (
            bucket_id = 'operator-documents'
            AND (
              public.is_platform_super_admin()
              OR (storage.foldername(name))[1] = (SELECT auth.uid()::text)
            )
            AND storage.allow_any_operation(ARRAY['storage.object.sign', 'storage.object.sign_many', 'storage.object.delete_many']::text[])
          )
      $policy$;
    END IF;
  ELSE
    RAISE NOTICE 'storage.allow_any_operation is missing; operator-documents SELECT is limited to the driver and platform admins';
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'operator_documents_storage_select'
    ) THEN
      EXECUTE $policy$
        CREATE POLICY operator_documents_storage_select
          ON storage.objects
          FOR SELECT
          TO authenticated
          USING (
            bucket_id = 'operator-documents'
            AND (
              public.is_platform_super_admin()
              OR (storage.foldername(name))[1] = (SELECT auth.uid()::text)
            )
          )
      $policy$;
    END IF;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'operator_documents_storage_insert'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY operator_documents_storage_insert
        ON storage.objects
        FOR INSERT
        TO authenticated
        WITH CHECK (
          bucket_id = 'operator-documents'
          AND storage.extension(name) IN ('pdf', 'jpg', 'jpeg', 'png', 'webp')
          AND (
            owner_id IS NULL
            OR owner_id = (SELECT auth.uid()::text)
          )
          AND (
            public.is_platform_super_admin()
            OR (storage.foldername(name))[1] = (SELECT auth.uid()::text)
          )
        )
    $policy$;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'operator_documents_storage_update'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY operator_documents_storage_update
        ON storage.objects
        FOR UPDATE
        TO authenticated
        USING (
          bucket_id = 'operator-documents'
          AND (
            public.is_platform_super_admin()
            OR (storage.foldername(name))[1] = (SELECT auth.uid()::text)
          )
        )
        WITH CHECK (
          bucket_id = 'operator-documents'
          AND storage.extension(name) IN ('pdf', 'jpg', 'jpeg', 'png', 'webp')
          AND (
            public.is_platform_super_admin()
            OR (storage.foldername(name))[1] = (SELECT auth.uid()::text)
          )
        )
    $policy$;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'operator_documents_storage_delete'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY operator_documents_storage_delete
        ON storage.objects
        FOR DELETE
        TO authenticated
        USING (
          bucket_id = 'operator-documents'
          AND (
            public.is_platform_super_admin()
            OR (storage.foldername(name))[1] = (SELECT auth.uid()::text)
          )
        )
    $policy$;
  END IF;
END
$storage$;
