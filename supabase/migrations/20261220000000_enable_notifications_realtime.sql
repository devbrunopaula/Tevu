-- Stream top-bar alerts and private messages through Supabase Realtime.
--
-- Both kinds of row already live in public.notifications. This migration
-- only publishes that table and grants table-level SELECT to authenticated
-- so Postgres Changes authorization does not fail with 401 Unauthorized.
-- Existing row level security, column update grants, and the write guard
-- stay as they are.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_publication
    WHERE pubname = 'supabase_realtime'
  ) THEN
    RAISE EXCEPTION 'publication supabase_realtime does not exist';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END
$$;

GRANT SELECT ON public.notifications TO authenticated;
