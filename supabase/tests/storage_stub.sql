-- Minimal Storage stand-in for PGlite. Supabase already provides these objects.
-- Apply this file before 20261218060000_create_loads_and_documents.sql when the
-- test should exercise bucket policies. Tests that omit it must still apply.

CREATE SCHEMA IF NOT EXISTS storage;

CREATE TABLE IF NOT EXISTS storage.buckets (
  id text PRIMARY KEY,
  name text NOT NULL,
  public boolean NOT NULL DEFAULT false,
  file_size_limit bigint,
  allowed_mime_types text[]
);

CREATE TABLE IF NOT EXISTS storage.objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_id text REFERENCES storage.buckets (id),
  name text NOT NULL,
  owner_id text,
  UNIQUE (bucket_id, name)
);

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage.objects FORCE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION storage.foldername(object_name text)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN object_name IS NULL OR position('/' IN object_name) = 0 THEN ARRAY[]::text[]
    ELSE (string_to_array(object_name, '/'))[1:array_length(string_to_array(object_name, '/'), 1) - 1]
  END
$$;

CREATE OR REPLACE FUNCTION storage.extension(object_name text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN object_name IS NULL OR position('.' IN object_name) = 0 THEN ''
    ELSE lower(reverse(split_part(reverse(object_name), '.', 1)))
  END
$$;

CREATE OR REPLACE FUNCTION storage.allow_any_operation(operations text[])
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(current_setting('storage.operation', true), '') <> ''
    AND EXISTS (
      SELECT 1
      FROM unnest(operations) AS operation(value)
      WHERE regexp_replace(operation.value, '^storage\.', '')
        = regexp_replace(current_setting('storage.operation', true), '^storage\.', '')
    );
$$;

GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;
GRANT SELECT ON storage.buckets TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO authenticated;
GRANT EXECUTE ON FUNCTION storage.foldername(text) TO authenticated;
GRANT EXECUTE ON FUNCTION storage.extension(text) TO authenticated;
GRANT EXECUTE ON FUNCTION storage.allow_any_operation(text[]) TO authenticated;
