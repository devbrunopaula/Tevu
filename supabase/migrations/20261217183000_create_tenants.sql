-- Migration: public.tenants and the multi-tenant RLS foundation.
--
-- Dashve isolates tenant data by the tenant id carried in the caller's JWT.
-- This migration creates the tenant registry and two helpers that later
-- tables reuse:
--
--   public.current_tenant_id()  -> app_metadata.tenant_id
--   public.is_super_admin()     -> app_metadata.role = 'super_admin'
--
-- Both helpers read server-controlled app_metadata only. End users can edit
-- user_metadata, so it is never consulted for authorization. The top-level
-- JWT "role" claim is the PostgREST database role (anon / authenticated /
-- service_role) and is also not an application role.
--
-- Authenticated sessions may SELECT their own tenant row. A super admin may
-- SELECT, INSERT, and UPDATE any tenant. There is no DELETE policy and no
-- DELETE grant for authenticated: tenants are suspended or canceled, not
-- hard-deleted from a client session.
--
-- Requires a Supabase (or Supabase-compatible) database: extension creation,
-- schema auth with auth.jwt(), and roles anon and authenticated.

-- gen_random_uuid() is in pgcrypto before PostgreSQL 13 and still provided
-- by that extension afterward. Supabase usually has it installed already.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- Tenant registry
-- ---------------------------------------------------------------------------

CREATE TABLE public.tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Reject blank and whitespace-only names. Surrounding spaces are allowed
  -- when the trimmed value is non-empty; callers should trim before insert.
  name text NOT NULL CHECK (char_length(trim(name)) > 0),
  -- Lowercase slug: one or more alphanumeric segments joined by single hyphens.
  -- Examples that pass: "acme", "acme-freight", "bco-12".
  -- Examples that fail: "Acme", "-acme", "acme-", "acme--freight", "acme_freight".
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  plan_tier text NOT NULL DEFAULT 'solo' CHECK (plan_tier IN ('solo', 'fleet', 'enterprise')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'trialing', 'past_due', 'suspended', 'canceled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.tenants IS
  'One row per Dashve customer (owner-operator or BCO). Client sessions cannot hard-delete a tenant; suspend or cancel it instead.';

COMMENT ON COLUMN public.tenants.slug IS
  'Stable URL identifier. Lowercase letters, digits, and single interior hyphens. Unique across the platform.';

COMMENT ON COLUMN public.tenants.plan_tier IS
  'Commercial plan: solo, fleet, or enterprise. Defaults to solo.';

COMMENT ON COLUMN public.tenants.status IS
  'Lifecycle: active, trialing, past_due, suspended, or canceled. Defaults to active.';

-- ---------------------------------------------------------------------------
-- updated_at
--
-- search_path is pinned empty so a caller cannot shadow now() with an
-- object in another schema. pg_catalog is still on the implicit search path;
-- the call is schema-qualified anyway. The function is SECURITY INVOKER
-- (the default): it only stamps the row already being updated.
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.set_updated_at() IS
  'BEFORE UPDATE helper. Sets NEW.updated_at to the transaction timestamp.';

CREATE TRIGGER trg_tenants_set_updated_at
  BEFORE UPDATE ON public.tenants
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- JWT helpers
--
-- SECURITY DEFINER so policies can call them without granting the invoker
-- anything beyond EXECUTE. The bodies touch no tables, so they cannot bypass
-- RLS. A blank tenant_id becomes NULL. A non-uuid tenant_id raises
-- invalid_text_representation and fails the statement closed instead of
-- matching every row.
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.current_tenant_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT NULLIF(auth.jwt() -> 'app_metadata' ->> 'tenant_id', '')::uuid;
$$;

COMMENT ON FUNCTION public.current_tenant_id() IS
  'Tenant id from JWT app_metadata.tenant_id. Does not read user_metadata. NULL when the claim is missing or blank.';

CREATE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE((auth.jwt() -> 'app_metadata' ->> 'role') = 'super_admin', false);
$$;

COMMENT ON FUNCTION public.is_super_admin() IS
  'True only when JWT app_metadata.role equals super_admin. Does not read user_metadata or the top-level database role claim.';

-- PostgreSQL grants EXECUTE to PUBLIC by default. Supabase also grants new
-- functions in public to anon through default privileges. Drop both, then
-- allow signed-in users only. service_role is intentionally not revoked: it
-- keeps whatever Supabase default privileges already granted it.
REVOKE ALL ON FUNCTION public.current_tenant_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.current_tenant_id() FROM anon;
GRANT EXECUTE ON FUNCTION public.current_tenant_id() TO authenticated;

REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_super_admin() FROM anon;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
--
-- ENABLE applies RLS to ordinary roles. FORCE also applies it to the table
-- owner. Superusers still bypass RLS. On Supabase, service_role bypasses
-- RLS through BYPASSRLS.
--
-- The two SELECT policies are permissive, so they combine with OR: a member
-- sees their own row, and a super admin sees every row. INSERT requires
-- super admin for the new row. UPDATE requires super admin for both the
-- existing row and the new row. No DELETE policy is created for authenticated.
-- ---------------------------------------------------------------------------

ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants FORCE ROW LEVEL SECURITY;

CREATE POLICY tenants_select_own
  ON public.tenants
  FOR SELECT
  TO authenticated
  USING (id = public.current_tenant_id());

CREATE POLICY tenants_super_admin_select
  ON public.tenants
  FOR SELECT
  TO authenticated
  USING (public.is_super_admin());

CREATE POLICY tenants_super_admin_insert
  ON public.tenants
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_super_admin());

CREATE POLICY tenants_super_admin_update
  ON public.tenants
  FOR UPDATE
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- Privileges are checked before RLS policies. Supabase default privileges
-- may already have granted ALL (including DELETE) to anon and authenticated.
-- End state for client roles:
--   anon, PUBLIC     -> no table privileges
--   authenticated    -> SELECT, INSERT, UPDATE (policies still filter rows)
--   DELETE           -> not granted to authenticated
REVOKE ALL ON TABLE public.tenants FROM PUBLIC;
REVOKE ALL ON TABLE public.tenants FROM anon;
REVOKE ALL ON TABLE public.tenants FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.tenants TO authenticated;
