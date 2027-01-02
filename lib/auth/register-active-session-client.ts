/**
 * Registers this browser as the active session after Supabase auth cookies exist
 * (password sign-in, passkey, sign-up with immediate session, etc.). Must run
 * before navigating into protected routes so single-session middleware agrees.
 */
export async function registerActiveSessionFromBrowser(): Promise<boolean> {
    try {
        const response = await fetch('/api/auth/session', { method: 'POST', cache: 'no-store' });
        return response.ok;
    } catch {
        return false;
    }
}