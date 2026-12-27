-- Drivers and dispatchers can read, mark, and dismiss system alerts.
-- Billing rows stay with the tenant owner and platform super admins.
--
-- Authenticated users may DELETE a row only when the same visibility
-- predicate allows them to see it. protect_notifications stays a
-- BEFORE INSERT OR UPDATE guard: it still rejects inserts and edits
-- outside read / read_at, and it does not run on DELETE.
--
-- Replica identity full lets the Realtime tenant_id filter match DELETE.

ALTER TABLE public.notifications REPLICA IDENTITY FULL;

COMMENT ON TABLE public.notifications IS
  'Top-bar alerts and private messages. Billing types are visible to the tenant owner and platform super admins. System alerts and messages are visible to owners, dispatchers, and drivers when addressed to that user or to the whole tenant.';

DROP POLICY IF EXISTS notifications_select_visible ON public.notifications;
DROP POLICY IF EXISTS notifications_update_visible ON public.notifications;
DROP POLICY IF EXISTS notifications_delete_visible ON public.notifications;

CREATE POLICY notifications_select_visible
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.is_platform_super_admin())
    OR (
      (user_id IS NULL OR user_id = (SELECT auth.uid()))
      AND (
        (
          type IN ('message', 'system')
          AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
        )
        OR (
          type IN ('trial_ending', 'plan_upgraded', 'plan_switched', 'trial_started')
          AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner']::text[]))
        )
      )
    )
  );

CREATE POLICY notifications_update_visible
  ON public.notifications
  FOR UPDATE
  TO authenticated
  USING (
    (SELECT public.is_platform_super_admin())
    OR (
      (user_id IS NULL OR user_id = (SELECT auth.uid()))
      AND (
        (
          type IN ('message', 'system')
          AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
        )
        OR (
          type IN ('trial_ending', 'plan_upgraded', 'plan_switched', 'trial_started')
          AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner']::text[]))
        )
      )
    )
  )
  WITH CHECK (
    (SELECT public.is_platform_super_admin())
    OR (
      (user_id IS NULL OR user_id = (SELECT auth.uid()))
      AND (
        (
          type IN ('message', 'system')
          AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
        )
        OR (
          type IN ('trial_ending', 'plan_upgraded', 'plan_switched', 'trial_started')
          AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner']::text[]))
        )
      )
    )
  );

CREATE POLICY notifications_delete_visible
  ON public.notifications
  FOR DELETE
  TO authenticated
  USING (
    (SELECT public.is_platform_super_admin())
    OR (
      (user_id IS NULL OR user_id = (SELECT auth.uid()))
      AND (
        (
          type IN ('message', 'system')
          AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
        )
        OR (
          type IN ('trial_ending', 'plan_upgraded', 'plan_switched', 'trial_started')
          AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner']::text[]))
        )
      )
    )
  );

GRANT DELETE ON TABLE public.notifications TO authenticated;
