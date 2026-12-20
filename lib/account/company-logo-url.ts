import { cacheBustAvatarUrl } from '@/lib/account/avatar-sync';
import { COMPANY_LOGO_BUCKET, isOwnCompanyLogoPath, SIGNED_COMPANY_LOGO_SECONDS } from '@/lib/account/company-settings';
import { createClient } from '@/lib/supabase/server';
import { cache } from '@/lib/react-cache';

async function signedCompanyLogoUrlUncached(tenantId: string, logoPath: string | null | undefined): Promise<string | null> {
    if (!isOwnCompanyLogoPath(tenantId, logoPath)) {
        return null;
    }
    try {
        const supabase = createClient();
        const { data, error } = await supabase.storage.from(COMPANY_LOGO_BUCKET).createSignedUrl(logoPath, SIGNED_COMPANY_LOGO_SECONDS);
        if (error || !data?.signedUrl) {
            return null;
        }
        return cacheBustAvatarUrl(data.signedUrl);
    } catch {
        return null;
    }
}

export const signedCompanyLogoUrl = cache(signedCompanyLogoUrlUncached);