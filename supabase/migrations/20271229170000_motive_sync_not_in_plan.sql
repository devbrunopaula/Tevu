-- Allow not_in_plan on integration sync logs when Motive grants a scope but the fleet plan blocks the API.
ALTER TABLE public.integration_sync_logs
  DROP CONSTRAINT IF EXISTS integration_sync_logs_status_check;

ALTER TABLE public.integration_sync_logs
  ADD CONSTRAINT integration_sync_logs_status_check
  CHECK (status IN ('running', 'success', 'error', 'unauthorized', 'not_in_plan'));