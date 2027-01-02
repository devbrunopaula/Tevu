import { isUuid, SIGNED_URL_TTL_SECONDS } from '@/lib/loads/files';
import { apiError, validationError } from '@/lib/api/v1/errors';
import { completeGuarded, guardApiRequest, type GuardSuccess } from '@/lib/api/v1-guard';
import { writeFromBody } from '@/lib/api/v1/loads';
import { toPublicLoad } from '@/lib/api/v1/present';
import { mergeCostProfilePatch, parseCostProfilePatch, toPublicCostProfile } from '@/lib/cost-profile/schema';
import { createDocumentSchema, createLoadSchema, listLoadsQuerySchema, patchLoadSchema, profitMapQuerySchema } from '@/lib/api/v1/schemas';
import { buildProfitMapSnapshot, collectEquipmentTypes } from '@/lib/profit-map/aggregate';
import { parseProfitMapQuery } from '@/lib/profit-map/query';
import { tiersFromCostProfile } from '@/lib/profit-map/tiers';
import type { ApiV1Store } from '@/lib/api/v1/store';
import type { ApiScope, DocType, DocumentRecord } from '@/lib/api/v1/types';
import { newId } from '@/lib/api/v1/keys';
import { recordApiKeyActivity } from '@/lib/activity/tenant';

const MAX_BYTES = 10 * 1024 * 1024;

async function guarded(
    request: Request,
    store: ApiV1Store,
    scope: ApiScope,
    now: Date,
    run: (auth: GuardSuccess) => Promise<Response>,
): Promise<Response> {
    const auth = await guardApiRequest(request, store, scope, now);
    if (!auth.ok) {
        return auth.response;
    }
    const response = await run(auth);
    return completeGuarded(request, store, auth, response, now);
}

function notFound(): Response {
    return apiError(404, 'not_found', 'Load not found.');
}

export async function handleGetProfitMap(request: Request, store: ApiV1Store, now = new Date()): Promise<Response> {
    return guarded(request, store, 'loads:read', now, async (auth) => {
        const url = new URL(request.url);
        const parsed = profitMapQuerySchema.safeParse(Object.fromEntries(url.searchParams.entries()));
        if (!parsed.success) {
            return validationError(parsed.error);
        }
        const query = parseProfitMapQuery(parsed.data);
        const [loads, cost, companyName, equipmentHint, contacts, profileEquipment] = await Promise.all([
            store.listProfitMapLoads(auth.tenantId),
            store.getProfitMapCostProfile(auth.tenantId),
            store.getCompanyName(auth.tenantId),
            store.getProfitMapEquipmentHint(auth.tenantId),
            store.listProfitMapContacts(auth.tenantId),
            store.listProfitMapProfileEquipment(auth.tenantId),
        ]);
        const scoped = loads.filter((load) => load.tenantId === auth.tenantId);
        const loadEquipment = collectEquipmentTypes(scoped, [equipmentHint]);
        const snapshot = buildProfitMapSnapshot({
            companyName: companyName ?? 'Your company',
            loads: scoped,
            query,
            tiers: tiersFromCostProfile(cost.profile, cost.saved),
            equipmentTypes: query.view === 'agents' && profileEquipment.length > 0 ? profileEquipment : loadEquipment,
            contacts,
            now,
        });
        return Response.json({ data: snapshot });
    });
}

export async function handleListLoads(request: Request, store: ApiV1Store, now = new Date()): Promise<Response> {
    return guarded(request, store, 'loads:read', now, async (auth) => {
        const url = new URL(request.url);
        const parsed = listLoadsQuerySchema.safeParse(Object.fromEntries(url.searchParams.entries()));
        if (!parsed.success) {
            return validationError(parsed.error);
        }
        const query = parsed.data;
        const page = await store.listLoads(auth.tenantId, {
            status: query.status,
            pickupFrom: query.pickup_from,
            pickupTo: query.pickup_to,
            deliveryFrom: query.delivery_from,
            deliveryTo: query.delivery_to,
            loadNumber: query.load_number,
            page: query.page,
            perPage: query.per_page,
        });
        return Response.json({
            data: page.rows.map(toPublicLoad),
            page: query.page,
            per_page: query.per_page,
            total: page.total,
        });
    });
}

export async function handleCreateLoad(request: Request, store: ApiV1Store, now = new Date()): Promise<Response> {
    return guarded(request, store, 'loads:write', now, async (auth) => {
        const body = await readJson(request);
        if (body instanceof Response) {
            return body;
        }
        const parsed = createLoadSchema.safeParse(body);
        if (!parsed.success) {
            return validationError(parsed.error);
        }
        const record = await store.createLoad(auth.tenantId, newId(), writeFromBody(parsed.data), now);
        if (record.tenantId !== auth.tenantId) {
            return notFound();
        }
        await recordApiKeyActivity({
            tenantId: auth.tenantId,
            keyId: auth.key.id,
            keyName: auth.key.name,
            area: 'loads',
            action: 'load.created',
            summary: `API key created load ${record.loadNumber || record.id}`,
            entityType: 'load',
            entityId: record.id,
            after: { load_number: record.loadNumber, status: record.status },
        });
        return Response.json({ data: toPublicLoad(record) }, { status: 201 });
    });
}

export async function handleGetLoad(request: Request, store: ApiV1Store, id: string, now = new Date()): Promise<Response> {
    return guarded(request, store, 'loads:read', now, async (auth) => {
        if (!isUuid(id)) {
            return notFound();
        }
        const record = await store.getLoad(auth.tenantId, id);
        if (!record) {
            return notFound();
        }
        return Response.json({ data: toPublicLoad(record) });
    });
}

export async function handlePatchLoad(request: Request, store: ApiV1Store, id: string, now = new Date()): Promise<Response> {
    return guarded(request, store, 'loads:write', now, async (auth) => {
        if (!isUuid(id)) {
            return notFound();
        }
        const body = await readJson(request);
        if (body instanceof Response) {
            return body;
        }
        const parsed = patchLoadSchema.safeParse(body);
        if (!parsed.success) {
            return validationError(parsed.error);
        }
        const record = await store.updateLoad(auth.tenantId, id, writeFromBody(parsed.data), now);
        if (!record) {
            return notFound();
        }
        await recordApiKeyActivity({
            tenantId: auth.tenantId,
            keyId: auth.key.id,
            keyName: auth.key.name,
            area: 'loads',
            action: parsed.data.status ? 'load.status_changed' : 'load.updated',
            summary: parsed.data.status ? `API key updated load status to ${record.status}` : `API key updated load ${record.loadNumber || record.id}`,
            entityType: 'load',
            entityId: record.id,
            after: { load_number: record.loadNumber, status: record.status },
        });
        return Response.json({ data: toPublicLoad(record) });
    });
}

export async function handleListDocuments(request: Request, store: ApiV1Store, loadId: string, now = new Date()): Promise<Response> {
    return guarded(request, store, 'documents:read', now, async (auth) => {
        if (!isUuid(loadId) || !(await store.getLoad(auth.tenantId, loadId))) {
            return notFound();
        }
        const documents = await store.listDocuments(auth.tenantId, loadId);
        const expires = new Date(now.getTime() + SIGNED_URL_TTL_SECONDS * 1000).toISOString();
        const data = await Promise.all(
            documents.map(async (document) => ({
                id: document.id,
                doc_type: document.docType,
                file_name: document.fileName,
                mime_type: document.mimeType,
                file_size_bytes: document.fileSizeBytes,
                download_url: await store.signDocument(document, expires),
                download_url_expires_at: expires,
            })),
        );
        return Response.json({ data });
    });
}

export async function handleCreateDocument(request: Request, store: ApiV1Store, loadId: string, now = new Date()): Promise<Response> {
    return guarded(request, store, 'documents:write', now, async (auth) => {
        if (!isUuid(loadId) || !(await store.getLoad(auth.tenantId, loadId))) {
            return notFound();
        }
        const parsed = await readDocumentBody(request);
        if (parsed instanceof Response) {
            return parsed;
        }
        const bytes = decodeBase64(parsed.content_base64);
        if (!bytes) {
            return apiError(400, 'invalid_request', 'The file contents are not valid.');
        }
        if (bytes.byteLength > MAX_BYTES) {
            return apiError(400, 'invalid_request', 'Files must be 10 MB or smaller.');
        }
        if (parsed.doc_type === 'rate_confirmation' && parsed.mime_type !== 'application/pdf') {
            return apiError(400, 'invalid_request', 'Rate confirmations must be PDF files.');
        }
        const id = newId();
        const record: DocumentRecord = {
            id,
            tenantId: auth.tenantId,
            loadId,
            docType: parsed.doc_type,
            fileName: safeFileName(parsed.file_name),
            mimeType: parsed.mime_type,
            fileSizeBytes: bytes.byteLength,
            storagePath: `${auth.tenantId}/api-documents/${id}-${safeFileName(parsed.file_name)}`,
            createdAt: now.toISOString(),
        };
        const saved = await store.createDocument(record, bytes);
        const expires = new Date(now.getTime() + SIGNED_URL_TTL_SECONDS * 1000).toISOString();
        return Response.json(
            {
                data: {
                    id: saved.id,
                    doc_type: saved.docType,
                    file_name: saved.fileName,
                    mime_type: saved.mimeType,
                    file_size_bytes: saved.fileSizeBytes,
                    download_url: await store.signDocument(saved, expires),
                    download_url_expires_at: expires,
                },
            },
            { status: 201 },
        );
    });
}

export async function handleGetCostProfile(request: Request, store: ApiV1Store, now = new Date()): Promise<Response> {
    return guarded(request, store, 'costs:read', now, async (auth) => {
        const profile = await store.getCostProfile(auth.tenantId);
        return Response.json({ data: toPublicCostProfile(profile) });
    });
}

export async function handlePatchCostProfile(request: Request, store: ApiV1Store, now = new Date()): Promise<Response> {
    return guarded(request, store, 'costs:write', now, async (auth) => {
        const body = await readJson(request);
        if (body instanceof Response) {
            return body;
        }
        const { data: patch, error } = parseCostProfilePatch(body);
        if (error || !patch) {
            return apiError(400, 'invalid_request', error ?? 'Invalid cost profile.');
        }
        const current = await store.getCostProfile(auth.tenantId);
        const saved = await store.saveCostProfile(auth.tenantId, mergeCostProfilePatch(current, patch));
        return Response.json({ data: toPublicCostProfile(saved) });
    });
}

async function readJson(request: Request): Promise<unknown | Response> {
    try {
        return await request.json();
    } catch {
        return apiError(400, 'invalid_request', 'Request body must be JSON.');
    }
}

async function readDocumentBody(request: Request): Promise<{ file_name: string; mime_type: string; doc_type: DocType; content_base64: string } | Response> {
    const contentType = request.headers.get('content-type') ?? '';
    if (contentType.includes('multipart/form-data')) {
        const form = await request.formData();
        const file = form.get('file');
        const docType = String(form.get('doc_type') ?? 'other');
        if (!(file instanceof File)) {
            return apiError(400, 'invalid_request', 'Attach a file to upload.');
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        const parsed = createDocumentSchema.safeParse({
            file_name: file.name,
            mime_type: file.type || 'application/octet-stream',
            doc_type: docType,
            content_base64: Buffer.from(bytes).toString('base64'),
        });
        if (!parsed.success) {
            return validationError(parsed.error);
        }
        return parsed.data;
    }
    const body = await readJson(request);
    if (body instanceof Response) {
        return body;
    }
    const parsed = createDocumentSchema.safeParse(body);
    if (!parsed.success) {
        return validationError(parsed.error);
    }
    return parsed.data;
}

function decodeBase64(value: string): Uint8Array | null {
    try {
        const buffer = Buffer.from(value, 'base64');
        if (buffer.length === 0 || buffer.toString('base64').replace(/=+$/, '') !== value.replace(/\s/g, '').replace(/=+$/, '')) {
            return null;
        }
        return new Uint8Array(buffer);
    } catch {
        return null;
    }
}

function safeFileName(fileName: string): string {
    const base = fileName.split(/[/\\]/).pop() ?? 'document';
    const cleaned = base
        .normalize('NFKD')
        .replace(/[^A-Za-z0-9._-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^[-.]+|[-.]+$/g, '')
        .slice(0, 80);
    return cleaned || 'document';
}
