import { cacheBustAvatarUrl } from '@/lib/account/avatar-sync';
import { AVATAR_BUCKET, isOwnAvatarPath, SIGNED_AVATAR_SECONDS } from '@/lib/account/settings';
import { createClient } from '@/lib/supabase/server';
import { cache } from '@/lib/react-cache';

/**
 * Short-lived URL for the signed-in user's own avatar object.
 * A path that is not `{userId}/avatar.{ext}` is never signed.
 */
async function signedAvatarUrlUncached(userId: string, avatarPath: string | null | undefined): Promise<string | null> {
    if (!isOwnAvatarPath(userId, avatarPath)) {
        return null;
    }
    try {
        const supabase = createClient();
        const { data, error } = await supabase.storage.from(AVATAR_BUCKET).createSignedUrl(avatarPath, SIGNED_AVATAR_SECONDS);
        if (error || !data?.signedUrl) {
            return null;
        }
        return cacheBustAvatarUrl(data.signedUrl);
    } catch {
        return null;
    }
}

export const signedAvatarUrl = cache(signedAvatarUrlUncached);
