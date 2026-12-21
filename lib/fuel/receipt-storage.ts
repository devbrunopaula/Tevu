import { isUuid, isTenantStoragePath, SIGNED_URL_TTL_SECONDS } from '@/lib/loads/files';
import type { SupabaseClient } from '@supabase/supabase-js';

/** Private bucket. Object keys still start with `<tenant_id>/fuel-receipts/`. */
export const FUEL_RECEIPTS_BUCKET = 'fuel-receipts';

export function sanitizeFuelReceiptFileName(fileName: string): string {
    const base = fileName.split(/[/\\]/).pop() ?? '';
    const extMatch = base.match(/\.([A-Za-z0-9]{1,8})$/);
    const rawExt = (extMatch?.[1] ?? 'pdf').toLowerCase();
    const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
    const allowed = new Set(['pdf', 'jpg', 'png', 'webp']);
    const safeExt = allowed.has(ext) ? ext : 'pdf';
    const stem = base.replace(/\.[A-Za-z0-9]{1,8}$/, '');
    const cleaned = stem
        .normalize('NFKD')
        .replace(/[^A-Za-z0-9._-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^[-._]+|[-._]+$/g, '')
        .slice(0, 60);
    return `${cleaned || 'fuel-receipt'}.${safeExt}`;
}

export function buildFuelReceiptPath(tenantId: string, fileName: string, id = crypto.randomUUID()): string {
    if (!isUuid(tenantId)) {
        throw new Error('Invalid tenant id');
    }
    if (!isUuid(id)) {
        throw new Error('Invalid document id');
    }
    return `${tenantId}/fuel-receipts/${id}-${sanitizeFuelReceiptFileName(fileName)}`;
}

export function isFuelReceiptStoragePath(tenantId: string, storagePath: string): boolean {
    return isTenantStoragePath(tenantId, storagePath) && storagePath.startsWith(`${tenantId}/fuel-receipts/`);
}

/**
 * Short-lived signed URL for a tenant-scoped receipt object.
 * Returns null for any path outside that tenant. Never builds a public URL.
 */
export async function createFuelReceiptSignedUrl(client: SupabaseClient, tenantId: string, storagePath: string): Promise<string | null> {
    if (!isFuelReceiptStoragePath(tenantId, storagePath)) {
        return null;
    }
    const signed = await client.storage.from(FUEL_RECEIPTS_BUCKET).createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);
    if (signed.error || !signed.data?.signedUrl) {
        return null;
    }
    return signed.data.signedUrl;
}
