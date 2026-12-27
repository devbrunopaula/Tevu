/**
 * Uses a profile read that was started beside session verification only when
 * the Auth server confirms that same user. A missing or different user never
 * adopts the hinted profile.
 */
export async function resolveVerifiedAccount<T>(verifiedUserId: string | null, hintedUserId: string | null, hinted: Promise<T> | null, load: () => Promise<T>): Promise<T | null> {
    if (!verifiedUserId) {
        if (hinted) {
            void hinted.catch(() => undefined);
        }
        return null;
    }
    if (hinted && hintedUserId === verifiedUserId) {
        try {
            return await hinted;
        } catch {
            return load();
        }
    }
    if (hinted) {
        void hinted.catch(() => undefined);
    }
    return load();
}
