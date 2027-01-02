import { isUuid, LOAD_DOCUMENTS_BUCKET } from '@/lib/loads/files';
import type { SupabaseClient } from '@supabase/supabase-js';

export function contactAttachmentPrefix(tenantId: string, contactId: string): string {
    if (!isUuid(tenantId) || !isUuid(contactId)) {
        throw new Error('Invalid contact storage path.');
    }
    return `${tenantId}/contacts/${contactId}`;
}

export async function deleteContactAttachments(supabase: SupabaseClient, tenantId: string, contactId: string): Promise<void> {
    const prefix = contactAttachmentPrefix(tenantId, contactId);
    const { data, error } = await supabase.storage.from(LOAD_DOCUMENTS_BUCKET).list(prefix, { limit: 200 });
    if (error || !data?.length) {
        return;
    }
    const paths = data.filter((row) => row.name).map((row) => `${prefix}/${row.name}`);
    if (paths.length === 0) {
        return;
    }
    await supabase.storage.from(LOAD_DOCUMENTS_BUCKET).remove(paths);
}