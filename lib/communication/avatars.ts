import { AVATAR_BUCKET } from '@/lib/account/settings';
import { resolveSenderAvatarUrl } from '@/lib/notifications/sender-avatar';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export type AvatarPerson = {
    userId: string;
    avatarPath: string | null | undefined;
};

/**
 * Short-lived URLs for profile photos already known to belong to these people.
 * A missing upload, a path outside that person's folder, or a missing service
 * role returns no URL so the screen can fall back without a stock photo.
 */
export async function signedAvatarUrls(people: AvatarPerson[]): Promise<Map<string, string>> {
    const urls = new Map<string, string>();
    const unique = new Map<string, AvatarPerson>();
    for (const person of people) {
        if (person.userId && !unique.has(person.userId)) {
            unique.set(person.userId, person);
        }
    }
    if (unique.size === 0) {
        return urls;
    }

    let service;
    try {
        service = createServiceRoleClient();
    } catch {
        return urls;
    }

    await Promise.all(
        Array.from(unique.values()).map(async (person) => {
            const url = await resolveSenderAvatarUrl(person.userId, person.avatarPath, async (avatarPath, expiresIn) => {
                const signed = await service.storage.from(AVATAR_BUCKET).createSignedUrl(avatarPath, expiresIn);
                return { signedUrl: signed.data?.signedUrl ?? null, error: signed.error };
            });
            if (url) {
                urls.set(person.userId, url);
            }
        }),
    );
    return urls;
}
