-- Inbound email addresses per tenant (@in.tevu.app) and Mailgun webhook audit rows.
--
-- Authenticated members read their tenant's rows through RLS. Webhook handling
-- uses the service role to bypass RLS for inserts.

-- ---------------------------------------------------------------------------
-- tenant_inbound_addresses
-- ---------------------------------------------------------------------------

CREATE TABLE public.tenant_inbound_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  token text NOT NULL DEFAULT encode(gen_random_bytes(12), 'hex'),
  purpose text NOT NULL DEFAULT 'rate_confirmations',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tenant_inbound_addresses_token_check CHECK (token ~ '^[0-9a-f]{24}$'),
  CONSTRAINT tenant_inbound_addresses_purpose_check CHECK (char_length(trim(purpose)) > 0)
);

COMMENT ON TABLE public.tenant_inbound_addresses IS
  'Unguessable inbound email tokens per tenant. Mailgun routes loads-<token>@in.tevu.app to the webhook.';

COMMENT ON COLUMN public.tenant_inbound_addresses.token IS
  'Lowercase hex token embedded in the inbound recipient address.';

CREATE UNIQUE INDEX tenant_inbound_addresses_token_key
  ON public.tenant_inbound_addresses (token);

CREATE UNIQUE INDEX tenant_inbound_addresses_active_purpose_key
  ON public.tenant_inbound_addresses (tenant_id, purpose)
  WHERE active = true;

CREATE INDEX tenant_inbound_addresses_tenant_id_idx
  ON public.tenant_inbound_addresses (tenant_id);

CREATE FUNCTION public.provision_tenant_inbound_address()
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
    INSERT INTO public.tenant_inbound_addresses (tenant_id, purpose, active)
    VALUES (NEW.id, 'rate_confirmations', true);
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.provision_tenant_inbound_address() IS
  'Creates an active rate_confirmations inbound address when a tenant is inserted.';

CREATE TRIGGER trg_tenants_provision_inbound_address
  AFTER INSERT ON public.tenants
  FOR EACH ROW
  EXECUTE FUNCTION public.provision_tenant_inbound_address();

INSERT INTO public.tenant_inbound_addresses (tenant_id, purpose, active)
SELECT tenant.id, 'rate_confirmations', true
FROM public.tenants AS tenant
WHERE NOT EXISTS (
  SELECT 1
  FROM public.tenant_inbound_addresses AS address
  WHERE address.tenant_id = tenant.id
    AND address.purpose = 'rate_confirmations'
    AND address.active = true
);

ALTER TABLE public.tenant_inbound_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_inbound_addresses FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_inbound_addresses_select_member
  ON public.tenant_inbound_addresses
  FOR SELECT
  TO authenticated
  USING (public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher']));

CREATE POLICY tenant_inbound_addresses_select_platform_admin
  ON public.tenant_inbound_addresses
  FOR SELECT
  TO authenticated
  USING (public.is_platform_super_admin());

REVOKE ALL ON TABLE public.tenant_inbound_addresses FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.tenant_inbound_addresses TO authenticated;

REVOKE ALL ON FUNCTION public.provision_tenant_inbound_address() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- inbound_email_events
-- ---------------------------------------------------------------------------

CREATE TABLE public.inbound_email_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES public.tenants (id) ON DELETE CASCADE,
  mailgun_signature_token text NOT NULL,
  message_id text,
  recipient text NOT NULL,
  sender text,
  subject text,
  attachment_count integer NOT NULL DEFAULT 0,
  status text NOT NULL CHECK (status IN ('processed', 'ignored_unknown_recipient', 'ignored_no_pdf', 'failed')),
  load_id uuid REFERENCES public.loads (id) ON DELETE SET NULL,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT inbound_email_events_recipient_check CHECK (char_length(trim(recipient)) > 0),
  CONSTRAINT inbound_email_events_attachment_count_check CHECK (attachment_count >= 0)
);

COMMENT ON TABLE public.inbound_email_events IS
  'Mailgun inbound webhook audit and replay protection keyed by Mailgun signature token.';

CREATE UNIQUE INDEX inbound_email_events_mailgun_token_key
  ON public.inbound_email_events (mailgun_signature_token);

CREATE INDEX inbound_email_events_tenant_created_idx
  ON public.inbound_email_events (tenant_id, created_at DESC);

ALTER TABLE public.inbound_email_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inbound_email_events FORCE ROW LEVEL SECURITY;

CREATE POLICY inbound_email_events_select_member
  ON public.inbound_email_events
  FOR SELECT
  TO authenticated
  USING (
    tenant_id IS NOT NULL
    AND public.has_tenant_role(tenant_id, ARRAY['tenant_owner', 'dispatcher', 'driver'])
  );

CREATE POLICY inbound_email_events_select_platform_admin
  ON public.inbound_email_events
  FOR SELECT
  TO authenticated
  USING (public.is_platform_super_admin());

REVOKE ALL ON TABLE public.inbound_email_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.inbound_email_events TO authenticated;