-- Authenticated key creation inserts api_keys.id (SupabaseApiStore.insertKey).
-- The original INSERT grant listed every other column and omitted id, so
-- POST /api/settings/api-keys failed with a column privilege error.

GRANT INSERT (id) ON TABLE public.api_keys TO authenticated;
