-- Add metrics:read through public.api_scopes.
-- Inserts are additive. Never recreate api_keys_scopes_check.
-- Apply on Tevu Dev only.

INSERT INTO public.api_scopes (scope, description)
VALUES ('metrics:read', 'Read platform Admin Dashboard metrics')
ON CONFLICT (scope) DO NOTHING;
