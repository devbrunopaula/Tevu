-- Stripe billing columns on public.tenants.
--
-- Append-only. Earlier tenant policies stay as they are: members can still
-- read the non-billing columns of their own tenant, and platform admins can
-- still manage name, slug, plan, and status.
--
-- Billing columns are different. Authenticated sessions, including tenant
-- owners and platform admins, cannot read or write them on public.tenants.
-- Owners and platform admins read them through public.tenant_billing.
-- Drivers and dispatchers get no rows from that view. Only a BYPASSRLS role
-- (the Supabase service role used by the webhook) can change Stripe state.
-- The trigger enforces that even if a later grant widens column privileges.

ALTER TABLE public.tenants
  ADD COLUMN stripe_customer_id text UNIQUE,
  ADD COLUMN stripe_subscription_id text UNIQUE,
  ADD COLUMN stripe_price_id text,
  ADD COLUMN subscription_status text,
  ADD COLUMN trial_ends_at timestamptz,
  ADD COLUMN current_period_end timestamptz,
  ADD COLUMN cancel_at_period_end boolean NOT NULL DEFAULT false;

ALTER TABLE public.tenants
  ADD CONSTRAINT tenants_subscription_status_check
  CHECK (
    subscription_status IS NULL
    OR subscription_status IN (
      'trialing',
      'active',
      'past_due',
      'canceled',
      'unpaid',
      'incomplete',
      'incomplete_expired',
      'paused'
    )
  );

COMMENT ON COLUMN public.tenants.stripe_customer_id IS
  'Stripe Customer id for this tenant. Null until the first Checkout. Unique. Written only by the service role.';

COMMENT ON COLUMN public.tenants.stripe_subscription_id IS
  'Stripe Subscription id. Null until Checkout completes. Unique. Written only by the service role.';

COMMENT ON COLUMN public.tenants.stripe_price_id IS
  'Stripe Price id on the current subscription item. Written only by the service role.';

COMMENT ON COLUMN public.tenants.subscription_status IS
  'Stripe subscription status: trialing, active, past_due, canceled, unpaid, incomplete, incomplete_expired, or paused. Distinct from tenants.status.';

COMMENT ON COLUMN public.tenants.trial_ends_at IS
  'When the Stripe trial ends. Null when the subscription has no trial.';

COMMENT ON COLUMN public.tenants.current_period_end IS
  'Latest subscription-item current_period_end. Stripe no longer sends this on the Subscription itself.';

COMMENT ON COLUMN public.tenants.cancel_at_period_end IS
  'True when Stripe will cancel the subscription at the end of the current period.';

-- ---------------------------------------------------------------------------
-- Column privileges
--
-- Table-level SELECT/INSERT/UPDATE would expose every new column. Replace
-- those grants with the columns client sessions already use. Billing columns
-- stay off the authenticated grant list.
-- ---------------------------------------------------------------------------

REVOKE ALL ON TABLE public.tenants FROM PUBLIC;
REVOKE ALL ON TABLE public.tenants FROM anon;
REVOKE ALL ON TABLE public.tenants FROM authenticated;

GRANT SELECT (
  id,
  name,
  slug,
  plan_tier,
  status,
  created_at,
  updated_at
) ON TABLE public.tenants TO authenticated;

GRANT INSERT (
  id,
  name,
  slug,
  plan_tier,
  status
) ON TABLE public.tenants TO authenticated;

GRANT UPDATE (
  name,
  slug,
  plan_tier,
  status
) ON TABLE public.tenants TO authenticated;

-- ---------------------------------------------------------------------------
-- Owner / platform-admin read model
--
-- security_invoker stays false on purpose. Authenticated has no SELECT on
-- the billing columns, so an invoker view could not read them. The view owner
-- reads the table, and the WHERE clause is the authorization check.
-- security_barrier stops a caller from pushing a leaky predicate in front of it.
-- ---------------------------------------------------------------------------

CREATE VIEW public.tenant_billing
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  tenants.id,
  tenants.stripe_customer_id,
  tenants.stripe_subscription_id,
  tenants.stripe_price_id,
  tenants.subscription_status,
  tenants.trial_ends_at,
  tenants.current_period_end,
  tenants.cancel_at_period_end
FROM public.tenants AS tenants
WHERE public.has_tenant_role(tenants.id, ARRAY['tenant_owner']::text[])
   OR COALESCE(public.is_platform_super_admin(), false);

COMMENT ON VIEW public.tenant_billing IS
  'Billing columns for tenant owners and platform super admins. Drivers, dispatchers, and other tenants see no rows. Stripe writes still go through the service role, not this view.';

REVOKE ALL ON TABLE public.tenant_billing FROM PUBLIC;
REVOKE ALL ON TABLE public.tenant_billing FROM anon;
GRANT SELECT ON TABLE public.tenant_billing TO authenticated;

-- ---------------------------------------------------------------------------
-- Service-role write guard
--
-- current_user must be a superuser or BYPASSRLS (service_role). A platform
-- admin JWT is not enough, and a spoofed role claim is ignored.
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.protect_tenant_stripe_billing()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  privileged boolean;
  billing_changed boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    billing_changed :=
      NEW.stripe_customer_id IS NOT NULL
      OR NEW.stripe_subscription_id IS NOT NULL
      OR NEW.stripe_price_id IS NOT NULL
      OR NEW.subscription_status IS NOT NULL
      OR NEW.trial_ends_at IS NOT NULL
      OR NEW.current_period_end IS NOT NULL
      OR NEW.cancel_at_period_end IS DISTINCT FROM false;
  ELSE
    billing_changed :=
      NEW.stripe_customer_id IS DISTINCT FROM OLD.stripe_customer_id
      OR NEW.stripe_subscription_id IS DISTINCT FROM OLD.stripe_subscription_id
      OR NEW.stripe_price_id IS DISTINCT FROM OLD.stripe_price_id
      OR NEW.subscription_status IS DISTINCT FROM OLD.subscription_status
      OR NEW.trial_ends_at IS DISTINCT FROM OLD.trial_ends_at
      OR NEW.current_period_end IS DISTINCT FROM OLD.current_period_end
      OR NEW.cancel_at_period_end IS DISTINCT FROM OLD.cancel_at_period_end;
  END IF;

  IF NOT billing_changed THEN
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

  RAISE EXCEPTION 'only the service role can update Stripe billing state'
    USING ERRCODE = '42501';
END;
$$;

COMMENT ON FUNCTION public.protect_tenant_stripe_billing() IS
  'Rejects Stripe billing column changes unless the invoker bypasses RLS. Platform admins and tenant owners cannot write these columns.';

CREATE TRIGGER trg_tenants_protect_stripe_billing
  BEFORE INSERT OR UPDATE ON public.tenants
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_tenant_stripe_billing();

REVOKE ALL ON FUNCTION public.protect_tenant_stripe_billing() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.protect_tenant_stripe_billing() FROM anon;
REVOKE ALL ON FUNCTION public.protect_tenant_stripe_billing() FROM authenticated;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE public.tenants TO service_role;
    GRANT SELECT ON TABLE public.tenant_billing TO service_role;
  END IF;
END
$grants$;
