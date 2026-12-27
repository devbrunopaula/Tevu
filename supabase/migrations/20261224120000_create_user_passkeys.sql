-- WebAuthn passkeys for Face ID, Touch ID, and other platform authenticators.
--
-- user_passkeys holds the public key for one credential. A signed-in user may
-- select and delete only rows whose user_id is auth.uid() and whose tenant_id
-- is an active membership of theirs. There is no insert or update policy:
-- registration and the signature counter are written with the service role,
-- which bypasses RLS. A user cannot plant a credential on another account or
-- rewind a counter.
--
-- webauthn_challenges is a short-lived server secret. RLS is enabled and
-- forced, and there are no policies for anon or authenticated, so only a
-- bypass role (the service role) can read or write a challenge.

CREATE TABLE public.user_passkeys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  credential_id text NOT NULL UNIQUE,
  public_key text NOT NULL,
  counter bigint NOT NULL DEFAULT 0,
  transports text[],
  device_type text,
  backed_up boolean NOT NULL DEFAULT false,
  friendly_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  CONSTRAINT user_passkeys_credential_id_check CHECK (
    char_length(btrim(credential_id)) > 0 AND char_length(credential_id) <= 1024
  ),
  CONSTRAINT user_passkeys_public_key_check CHECK (
    char_length(btrim(public_key)) > 0 AND char_length(public_key) <= 8192
  ),
  CONSTRAINT user_passkeys_counter_check CHECK (counter >= 0),
  CONSTRAINT user_passkeys_transports_check CHECK (
    transports IS NULL OR cardinality(transports) <= 8
  ),
  CONSTRAINT user_passkeys_device_type_check CHECK (
    device_type IS NULL OR device_type IN ('singleDevice', 'multiDevice')
  ),
  CONSTRAINT user_passkeys_friendly_name_check CHECK (
    char_length(btrim(friendly_name)) > 0 AND char_length(friendly_name) <= 80
  )
);

COMMENT ON TABLE public.user_passkeys IS
  'WebAuthn public keys for the signed-in user. Visible only to that user inside a tenant they belong to.';

COMMENT ON COLUMN public.user_passkeys.credential_id IS
  'Base64url credential id. Globally unique.';

COMMENT ON COLUMN public.user_passkeys.public_key IS
  'COSE public key, base64url. Not a secret, but only the owner may read it.';

COMMENT ON COLUMN public.user_passkeys.counter IS
  'Authenticator signature counter. Updated by the service role after a verified assertion.';

CREATE INDEX user_passkeys_user_id_idx
  ON public.user_passkeys (user_id);

CREATE INDEX user_passkeys_tenant_id_idx
  ON public.user_passkeys (tenant_id);

-- ---------------------------------------------------------------------------
-- Identity guard
--
-- SECURITY INVOKER so current_user is the invoker. Service role and superusers
-- may register a credential and advance its counter. A signed-in user cannot
-- point a row at another auth user or another tenant.
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.protect_user_passkey_identity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  privileged boolean;
BEGIN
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

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id
      OR NEW.user_id IS DISTINCT FROM OLD.user_id
      OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
      OR NEW.credential_id IS DISTINCT FROM OLD.credential_id
      OR NEW.public_key IS DISTINCT FROM OLD.public_key
      OR NEW.created_at IS DISTINCT FROM OLD.created_at
    THEN
      RAISE EXCEPTION 'passkey identity cannot change'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.user_id IS DISTINCT FROM (SELECT auth.uid()) THEN
    RAISE EXCEPTION 'passkeys belong to the signed-in user'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.protect_user_passkey_identity() IS
  'Keeps a passkey on auth.uid() unless the invoker bypasses RLS.';

CREATE TRIGGER trg_user_passkeys_protect_identity
  BEFORE INSERT OR UPDATE ON public.user_passkeys
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_user_passkey_identity();

REVOKE ALL ON FUNCTION public.protect_user_passkey_identity() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.protect_user_passkey_identity() FROM anon;
REVOKE ALL ON FUNCTION public.protect_user_passkey_identity() FROM authenticated;

ALTER TABLE public.user_passkeys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_passkeys FORCE ROW LEVEL SECURITY;

CREATE POLICY user_passkeys_select_own
  ON public.user_passkeys
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
  );

CREATE POLICY user_passkeys_delete_own
  ON public.user_passkeys
  FOR DELETE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND (SELECT public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver']::text[]))
  );

REVOKE ALL ON TABLE public.user_passkeys FROM PUBLIC;
REVOKE ALL ON TABLE public.user_passkeys FROM anon;
REVOKE ALL ON TABLE public.user_passkeys FROM authenticated;

GRANT SELECT, DELETE ON TABLE public.user_passkeys TO authenticated;

-- ---------------------------------------------------------------------------
-- Challenges
--
-- Five-minute registration and authentication challenges. No anon or
-- authenticated policy: the table is service-role only.
-- ---------------------------------------------------------------------------

CREATE TABLE public.webauthn_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge text NOT NULL UNIQUE,
  user_id uuid REFERENCES auth.users (id) ON DELETE CASCADE,
  flow text NOT NULL CHECK (flow IN ('register', 'authenticate')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT webauthn_challenges_challenge_check CHECK (
    char_length(btrim(challenge)) > 0 AND char_length(challenge) <= 512
  )
);

COMMENT ON TABLE public.webauthn_challenges IS
  'Short-lived WebAuthn challenges. Service role only; no anon or authenticated policy.';

COMMENT ON COLUMN public.webauthn_challenges.user_id IS
  'Set for registration and email-hinted sign-in. Null for discoverable sign-in.';

CREATE INDEX webauthn_challenges_expires_at_idx
  ON public.webauthn_challenges (expires_at);

ALTER TABLE public.webauthn_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webauthn_challenges FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.webauthn_challenges FROM PUBLIC;
REVOKE ALL ON TABLE public.webauthn_challenges FROM anon;
REVOKE ALL ON TABLE public.webauthn_challenges FROM authenticated;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_passkeys TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.webauthn_challenges TO service_role;
  END IF;
END
$grants$;
