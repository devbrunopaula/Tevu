import { cacheBustAvatarUrl } from '@/lib/account/avatar-sync';
import { isOwnAvatarPath, SIGNED_AVATAR_SECONDS } from '@/lib/account/settings';

export type SignedAvatarResult = {
    signedUrl?: string | null;
    error?: unknown;
};

/**
 * Short-lived URL for a message sender's private avatar.
 * The path must be that sender's own `{id}/avatar.{ext}` object.
 * A missing path, another folder, or a failed signature falls back to initials.
 */
export async function resolveSenderAvatarUrl(
    senderId: string,
    avatarPath: string | null | undefined,
    sign: (path: string, expiresIn: number) => Promise<SignedAvatarResult | null>,
): Promise<string | null> {
    const path = typeof avatarPath === 'string' ? avatarPath.trim() : '';
    if (!path || !isOwnAvatarPath(senderId, path)) {
        return null;
    }
    try {
        const signed = await sign(path, SIGNED_AVATAR_SECONDS);
        if (!signed || signed.error || !signed.signedUrl) {
            return null;
        }
        return cacheBustAvatarUrl(signed.signedUrl);
    } catch {
        return null;
    }
}
