-- Rate confirmation deduplication: PDF content hash and revision audit statuses.

ALTER TABLE public.inbound_email_events
  ADD COLUMN pdf_sha256 text;

COMMENT ON COLUMN public.inbound_email_events.pdf_sha256 IS
  'SHA-256 hex digest of the inbound PDF attachment; scoped per tenant for deduplication.';

CREATE INDEX inbound_email_events_tenant_pdf_sha256_idx
  ON public.inbound_email_events (tenant_id, pdf_sha256)
  WHERE pdf_sha256 IS NOT NULL;

ALTER TABLE public.inbound_email_events
  DROP CONSTRAINT inbound_email_events_status_check;

ALTER TABLE public.inbound_email_events
  ADD CONSTRAINT inbound_email_events_status_check
  CHECK (
    status IN (
      'processed',
      'ignored_unknown_recipient',
      'ignored_no_pdf',
      'failed',
      'ignored_duplicate',
      'updated_revision'
    )
  );