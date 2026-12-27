import { authorizeBrunoAdmin, mutateBrunoAdmin, parseBrunoAdminAction, readBrunoAdmin } from '@/lib/assistant/admin';
import { apiError } from '@/lib/api/v1/errors';
import { getAccessContext } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { SupabaseBrunoStore } from '@/lib/assistant/store';

export const dynamic = 'force-dynamic';

function store() {
    return new SupabaseBrunoStore(createClient());
}

export async function GET() {
    const access = await getAccessContext();
    const denied = authorizeBrunoAdmin(access.role, access.user?.id ?? null);
    if (denied) {
        return denied;
    }
    try {
        const data = await readBrunoAdmin(store());
        return Response.json({ data }, { headers: { 'cache-control': 'no-store' } });
    } catch {
        return apiError(503, 'unavailable', 'Bruno controls are not available yet.');
    }
}

export async function POST(request: Request) {
    const access = await getAccessContext();
    const denied = authorizeBrunoAdmin(access.role, access.user?.id ?? null);
    if (denied) {
        return denied;
    }
    const body = await request.json().catch(() => null);
    const parsed = parseBrunoAdminAction(body);
    if (!parsed.ok) {
        return apiError(400, 'invalid_request', parsed.error);
    }
    try {
        const data = await mutateBrunoAdmin(store(), parsed.value, access.user?.id ?? null);
        return Response.json({ data }, { headers: { 'cache-control': 'no-store' } });
    } catch {
        return apiError(503, 'unavailable', 'The change could not be saved.');
    }
}
