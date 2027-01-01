import { cookies } from 'next/headers';
import { ACTIVE_SESSION_COOKIE, isSingleSessionDisabled, nonceMatches, readNonce } from '@/lib/auth/active-session';
import type { createClient } from '@/lib/supabase/server';

export async function activeSessionAllows(supabase: ReturnType<typeof createClient>, userId: string): Promise<boolean> {
    if (isSingleSessionDisabled()) {
        return true;
    }
    const cookieNonce = readNonce(cookies().get(ACTIVE_SESSION_COOKIE)?.value);
    if (!cookieNonce) {
        return false;
    }
    const stored = await supabase.from('user_active_sessions').select('session_nonce').eq('user_id', userId).maybeSingle();
    if (stored.error) {
        return false;
    }
    if (!stored.data) {
        return true;
    }
    const nonce = readNonce((stored.data as { session_nonce?: string | null }).session_nonce);
    return nonce !== null && nonceMatches(nonce, cookieNonce);
}