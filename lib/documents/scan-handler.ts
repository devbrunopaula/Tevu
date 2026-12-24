import { readBearerToken } from '@/lib/api/v1-guard';
import { loadAccount, type LoadedAccount } from '@/lib/auth/account';
import { getSupabaseEnv, SupabaseNotConfiguredError } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';
import { createClient as createSupabaseJwtClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { validatePerspectiveCorners } from '@/lib/documents/perspective-warp';
import { enhanceDocumentScan, type ScanMode } from '@/lib/documents/scan';

export const DOCUMENT_SCAN_MAX_IMAGE_BYTES = 12 * 1024 * 1024;

const scanModeSchema = z.enum(['bw', 'color', 'original']);

const scanCornerSchema = z.object({
    x: z.number(),
    y: z.number(),
});

export const documentScanRequestSchema = z.object({
    imageBase64: z.string().min(1),
    mimeType: z.string().optional(),
    mode: scanModeSchema.default('bw'),
    corners: z.array(scanCornerSchema).optional().nullable(),
});

export type DocumentScanRequest = z.infer<typeof documentScanRequestSchema>;

const DATA_URL_PREFIX = /^data:image\/[a-z0-9+.-]+;base64,/i;

export function stripDocumentScanDataUrl(value: string): string {
    return value.trim().replace(DATA_URL_PREFIX, '').replace(/\s+/g, '');
}

export function decodeDocumentScanImageBase64(base64Input: string): { buffer: Buffer } | { error: string; status: 400 | 413 } {
    const base64 = stripDocumentScanDataUrl(base64Input);
    if (!base64) {
        return { error: 'Image payload is empty.', status: 400 };
    }
    if (!/^[A-Za-z0-9+/]+=*$/.test(base64)) {
        return { error: 'Image payload is not valid base64.', status: 400 };
    }
    let buffer: Buffer;
    try {
        buffer = Buffer.from(base64, 'base64');
    } catch {
        return { error: 'Image payload could not be decoded.', status: 400 };
    }
    if (buffer.byteLength === 0) {
        return { error: 'Image payload is empty.', status: 400 };
    }
    if (buffer.byteLength > DOCUMENT_SCAN_MAX_IMAGE_BYTES) {
        return { error: `Image must be at most ${DOCUMENT_SCAN_MAX_IMAGE_BYTES} bytes.`, status: 413 };
    }
    return { buffer };
}

export type DocumentScanActor = {
    userId: string;
    tenantId: string;
};

export type DocumentScanGate =
    | { actor: DocumentScanActor; response: null }
    | { actor: null; response: Response };

function documentScanActorFromAccount(userId: string, account: LoadedAccount): DocumentScanActor | null {
    if (account.role === 'platform_super_admin') {
        return { userId, tenantId: account.tenant?.id ?? 'platform' };
    }
    if (!account.tenant) {
        return null;
    }
    return { userId, tenantId: account.tenant.id };
}

export async function resolveDocumentScanGate(request: Request): Promise<DocumentScanGate> {
    const env = getSupabaseEnv();
    if (!env) {
        return { actor: null, response: Response.json({ error: 'Document scan is not available yet.' }, { status: 503 }) };
    }

    const bearer = readBearerToken(request);

    try {
        if (bearer) {
            const supabase = createSupabaseJwtClient(env.url, env.anonKey, {
                global: { headers: { Authorization: `Bearer ${bearer}` } },
                auth: { persistSession: false, autoRefreshToken: false },
            });
            const verified = await supabase.auth.getUser(bearer);
            if (!verified.error && verified.data.user) {
                const account = await loadAccount(supabase, verified.data.user);
                const actor = documentScanActorFromAccount(verified.data.user.id, account);
                if (!actor) {
                    return { actor: null, response: Response.json({ error: 'No active workspace membership.' }, { status: 403 }) };
                }
                return { actor, response: null };
            }
        } else {
            const supabase = createClient();
            const verified = await supabase.auth.getUser();
            if (!verified.error && verified.data.user) {
                const account = await loadAccount(supabase, verified.data.user);
                const actor = documentScanActorFromAccount(verified.data.user.id, account);
                if (!actor) {
                    return { actor: null, response: Response.json({ error: 'No active workspace membership.' }, { status: 403 }) };
                }
                return { actor, response: null };
            }
        }
    } catch (error) {
        if (error instanceof SupabaseNotConfiguredError) {
            return { actor: null, response: Response.json({ error: 'Document scan is not available yet.' }, { status: 503 }) };
        }
        throw error;
    }

    return { actor: null, response: Response.json({ error: 'Sign in to continue.' }, { status: 401 }) };
}

export async function handleDocumentScanJsonRequest(input: {
    body: unknown;
    gate: DocumentScanGate;
}): Promise<Response> {
    if (input.gate.response) {
        return input.gate.response;
    }

    const parsedBody = documentScanRequestSchema.safeParse(input.body);
    if (!parsedBody.success) {
        const message = parsedBody.error.issues[0]?.message ?? 'Invalid document scan request.';
        return Response.json({ error: message }, { status: 400 });
    }

    const decoded = decodeDocumentScanImageBase64(parsedBody.data.imageBase64);
    if ('error' in decoded) {
        return Response.json({ error: decoded.error }, { status: decoded.status });
    }

    const cornersInput = parsedBody.data.corners ?? undefined;
    if (cornersInput !== undefined) {
        const cornerValidation = validatePerspectiveCorners(cornersInput);
        if (!cornerValidation.ok) {
            return Response.json({ error: cornerValidation.error }, { status: 400 });
        }
    }

    let enhanced;
    try {
        enhanced = await enhanceDocumentScan({
            imageBuffer: decoded.buffer,
            mode: parsedBody.data.mode as ScanMode,
            corners: cornersInput,
        });
    } catch (error) {
        if (cornersInput !== undefined && error instanceof Error && error.message.length > 0) {
            return Response.json({ error: error.message }, { status: 400 });
        }
        return Response.json({ error: 'Image could not be processed.' }, { status: 400 });
    }

    return Response.json(
        {
            enhancedBase64: enhanced.buffer.toString('base64'),
            mimeType: 'image/jpeg' as const,
            width: enhanced.width,
            height: enhanced.height,
            mode: enhanced.mode,
            cropped: enhanced.cropped,
        },
        { status: 200, headers: { 'cache-control': 'no-store' } },
    );
}