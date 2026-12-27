-- Stream dispatch board load rows through Supabase Realtime.
--
-- public.loads is already protected by row level security. This migration
-- only publishes that table so Postgres Changes can broadcast inserts,
-- updates, and deletes to signed-in clients filtered by tenant_id.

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
      AND tablename = 'loads'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.loads;
  END IF;
END
$$;