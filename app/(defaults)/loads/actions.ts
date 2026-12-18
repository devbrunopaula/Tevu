'use server';

import { canAccessPath } from '@/lib/auth/access';
import { getAccessContext } from '@/lib/auth/session';
import { LOAD_DOCUMENTS_BUCKET, SIGNED_URL_TTL_SECONDS, buildRateConfirmationPath, isTenantStoragePath, isUuid, validatePdfUpload } from '@/lib/loads/files';
import { parserPayload, parseReviewedFields } from '@/lib/loads/fields';
import { parseRateConfirmation, type ParsedRateConfirmation } from '@/lib/ratecon-parser';
import { extractPdfText } from '@/lib/ratecon-pdf';
import { SAMPLE_RATE_CONFIRMATION_TEXT } from '@/lib/ratecon-sample';
import { createClient } from '@/lib/supabase/server';

export type ParsePdfResult = { ok: true; parsed: ParsedRateConfirmation; fileName: string } | { ok: false; error: string };

export type SaveLoadResult = { ok: true; loadId: string } | { ok: false; error: string };

export type SignedUrlResult = { ok: true; url: string; expiresIn: number } | { ok: false; error: string };

const RAW_TEXT_LIMIT = 200_000;

export async function parseRateConfirmationPdf(formData: FormData): Promise<ParsePdfResult> {
    const access = await requireImporter();
    if (!access.ok) {
        return access;
    }

    const upload = await readPdf(formData);
    if (!upload.ok) {
        return upload;
    }

    try {
        const text = await extractPdfText(upload.bytes);
        return { ok: true, parsed: parseRateConfirmation(text), fileName: upload.fileName };
    } catch {
        return { ok: false, error: 'Could not read that PDF. Export it as a text-based PDF and try again.' };
    }
}

export async function saveImportedLoad(formData: FormData): Promise<SaveLoadResult> {
    const access = await requireImporter();
    if (!access.ok) {
        return access;
    }
    if (!access.tenantId) {
        return { ok: false, error: 'Rate confirmations save into an active carrier tenant. This account does not have one.' };
    }

    const reviewed = parseReviewedFields({
        loadNumber: stringField(formData, 'loadNumber'),
        originCity: stringField(formData, 'originCity'),
        originState: stringField(formData, 'originState'),
        destinationCity: stringField(formData, 'destinationCity'),
        destinationState: stringField(formData, 'destinationState'),
        pickupDate: stringField(formData, 'pickupDate'),
        deliveryDate: stringField(formData, 'deliveryDate'),
        loadedMiles: stringField(formData, 'loadedMiles'),
        linehaulDollars: stringField(formData, 'linehaulDollars'),
        fscDollars: stringField(formData, 'fscDollars'),
        accessorialsDollars: stringField(formData, 'accessorialsDollars'),
        bcoSharePercent: stringField(formData, 'bcoSharePercent'),
        brokerOrAgent: stringField(formData, 'brokerOrAgent'),
    });
    if (!reviewed.ok) {
        return reviewed;
    }

    const file = formData.get('file');
    const sample = stringField(formData, 'sample') === '1';
    const supabase = createClient();

    let rawText = '';
    let parsed: ParsedRateConfirmation;
    let source: 'pdf' | 'sample';
    let storagePath: string | null = null;
    let fileName: string | null = null;
    let fileSize = 0;

    if (file instanceof File && file.size > 0) {
        const upload = await readPdf(formData);
        if (!upload.ok) {
            return upload;
        }
        try {
            rawText = (await extractPdfText(upload.bytes)).slice(0, RAW_TEXT_LIMIT);
        } catch {
            return { ok: false, error: 'Could not read that PDF. Export it as a text-based PDF and try again.' };
        }
        parsed = parseRateConfirmation(rawText);
        source = 'pdf';
        fileName = upload.fileName;
        fileSize = upload.bytes.byteLength;
        storagePath = buildRateConfirmationPath(access.tenantId, upload.fileName);
        const uploaded = await supabase.storage.from(LOAD_DOCUMENTS_BUCKET).upload(storagePath, upload.bytes, {
            contentType: 'application/pdf',
            upsert: false,
        });
        if (uploaded.error || !isTenantStoragePath(access.tenantId, storagePath)) {
            return { ok: false, error: 'Could not store that PDF in your carrier folder. Apply the latest migration if the load-documents bucket is missing.' };
        }
    } else if (sample) {
        rawText = SAMPLE_RATE_CONFIRMATION_TEXT;
        parsed = parseRateConfirmation(rawText);
        source = 'sample';
    } else {
        return { ok: false, error: 'Choose a PDF or try the sample rate confirmation.' };
    }

    const { data, error } = await supabase.rpc('save_imported_load', {
        p_tenant_id: access.tenantId,
        p_load: {
            load_number: reviewed.fields.loadNumber,
            origin_city: reviewed.fields.originCity,
            origin_state: reviewed.fields.originState,
            destination_city: reviewed.fields.destinationCity,
            destination_state: reviewed.fields.destinationState,
            pickup_date: reviewed.fields.pickupDate,
            delivery_date: reviewed.fields.deliveryDate,
            broker_or_agent: reviewed.fields.brokerOrAgent,
            loaded_miles: reviewed.fields.loadedMiles,
            linehaul_cents: reviewed.fields.linehaulCents,
            fsc_cents: reviewed.fields.fscCents,
            accessorials_cents: reviewed.fields.accessorialsCents,
            bco_share_percent: reviewed.fields.bcoSharePercent,
            raw_extracted_text: rawText,
            parsed_payload: parserPayload(parsed, reviewed.fields, source, fileName),
        },
        p_document: storagePath
            ? {
                  storage_path: storagePath,
                  file_name: fileName,
                  file_size_bytes: fileSize,
              }
            : null,
    });

    if (error || typeof data !== 'string') {
        if (storagePath) {
            await supabase.storage.from(LOAD_DOCUMENTS_BUCKET).remove([storagePath]);
        }
        return { ok: false, error: 'Could not save this load to your carrier.' };
    }

    return { ok: true, loadId: data };
}

export async function createLoadDocumentUrl(documentId: string): Promise<SignedUrlResult> {
    const access = await requireImporter();
    if (!access.ok) {
        return access;
    }
    if (!isUuid(documentId)) {
        return { ok: false, error: 'That PDF is not available.' };
    }

    const supabase = createClient();
    const { data, error } = await supabase.from('load_documents').select('id, tenant_id, storage_path, doc_type').eq('id', documentId).maybeSingle();
    if (error || !data) {
        return { ok: false, error: 'That PDF is not available.' };
    }

    const row = data as { id: string; tenant_id: string; storage_path: string; doc_type: string };
    if (access.role !== 'platform_super_admin' && access.tenantId !== row.tenant_id) {
        return { ok: false, error: 'That PDF is not available.' };
    }
    if (!isTenantStoragePath(row.tenant_id, row.storage_path)) {
        return { ok: false, error: 'That PDF is not available.' };
    }

    const signed = await supabase.storage.from(LOAD_DOCUMENTS_BUCKET).createSignedUrl(row.storage_path, SIGNED_URL_TTL_SECONDS);
    if (signed.error || !signed.data?.signedUrl) {
        return { ok: false, error: 'Could not open that PDF. The link is created only after your carrier access is checked.' };
    }

    return { ok: true, url: signed.data.signedUrl, expiresIn: SIGNED_URL_TTL_SECONDS };
}

async function requireImporter(): Promise<{ ok: true; tenantId: string | null; role: string } | { ok: false; error: string }> {
    const access = await getAccessContext();
    if (!access.configured) {
        return { ok: false, error: 'Supabase is not configured.' };
    }
    if (!access.user || !access.role) {
        return { ok: false, error: 'Sign in to import a rate confirmation.' };
    }
    if (!canAccessPath(access.role, '/loads/import')) {
        return { ok: false, error: 'Your role cannot import rate confirmations.' };
    }
    return { ok: true, tenantId: access.tenant?.id ?? null, role: access.role };
}

async function readPdf(formData: FormData): Promise<{ ok: true; bytes: Uint8Array; fileName: string } | { ok: false; error: string }> {
    const file = formData.get('file');
    if (!(file instanceof File)) {
        return { ok: false, error: 'Choose a PDF rate confirmation.' };
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const valid = validatePdfUpload({
        fileName: file.name || 'rate-confirmation.pdf',
        mimeType: file.type,
        size: file.size,
        bytes,
    });
    if (!valid.ok) {
        return valid;
    }
    return { ok: true, bytes, fileName: file.name || 'rate-confirmation.pdf' };
}

function stringField(formData: FormData, key: string): string {
    const value = formData.get(key);
    return typeof value === 'string' ? value : '';
}
