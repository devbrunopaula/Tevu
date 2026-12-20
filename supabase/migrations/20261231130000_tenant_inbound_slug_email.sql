-- Shorter inbound addresses: <company-slug>-<4-char-code>@in.tevu.app

-- ---------------------------------------------------------------------------
-- Token format + generator
-- ---------------------------------------------------------------------------

ALTER TABLE public.tenant_inbound_addresses
  DROP CONSTRAINT tenant_inbound_addresses_token_check;

ALTER TABLE public.tenant_inbound_addresses
  ALTER COLUMN token DROP DEFAULT;

COMMENT ON TABLE public.tenant_inbound_addresses IS
  'Inbound email tokens per tenant. Mailgun routes <token>@in.tevu.app to the webhook (e.g. varius-7k3m@in.tevu.app).';

COMMENT ON COLUMN public.tenant_inbound_addresses.token IS
  'Local-part before @in.tevu.app: sanitized company slug plus a 4-character unambiguous suffix.';

CREATE OR REPLACE FUNCTION public.generate_tenant_inbound_token(p_slug text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
SET row_security = off
AS $$
DECLARE
  sanitized text;
  alphabet text := 'abcdefghjkmnpqrstuvwxyz23456789';
  suffix text;
  candidate text;
  random_bytes bytea;
  byte_index integer;
  alphabet_index integer;
BEGIN
  sanitized := lower(coalesce(p_slug, ''));
  sanitized := regexp_replace(sanitized, '[^a-z0-9-]+', '-', 'g');
  sanitized := regexp_replace(sanitized, '-{2,}', '-', 'g');
  sanitized := trim(both '-' from sanitized);
  sanitized := left(sanitized, 24);

  IF sanitized = '' THEN
    sanitized := 'company';
  END IF;

  LOOP
    suffix := '';
    random_bytes := gen_random_bytes(4);

    FOR byte_index IN 0..3 LOOP
      alphabet_index := (get_byte(random_bytes, byte_index) % length(alphabet)) + 1;
      suffix := suffix || substr(alphabet, alphabet_index, 1);
    END LOOP;

    candidate := sanitized || '-' || suffix;

    IF NOT EXISTS (
      SELECT 1
      FROM public.tenant_inbound_addresses AS address
      WHERE address.token = candidate
    ) THEN
      RETURN candidate;
    END IF;
  END LOOP;
END;
$$;

COMMENT ON FUNCTION public.generate_tenant_inbound_token(text) IS
  'Builds a unique inbound local-part from a tenant slug (sanitized slug + 4 unambiguous alphanumeric chars).';

REVOKE ALL ON FUNCTION public.generate_tenant_inbound_token(text) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Provision trigger
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.provision_tenant_inbound_address()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.tenant_inbound_addresses AS address
    WHERE address.tenant_id = NEW.id
      AND address.purpose = 'rate_confirmations'
      AND address.active = true
  ) THEN
    INSERT INTO public.tenant_inbound_addresses (tenant_id, purpose, active, token)
    VALUES (
      NEW.id,
      'rate_confirmations',
      true,
      public.generate_tenant_inbound_token(NEW.slug)
    );
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.provision_tenant_inbound_address() IS
  'Creates an active rate_confirmations inbound address when a tenant is inserted.';

-- ---------------------------------------------------------------------------
-- Backfill legacy 24-hex tokens
-- ---------------------------------------------------------------------------

UPDATE public.tenant_inbound_addresses AS address
SET token = public.generate_tenant_inbound_token(tenant.slug)
FROM public.tenants AS tenant
WHERE tenant.id = address.tenant_id
  AND address.token ~ '^[0-9a-f]{24}$';

ALTER TABLE public.tenant_inbound_addresses
  ADD CONSTRAINT tenant_inbound_addresses_token_check CHECK (
    token ~ '^[a-z0-9](?:[a-z0-9-]{0,23})-[a-z0-9]{4}$'
  );