import { SessionStampError, stampSignInSession } from '@/lib/auth/active-session-server';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Called after email/password sign-in. The browser already holds the new
 * Supabase cookies. This stamps the single active nonce and revokes the
 * other refresh tokens.
 */
export async function POST() {
    try {
        await stampSignInSession(createClient());
        return Response.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
    } catch (error) {
        const status = error instanceof SessionStampError ? error.status : 500;
        return Response.json({ error: 'session_stamp_failed' }, { status, headers: { 'cache-control': 'no-store' } });
    }
}
