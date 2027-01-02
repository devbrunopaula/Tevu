-- Daily platform metrics snapshots for the Admin Dashboard charts.
-- Platform staff can read. Only the service role writes.
-- Apply on Tevu Dev only. Never apply to production from this change.

CREATE TABLE IF NOT EXISTS public.platform_metrics_daily (
  snapshot_date date PRIMARY KEY,
  mrr_cents integer NOT NULL DEFAULT 0 CHECK (mrr_cents >= 0),
  arr_cents integer NOT NULL DEFAULT 0 CHECK (arr_cents >= 0),
  active_count integer NOT NULL DEFAULT 0 CHECK (active_count >= 0),
  trialing_count integer NOT NULL DEFAULT 0 CHECK (trialing_count >= 0),
  past_due_count integer NOT NULL DEFAULT 0 CHECK (past_due_count >= 0),
  canceled_count integer NOT NULL DEFAULT 0 CHECK (canceled_count >= 0),
  deactivated_count integer NOT NULL DEFAULT 0 CHECK (deactivated_count >= 0),
  new_signups integer NOT NULL DEFAULT 0 CHECK (new_signups >= 0),
  churned_30d integer NOT NULL DEFAULT 0 CHECK (churned_30d >= 0),
  churn_30d_pct numeric(8, 2) NOT NULL DEFAULT 0,
  paid_count integer NOT NULL DEFAULT 0 CHECK (paid_count >= 0),
  plan_mix jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.platform_metrics_daily IS
  'One reconstructed or live platform snapshot per UTC day. Used by Admin Dashboard history charts.';

ALTER TABLE public.platform_metrics_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_metrics_daily FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS platform_metrics_daily_staff_select ON public.platform_metrics_daily;
CREATE POLICY platform_metrics_daily_staff_select
  ON public.platform_metrics_daily
  FOR SELECT
  TO authenticated
  USING (public.is_platform_staff());

REVOKE ALL ON TABLE public.platform_metrics_daily FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.platform_metrics_daily TO authenticated;
GRANT ALL ON TABLE public.platform_metrics_daily TO service_role;

CREATE OR REPLACE FUNCTION public.admin_dashboard_source()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
BEGIN
  PERFORM public.admin_require('accounts.view');

  RETURN jsonb_build_object(
    'tenants', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', tenant.id,
        'status', tenant.status,
        'plan_tier', tenant.plan_tier,
        'created_at', tenant.created_at,
        'trial_ends_at', tenant.trial_ends_at,
        'deactivated_at', tenant.deactivated_at,
        'updated_at', tenant.updated_at
      ) ORDER BY tenant.created_at)
      FROM public.tenants AS tenant
    ), '[]'::jsonb),
    'billing', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'tenant_id', billing.tenant_id,
        'plan', billing.plan,
        'status', billing.status,
        'trial_end', billing.trial_end,
        'current_period_end', billing.current_period_end,
        'updated_at', billing.updated_at
      ))
      FROM public.tenant_billing AS billing
    ), '[]'::jsonb),
    'drafts', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'user_id', draft.user_id,
        'created_at', draft.created_at
      ))
      FROM public.onboarding_drafts AS draft
    ), '[]'::jsonb),
    'checklist', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'tenant_id', item.tenant_id,
        'item', item.item,
        'status', item.status
      ))
      FROM public.setup_checklist AS item
    ), '[]'::jsonb),
    'plans', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'plan', plan.plan,
        'monthly_cents', plan.monthly_cents
      ))
      FROM public.platform_plans AS plan
    ), '[]'::jsonb),
    'snapshots', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'snapshot_date', snap.snapshot_date,
        'mrr_cents', snap.mrr_cents,
        'past_due_count', snap.past_due_count,
        'churned_30d', snap.churned_30d,
        'churn_30d_pct', snap.churn_30d_pct,
        'active_count', snap.active_count,
        'trialing_count', snap.trialing_count,
        'canceled_count', snap.canceled_count,
        'deactivated_count', snap.deactivated_count
      ) ORDER BY snap.snapshot_date)
      FROM public.platform_metrics_daily AS snap
    ), '[]'::jsonb)
  );
END;
$$;

COMMENT ON FUNCTION public.admin_dashboard_source() IS
  'Staff-only source rows for Admin Dashboard charts. Readonly staff can view.';

REVOKE ALL ON FUNCTION public.admin_dashboard_source() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_dashboard_source() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_dashboard_source() TO service_role;
