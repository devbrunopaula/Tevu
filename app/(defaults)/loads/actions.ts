'use server';

import { canAccessPath, type AppRole } from '@/lib/auth/access';
import { getAccessContext } from '@/lib/auth/session';
import { validateIsoDate, validateLoadNumber } from '@/lib/loads/billing';
import {
    applyMarkDelivered,
    applyMarkPickedUp,
    assertLoadStatusMutationAllowed,
    canMarkLoadProgress,
    canSignLoadDocument,
    canUpdateLoadStatus,
    mergeWorkflowUpdate,
} from '@/lib/loads/detail';
import { canSeeLoadsBilling } from '@/lib/loads/navigation';
import { isDispatchStatus, isLoadStatus, type DispatchStatus, type LoadStatus } from '@/lib/loads/dispatch';
import {
    LOAD_DOCUMENTS_BUCKET,
    SIGNED_URL_TTL_SECONDS,
    buildLoadDocumentPath,
    buildOperationalDocumentPath,
    buildRateConfirmationPath,
    isTenantStoragePath,
    isUuid,
    validateOperationalUpload,
    validatePdfUpload,
} from '@/lib/loads/files';
import {
    CREATE_LOAD_DRAFT_STATUS,
    createFormPayload,
    createLoadFormHasContent,
    destinationFromStops,
    isCreateLoadDraftStatus,
    normalizeForm,
    originFromStops,
    parsedMiles,
    parsedRateCents,
    validateCreateLoadPublish,
    type CreateLoadFormValue,
} from '@/lib/loads/create-form';
import { parserPayload, parseReviewedFields } from '@/lib/loads/fields';
import { parseRateConfirmation, type ParsedRateConfirmation } from '@/lib/ratecon-parser';
import { extractPdfText } from '@/lib/ratecon-pdf';
import { SAMPLE_RATE_CONFIRMATION_TEXT } from '@/lib/ratecon-sample';
import { recordTenantActivity } from '@/lib/activity/tenant';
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

    const agentCode = parsed.agentCode.value && /^[A-Za-z]{3}$/.test(parsed.agentCode.value) ? parsed.agentCode.value.toUpperCase() : null;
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
            pickup_at: timestampForDate(reviewed.fields.pickupDate, parsed.pickupAt.value),
            delivery_at: timestampForDate(reviewed.fields.deliveryDate, parsed.deliveryAt.value),
            broker_or_agent: reviewed.fields.brokerOrAgent,
            agent_code: agentCode,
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

    await recordTenantActivity({
        tenantId: access.tenantId,
        area: 'loads',
        action: 'load.created',
        summary: `Created load ${reviewed.fields.loadNumber || data}`,
        entityType: 'load',
        entityId: data,
        after: { load_number: reviewed.fields.loadNumber, origin_city: reviewed.fields.originCity, destination_city: reviewed.fields.destinationCity },
    });
    return { ok: true, loadId: data };
}

export async function createLoadDocumentUrl(documentId: string): Promise<SignedUrlResult> {
    const access = await requireLoadAccess();
    if (!access.ok) {
        return access;
    }
    if (!isUuid(documentId)) {
        return { ok: false, error: 'That file is not available.' };
    }

    const supabase = createClient();
    const { data, error } = await supabase.from('load_documents').select('id, tenant_id, storage_path, doc_type').eq('id', documentId).maybeSingle();
    if (error || !data) {
        return { ok: false, error: 'That file is not available.' };
    }

    const row = data as { id: string; tenant_id: string; storage_path: string; doc_type: string };
    if (access.role !== 'platform_super_admin' && access.tenantId !== row.tenant_id) {
        return { ok: false, error: 'That file is not available.' };
    }
    if (!canSignLoadDocument(access.role, row.doc_type)) {
        return { ok: false, error: 'That file is not available.' };
    }
    if (!isTenantStoragePath(row.tenant_id, row.storage_path)) {
        return { ok: false, error: 'That file is not available.' };
    }

    const signed = await supabase.storage.from(LOAD_DOCUMENTS_BUCKET).createSignedUrl(row.storage_path, SIGNED_URL_TTL_SECONDS);
    if (signed.error || !signed.data?.signedUrl) {
        return { ok: false, error: 'Could not open that PDF. The link is created only after your carrier access is checked.' };
    }

    return { ok: true, url: signed.data.signedUrl, expiresIn: SIGNED_URL_TTL_SECONDS };
}

export type DeleteLoadsResult = { ok: true; deleted: number; ids: string[] } | { ok: false; error: string };

export async function deleteLoads(ids: string[]): Promise<DeleteLoadsResult> {
    const access = await requireDeleteLoadsAccess();
    if (!access.ok) {
        return access;
    }

    const unique = Array.from(new Set(ids.filter((id) => isUuid(id))));
    if (unique.length === 0) {
        return { ok: false, error: 'No loads were selected to delete.' };
    }

    const supabase = createClient();
    let query = supabase.from('loads').delete().in('id', unique);
    if (access.role !== 'platform_super_admin') {
        if (!access.tenantId) {
            return { ok: false, error: 'Choose an active carrier before deleting loads.' };
        }
        query = query.eq('tenant_id', access.tenantId);
    }

    const { data, error } = await query.select('id');
    if (error) {
        return { ok: false, error: 'Could not delete those loads. Your access may have changed.' };
    }
    const deleted = Array.isArray(data) ? data.length : 0;
    if (deleted === 0) {
        return { ok: false, error: 'Those loads could not be found or you do not have permission to delete them.' };
    }
    const removed = (Array.isArray(data) ? data : []).map((row) => (typeof row === 'object' && row && 'id' in row ? String((row as { id: string }).id) : '')).filter((id) => id.length > 0);
    return { ok: true, deleted, ids: removed };
}

export type WorkflowResult = { ok: true; status: LoadStatus; dispatchStatus: DispatchStatus } | { ok: false; error: string };

export async function updateLoadWorkflow(loadId: string, patch: { status?: string; dispatchStatus?: string }): Promise<WorkflowResult> {
    const access = await requireLoadAccess();
    if (!access.ok) {
        return access;
    }
    if (!isUuid(loadId)) {
        return { ok: false, error: 'That load is not available.' };
    }
    const nextStatus = patch.status == null ? null : patch.status;
    const nextDispatch = patch.dispatchStatus == null ? null : patch.dispatchStatus;
    if (nextStatus == null && nextDispatch == null) {
        return { ok: false, error: 'Choose a status to save.' };
    }
    if (access.role === 'driver' && nextStatus != null) {
        return { ok: false, error: 'Use the load actions to update this load.' };
    }
    if (nextStatus != null && !canUpdateLoadStatus(access.role)) {
        return { ok: false, error: 'Your role cannot change load status here.' };
    }
    if (nextStatus != null && !isLoadStatus(nextStatus)) {
        return { ok: false, error: 'That load status is not part of the dispatch workflow.' };
    }
    if (nextDispatch != null && !isDispatchStatus(nextDispatch)) {
        return { ok: false, error: 'Dispatch is either Not Sent or Confirmed.' };
    }

    const supabase = createClient();
    const existing = await supabase
        .from('loads')
        .select('id, tenant_id, status, dispatch_status, picked_up_at, delivered_at')
        .eq('id', loadId)
        .maybeSingle();
    if (existing.error || !existing.data) {
        return { ok: false, error: 'That load is not available.' };
    }
    const row = existing.data as {
        id: string;
        tenant_id: string;
        status: string;
        dispatch_status: string;
        picked_up_at: string | null;
        delivered_at: string | null;
    };
    if (
        !assertLoadStatusMutationAllowed(
            { role: access.role as AppRole, tenantId: access.tenantId },
            row.tenant_id,
            'workflow',
        )
    ) {
        return { ok: false, error: 'That load is not available.' };
    }

    const update: { status?: LoadStatus; dispatch_status?: DispatchStatus; picked_up_at?: string; delivered_at?: string } = {};
    if (nextStatus && isLoadStatus(nextStatus)) {
        Object.assign(update, mergeWorkflowUpdate(row, nextStatus, new Date().toISOString()));
    }
    if (nextDispatch && isDispatchStatus(nextDispatch)) {
        update.dispatch_status = nextDispatch;
    }

    let query = supabase.from('loads').update(update).eq('id', loadId);
    if (access.role !== 'platform_super_admin') {
        query = query.eq('tenant_id', row.tenant_id);
    }
    const { data, error } = await query.select('status, dispatch_status').maybeSingle();
    if (error || !data) {
        return { ok: false, error: 'Could not update that load. Your carrier access may have changed.' };
    }
    const saved = data as { status: string; dispatch_status: string };
    if (!isLoadStatus(saved.status) || !isDispatchStatus(saved.dispatch_status)) {
        return { ok: false, error: 'Could not update that load. Your carrier access may have changed.' };
    }
    await recordTenantActivity({
        tenantId: row.tenant_id,
        area: 'loads',
        action: 'load.status_changed',
        summary: `Updated load status to ${saved.status}`,
        entityType: 'load',
        entityId: loadId,
        before: { status: row.status, dispatch_status: row.dispatch_status },
        after: { status: saved.status, dispatch_status: saved.dispatch_status },
    });
    return { ok: true, status: saved.status, dispatchStatus: saved.dispatch_status };
}

export type BillingSaveResult = { ok: true } | { ok: false; error: string };

function billingColumnMissing(message: string | undefined): boolean {
    return Boolean(message && /payment_due|invoice_amount_cents|amount_received_cents|schema cache/i.test(message));
}

export async function saveLoadInvoice(input: { loadId: string; paymentDue: string; invoiceAmountCents: number }): Promise<BillingSaveResult> {
    const access = await requireBillingAccess();
    if (!access.ok) {
        return access;
    }
    if (!isUuid(input.loadId)) {
        return { ok: false, error: 'Choose a load.' };
    }
    const dueError = validateIsoDate(input.paymentDue, 'payment due');
    if (dueError) {
        return { ok: false, error: dueError };
    }
    if (!Number.isInteger(input.invoiceAmountCents) || input.invoiceAmountCents < 0 || input.invoiceAmountCents > 1_000_000_000_000) {
        return { ok: false, error: 'Enter an invoice amount of zero or more.' };
    }

    const supabase = createClient();
    let query = supabase.from('loads').update({
        payment_due: input.paymentDue,
        invoice_amount_cents: input.invoiceAmountCents,
    }).eq('id', input.loadId);
    if (access.role !== 'platform_super_admin') {
        if (!access.tenantId) {
            return { ok: false, error: 'Choose an active carrier before creating an invoice.' };
        }
        query = query.eq('tenant_id', access.tenantId);
    }
    const { data, error } = await query.select('id').maybeSingle();
    if (billingColumnMissing(error?.message)) {
        return { ok: false, error: 'Billing amounts are not available yet. Apply the latest database update.' };
    }
    if (error || !data) {
        return { ok: false, error: 'Could not save that invoice. Check the load and try again.' };
    }
    return { ok: true };
}

export async function importLoadSettlement(input: { loadNumber: string; amountReceivedCents: number; receivedOn: string | null }): Promise<BillingSaveResult> {
    const access = await requireBillingAccess();
    if (!access.ok) {
        return access;
    }
    const numberError = validateLoadNumber(input.loadNumber);
    if (numberError) {
        return { ok: false, error: numberError };
    }
    if (input.receivedOn) {
        const dateError = validateIsoDate(input.receivedOn, 'received');
        if (dateError) {
            return { ok: false, error: dateError };
        }
    }
    if (!Number.isInteger(input.amountReceivedCents) || input.amountReceivedCents < 0 || input.amountReceivedCents > 1_000_000_000_000) {
        return { ok: false, error: 'Enter an amount received of zero or more.' };
    }
    if (!access.tenantId && access.role !== 'platform_super_admin') {
        return { ok: false, error: 'Choose an active carrier before importing a settlement.' };
    }

    const supabase = createClient();
    let lookup = supabase.from('loads').select('id, bco_gross_cents, invoice_amount_cents').eq('load_number', input.loadNumber.trim()).neq('status', CREATE_LOAD_DRAFT_STATUS);
    if (access.role !== 'platform_super_admin' && access.tenantId) {
        lookup = lookup.eq('tenant_id', access.tenantId);
    }
    const found = await lookup.limit(2);
    if (billingColumnMissing(found.error?.message)) {
        return { ok: false, error: 'Billing amounts are not available yet. Apply the latest database update.' };
    }
    if (found.error) {
        return { ok: false, error: 'Could not find that load.' };
    }
    const matches = (found.data ?? []) as Array<{ id: string; bco_gross_cents: number | null; invoice_amount_cents: number | null }>;
    if (matches.length === 0) {
        return { ok: false, error: 'No load uses that load number.' };
    }
    if (matches.length > 1) {
        return { ok: false, error: 'More than one load uses that number. Open the load and create the invoice there.' };
    }
    const row = matches[0];
    const billed = row.invoice_amount_cents ?? row.bco_gross_cents ?? 0;
    const update: { amount_received_cents: number; status?: LoadStatus; payment_due?: string } = {
        amount_received_cents: input.amountReceivedCents,
    };
    if (input.receivedOn && billed > 0 && input.amountReceivedCents >= billed) {
        update.status = 'settled';
    }
    const saved = await supabase.from('loads').update(update).eq('id', row.id).select('id').maybeSingle();
    if (saved.error || !saved.data) {
        return { ok: false, error: 'Could not save that settlement.' };
    }
    return { ok: true };
}

export async function uploadLoadPod(loadId: string, formData: FormData): Promise<{ ok: true } | { ok: false; error: string }> {
    const access = await requireLoadAccess();
    if (!access.ok) {
        return access;
    }
    if (!isUuid(loadId)) {
        return { ok: false, error: 'That load is not available.' };
    }

    return uploadOperationalDocument(access, loadId, 'pod', formData);
}

export async function uploadLoadBol(loadId: string, formData: FormData): Promise<{ ok: true } | { ok: false; error: string }> {
    const access = await requireLoadAccess();
    if (!access.ok) {
        return access;
    }
    return uploadOperationalDocument(access, loadId, 'bol', formData);
}

export async function markLoadPickedUp(loadId: string): Promise<WorkflowResult> {
    return markDriverProgress(loadId, 'pickup');
}

export async function markLoadDelivered(loadId: string): Promise<WorkflowResult> {
    return markDriverProgress(loadId, 'delivery');
}

async function markDriverProgress(loadId: string, kind: 'pickup' | 'delivery'): Promise<WorkflowResult> {
    const access = await requireLoadAccess();
    if (!access.ok) {
        return access;
    }
    if (!canMarkLoadProgress(access.role)) {
        return { ok: false, error: kind === 'pickup' ? 'You cannot mark this load picked up.' : 'You cannot mark this load delivered.' };
    }
    if (!isUuid(loadId)) {
        return { ok: false, error: 'That load is not available.' };
    }

    const supabase = createClient();
    const { data, error } = await supabase.from('loads').select('id, tenant_id, status, dispatch_status, picked_up_at, delivered_at').eq('id', loadId).maybeSingle();
    if (error || !data) {
        return { ok: false, error: 'That load is not available.' };
    }
    const row = data as { id: string; tenant_id: string; status: string; dispatch_status: string; picked_up_at: string | null; delivered_at: string | null };
    if (
        !assertLoadStatusMutationAllowed(
            { role: access.role as AppRole, tenantId: access.tenantId },
            row.tenant_id,
            'progress',
        )
    ) {
        return { ok: false, error: 'That load is not available.' };
    }

    const transition = kind === 'pickup' ? applyMarkPickedUp(row.status) : applyMarkDelivered(row.status);
    if (!transition.ok) {
        return transition;
    }

    const now = new Date().toISOString();
    const update =
        kind === 'pickup'
            ? { status: transition.status, picked_up_at: row.picked_up_at ?? now }
            : { status: transition.status, delivered_at: row.delivered_at ?? now };
    let saveQuery = supabase.from('loads').update(update).eq('id', loadId);
    if (access.role !== 'platform_super_admin') {
        saveQuery = saveQuery.eq('tenant_id', row.tenant_id);
    }
    const saved = await saveQuery.select('status, dispatch_status').maybeSingle();
    if (saved.error || !saved.data) {
        return { ok: false, error: 'Could not update that load. Your carrier access may have changed.' };
    }
    const next = saved.data as { status: string; dispatch_status: string };
    if (!isLoadStatus(next.status) || !isDispatchStatus(next.dispatch_status)) {
        return { ok: false, error: 'Could not update that load. Your carrier access may have changed.' };
    }
    await recordTenantActivity({
        tenantId: row.tenant_id,
        area: 'loads',
        action: 'load.status_changed',
        summary: kind === 'pickup' ? 'Marked load picked up' : 'Marked load delivered',
        entityType: 'load',
        entityId: loadId,
        before: { status: row.status },
        after: { status: next.status },
    });
    return { ok: true, status: next.status, dispatchStatus: next.dispatch_status };
}

async function uploadOperationalDocument(
    access: { ok: true; tenantId: string | null; role: string; userId: string },
    loadId: string,
    kind: 'pod' | 'bol',
    formData: FormData,
): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!isUuid(loadId)) {
        return { ok: false, error: 'That load is not available.' };
    }

    const upload = await readOperationalFile(formData);
    if (!upload.ok) {
        return upload;
    }

    const supabase = createClient();
    const { data, error } = await supabase.from('loads').select('id, tenant_id').eq('id', loadId).maybeSingle();
    if (error || !data) {
        return { ok: false, error: 'That load is not available.' };
    }
    const load = data as { id: string; tenant_id: string };
    if (access.role !== 'platform_super_admin' && access.tenantId !== load.tenant_id) {
        return { ok: false, error: 'That load is not available.' };
    }

    const storagePath = buildOperationalDocumentPath(load.tenant_id, kind, upload.fileName, upload.file.extension);
    const uploaded = await supabase.storage.from(LOAD_DOCUMENTS_BUCKET).upload(storagePath, upload.bytes, {
        contentType: upload.file.mimeType,
        upsert: false,
    });
    if (uploaded.error || !isTenantStoragePath(load.tenant_id, storagePath)) {
        return { ok: false, error: kind === 'bol' ? 'Could not store that BOL in your carrier folder.' : 'Could not store that POD in your carrier folder.' };
    }

    const inserted = await supabase.from('load_documents').insert({
        tenant_id: load.tenant_id,
        load_id: load.id,
        doc_type: kind,
        storage_path: storagePath,
        file_name: upload.fileName,
        mime_type: upload.file.mimeType,
        file_size_bytes: upload.bytes.byteLength,
        uploaded_by: access.userId,
    });
    if (inserted.error) {
        await supabase.storage.from(LOAD_DOCUMENTS_BUCKET).remove([storagePath]);
        return { ok: false, error: kind === 'bol' ? 'Could not attach that BOL to the load.' : 'Could not attach that POD to the load.' };
    }
    return { ok: true };
}

function timestampForDate(date: string | null, timestamp: string | null): string | null {
    if (!date || !timestamp || !timestamp.startsWith(date)) {
        return null;
    }
    return timestamp;
}

async function requireDeleteLoadsAccess(): Promise<{ ok: true; tenantId: string | null; role: string; userId: string } | { ok: false; error: string }> {
    const access = await getAccessContext();
    if (!access.configured) {
        return { ok: false, error: 'Supabase is not configured.' };
    }
    if (!access.user || !access.role) {
        return { ok: false, error: 'Sign in to delete a load.' };
    }
    if (access.role === 'platform_super_admin') {
        return { ok: true, tenantId: access.tenant?.id ?? null, role: access.role, userId: access.user.id };
    }
    if (access.role !== 'tenant_owner') {
        return { ok: false, error: 'Only carrier owners can delete loads.' };
    }
    if (!canAccessPath(access.role, '/loads')) {
        return { ok: false, error: 'Your role cannot delete loads.' };
    }
    return { ok: true, tenantId: access.tenant?.id ?? null, role: access.role, userId: access.user.id };
}

async function requireBillingAccess(): Promise<{ ok: true; tenantId: string | null; role: string; userId: string } | { ok: false; error: string }> {
    const access = await requireLoadAccess();
    if (!access.ok) {
        return access;
    }
    if (!canSeeLoadsBilling(access.role as AppRole)) {
        return { ok: false, error: 'Billing is not available for this role.' };
    }
    return access;
}

async function requireLoadAccess(): Promise<{ ok: true; tenantId: string | null; role: string; userId: string } | { ok: false; error: string }> {
    const access = await getAccessContext();
    if (!access.configured) {
        return { ok: false, error: 'Supabase is not configured.' };
    }
    if (!access.user || !access.role) {
        return { ok: false, error: 'Sign in to update a load.' };
    }
    if (!canAccessPath(access.role, '/loads')) {
        return { ok: false, error: 'Your role cannot update loads.' };
    }
    return { ok: true, tenantId: access.tenant?.id ?? null, role: access.role, userId: access.user.id };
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

async function readOperationalFile(formData: FormData): Promise<{ ok: true; bytes: Uint8Array; fileName: string; file: { extension: 'pdf' | 'jpg' | 'png' | 'webp'; mimeType: string } } | { ok: false; error: string }> {
    const file = formData.get('file');
    if (!(file instanceof File)) {
        return { ok: false, error: 'Choose a PDF or a photo.' };
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const valid = validateOperationalUpload({
        fileName: file.name || 'document',
        mimeType: file.type,
        size: file.size,
        bytes,
    });
    if (!valid.ok) {
        return valid;
    }
    return { ok: true, bytes, fileName: file.name || `document.${valid.file.extension}`, file: valid.file };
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

export type SaveDraftResult = { ok: true; loadId: string; updatedAt: string } | { ok: false; error: string };

export async function saveLoadDraft(input: { draftId: string | null; form: CreateLoadFormValue }): Promise<SaveDraftResult> {
    const access = await requireLoadAccess();
    if (!access.ok) {
        return access;
    }
    if (!access.tenantId) {
        return { ok: false, error: 'Choose an active carrier before saving a draft.' };
    }
    const form = normalizeForm(input.form);
    if (!createLoadFormHasContent(form) && !input.draftId) {
        return { ok: false, error: 'Add a few details before saving a draft.' };
    }

    const supabase = createClient();
    const row = createLoadRow(access.tenantId, access.userId, form, CREATE_LOAD_DRAFT_STATUS);
    const draftId = input.draftId && isUuid(input.draftId) ? input.draftId : null;

    if (draftId) {
        const saved = await updateCreateLoadRow(supabase, draftId, access.tenantId, access.role, row, true);
        if (!saved.ok) {
            return saved;
        }
        return { ok: true, loadId: draftId, updatedAt: saved.updatedAt };
    }

    const inserted = await insertCreateLoadRow(supabase, row);
    if (!inserted.ok) {
        return inserted;
    }
    return inserted;
}

export async function publishCreatedLoad(input: { draftId: string | null; form: CreateLoadFormValue }): Promise<SaveLoadResult> {
    const access = await requireLoadAccess();
    if (!access.ok) {
        return access;
    }
    if (!access.tenantId) {
        return { ok: false, error: 'Choose an active carrier before creating a load.' };
    }
    const form = normalizeForm(input.form);
    const errors = validateCreateLoadPublish(form);
    if (Object.keys(errors).length > 0) {
        return { ok: false, error: errors.stops ?? errors.loadNumber ?? errors.agencyName ?? 'Review the highlighted fields before creating this load.' };
    }

    const supabase = createClient();
    const row = createLoadRow(access.tenantId, access.userId, form, form.status);
    const draftId = input.draftId && isUuid(input.draftId) ? input.draftId : null;

    if (draftId) {
        const saved = await updateCreateLoadRow(supabase, draftId, access.tenantId, access.role, row, true);
        if (saved.ok) {
            await recordTenantActivity({
                tenantId: access.tenantId,
                area: 'loads',
                action: 'load.updated',
                summary: `Updated load ${form.loadNumber.trim() || draftId}`,
                entityType: 'load',
                entityId: draftId,
                after: { load_number: form.loadNumber.trim() || null, status: form.status },
            });
            return { ok: true, loadId: draftId };
        }
    }

    const inserted = await insertCreateLoadRow(supabase, row);
    if (!inserted.ok) {
        return inserted;
    }
    await recordTenantActivity({
        tenantId: access.tenantId,
        area: 'loads',
        action: 'load.created',
        summary: `Created load ${form.loadNumber.trim() || inserted.loadId}`,
        entityType: 'load',
        entityId: inserted.loadId,
        after: { load_number: form.loadNumber.trim() || null, status: form.status },
    });
    return { ok: true, loadId: inserted.loadId };
}

export async function discardLoadDraft(draftId: string): Promise<{ ok: true } | { ok: false; error: string }> {
    const access = await requireLoadAccess();
    if (!access.ok) {
        return access;
    }
    if (!isUuid(draftId)) {
        return { ok: false, error: 'That draft is not available.' };
    }
    const supabase = createClient();
    let query = supabase.from('loads').delete().eq('id', draftId).eq('status', CREATE_LOAD_DRAFT_STATUS);
    if (access.role !== 'platform_super_admin') {
        if (!access.tenantId) {
            return { ok: false, error: 'Choose an active carrier before discarding a draft.' };
        }
        query = query.eq('tenant_id', access.tenantId);
    }
    const { data, error } = await query.select('id');
    if (error || !Array.isArray(data) || data.length === 0) {
        return { ok: false, error: 'Could not discard that draft.' };
    }
    return { ok: true };
}

function createLoadRow(tenantId: string, userId: string, form: CreateLoadFormValue, status: string) {
    const origin = originFromStops(form.stops);
    const destination = destinationFromStops(form.stops);
    return {
        tenant_id: tenantId,
        created_by: userId,
        load_number: form.loadNumber.trim() || null,
        status,
        origin_city: origin.city,
        origin_state: origin.state,
        destination_city: destination.city,
        destination_state: destination.state,
        pickup_date: origin.date,
        delivery_date: destination.date,
        broker_or_agent: form.agencyName.trim() || null,
        driver_name: form.driverName.trim() || null,
        loaded_miles: parsedMiles(form.dispatchMiles),
        deadhead_miles: parsedMiles(form.deadheadMiles),
        linehaul_cents: parsedRateCents(form.rateDollars),
        hazmat: form.hazmat,
        parsed_payload: createFormPayload(form),
    };
}

type CreateLoadRow = ReturnType<typeof createLoadRow>;

async function insertCreateLoadRow(
    supabase: ReturnType<typeof createClient>,
    row: CreateLoadRow,
): Promise<SaveDraftResult> {
    const first = await supabase.from('loads').insert(row).select('id, updated_at').single();
    if (!first.error && first.data && typeof first.data.id === 'string') {
        return { ok: true, loadId: first.data.id, updatedAt: String(first.data.updated_at ?? new Date().toISOString()) };
    }
    if (first.error && missingCreateLoadColumn(first.error.message)) {
        const { hazmat: _hazmat, deadhead_miles: _deadhead, ...legacy } = row;
        const retry = await supabase.from('loads').insert(legacy).select('id, updated_at').single();
        if (!retry.error && retry.data && typeof retry.data.id === 'string') {
            return { ok: true, loadId: retry.data.id, updatedAt: String(retry.data.updated_at ?? new Date().toISOString()) };
        }
    }
    return { ok: false, error: friendlyCreateLoadError(first.error?.message, row.status) };
}

async function updateCreateLoadRow(
    supabase: ReturnType<typeof createClient>,
    loadId: string,
    tenantId: string | null,
    role: string,
    row: CreateLoadRow,
    requireDraft: boolean,
): Promise<SaveDraftResult> {
    const { tenant_id: _tenant, created_by: _created, ...patch } = row;
    const run = (values: Record<string, unknown>) => {
        let query = supabase.from('loads').update(values).eq('id', loadId);
        if (requireDraft) {
            query = query.eq('status', CREATE_LOAD_DRAFT_STATUS);
        }
        if (role !== 'platform_super_admin' && tenantId) {
            query = query.eq('tenant_id', tenantId);
        }
        return query.select('id, updated_at').maybeSingle();
    };
    const first = await run(patch);
    if (!first.error && first.data && typeof first.data.id === 'string') {
        return { ok: true, loadId: first.data.id, updatedAt: String(first.data.updated_at ?? new Date().toISOString()) };
    }
    if (first.error && missingCreateLoadColumn(first.error.message)) {
        const { hazmat: _hazmat, deadhead_miles: _deadhead, ...legacy } = patch;
        const retry = await run(legacy);
        if (!retry.error && retry.data && typeof retry.data.id === 'string') {
            return { ok: true, loadId: retry.data.id, updatedAt: String(retry.data.updated_at ?? new Date().toISOString()) };
        }
    }
    return { ok: false, error: friendlyCreateLoadError(first.error?.message, row.status) };
}

function missingCreateLoadColumn(message: string | undefined): boolean {
    if (!message) {
        return false;
    }
    return /hazmat|deadhead_miles|schema cache/i.test(message);
}

function friendlyCreateLoadError(message: string | undefined, status: string): string {
    if (message && /status/i.test(message) && isCreateLoadDraftStatus(status)) {
        return 'Could not save this draft. Try again in a moment.';
    }
    if (isCreateLoadDraftStatus(status)) {
        return 'Could not save this draft.';
    }
    return 'Could not create this load.';
}
