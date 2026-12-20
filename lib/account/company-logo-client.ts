'use client';

import {
    COMPANY_LOGO_BUCKET,
    SIGNED_COMPANY_LOGO_SECONDS,
    isOwnCompanyLogoPath,
    validateCompanyLogoUpload,
} from '@/lib/account/company-settings';
import { contentTypeFromFileName } from '@/lib/account/settings';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';

type UploadResult = { ok: true; path: string; logoUrl: string } | { ok: false; error: string };

export async function uploadCompanyLogo(tenantId: string, file: File, previousPath: string | null): Promise<UploadResult> {
    const contentType = file.type || contentTypeFromFileName(file.name) || '';
    const parsed = validateCompanyLogoUpload({ tenantId, contentType, size: file.size });
    if (!parsed.ok) {
        return parsed;
    }
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
        return { ok: false, error: 'Storage is not configured.' };
    }

    const { error: uploadError } = await supabase.storage.from(COMPANY_LOGO_BUCKET).upload(parsed.value.path, file, {
        upsert: true,
        contentType: parsed.value.contentType,
        cacheControl: '0',
    });
    if (uploadError) {
        return { ok: false, error: 'Could not upload the logo.' };
    }

    const { error: updateError } = await supabase.from('tenant_truck_setup').update({ logo_path: parsed.value.path }).eq('tenant_id', tenantId);
    if (updateError) {
        return { ok: false, error: 'Could not save the logo.' };
    }

    if (previousPath && previousPath !== parsed.value.path && isOwnCompanyLogoPath(tenantId, previousPath)) {
        await supabase.storage.from(COMPANY_LOGO_BUCKET).remove([previousPath]);
    }

    const { data, error: signError } = await supabase.storage.from(COMPANY_LOGO_BUCKET).createSignedUrl(parsed.value.path, SIGNED_COMPANY_LOGO_SECONDS);
    if (signError || !data?.signedUrl) {
        return { ok: false, error: 'The logo was saved, but the preview could not be refreshed.' };
    }
    return { ok: true, path: parsed.value.path, logoUrl: data.signedUrl };
}