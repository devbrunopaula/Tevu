import { isTenantStoragePath, isUuid, SIGNED_URL_TTL_SECONDS } from '@/lib/loads/files';
import type { SupabaseClient } from '@supabase/supabase-js';

export const EQUIPMENT_INVOICES_BUCKET = 'equipment-invoices';
export const MAX_INVOICE_BYTES = 10 * 1024 * 1024;
export const INVOICE_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const;

export function sanitizeInvoiceFileName(fileName: string): string {
    const base = fileName.split(/[/\\]/).pop() ?? '';
    const extMatch = base.match(/\.([A-Za-z0-9]{1,8})$/);
    const rawExt = (extMatch?.[1] ?? 'pdf').toLowerCase();
    const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
    const allowed = new Set(['pdf', 'jpg', 'png']);
    const safeExt = allowed.has(ext) ? ext : 'pdf';
    const stem = base.replace(/\.[A-Za-z0-9]{1,8}$/, '');
    const cleaned = stem
        .normalize('NFKD')
        .replace(/[^A-Za-z0-9._-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^[-._]+|[-._]+$/g, '')
        .slice(0, 60);
    return `${cleaned || 'invoice'}.${safeExt}`;
}

export function mimeFromFileName(fileName: string): (typeof INVOICE_MIME_TYPES)[number] {
    const lower = fileName.toLowerCase();
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    return 'application/pdf';
}

export function isAllowedInvoiceMime(mime: string): mime is (typeof INVOICE_MIME_TYPES)[number] {
    return (INVOICE_MIME_TYPES as readonly string[]).includes(mime);
}

export function buildEquipmentInvoicePath(tenantId: string, fileName: string, id = crypto.randomUUID()): string {
    if (!isUuid(tenantId)) {
        throw new Error('Invalid tenant id');
    }
    if (!isUuid(id)) {
        throw new Error('Invalid document id');
    }
    return `${tenantId}/equipment/${id}-${sanitizeInvoiceFileName(fileName)}`;
}

export function isEquipmentInvoicePath(tenantId: string, storagePath: string): boolean {
    return isTenantStoragePath(tenantId, storagePath) && storagePath.startsWith(`${tenantId}/equipment/`);
}

export async function createEquipmentInvoiceSignedUrl(client: SupabaseClient, tenantId: string, storagePath: string): Promise<string | null> {
    if (!isEquipmentInvoicePath(tenantId, storagePath)) {
        return null;
    }
    const signed = await client.storage.from(EQUIPMENT_INVOICES_BUCKET).createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);
    if (signed.error || !signed.data?.signedUrl) {
        return null;
    }
    return signed.data.signedUrl;
}
