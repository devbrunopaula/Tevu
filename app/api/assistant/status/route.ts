import { readBrunoStatus } from '@/lib/assistant/status';
import { supabaseBrunoStoreFromEnv } from '@/lib/assistant/store';
import { getAccessContext } from '@/lib/auth/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
    let role = null;
    let tenantId: string | null = null;
    try {
        const access = await getAccessContext();
        if (!access.user) {
            return Response.json({ error: 'Authentication required.' }, { status: 401, headers: { 'cache-control': 'no-store' } });
        }
        role = access.role;
        tenantId = access.tenant?.id ?? null;
    } catch {
        return Response.json({ error: 'Authentication required.' }, { status: 401, headers: { 'cache-control': 'no-store' } });
    }
    const status = await readBrunoStatus(supabaseBrunoStoreFromEnv(), { role, tenantId });
    return Response.json(status, { headers: { 'cache-control': 'no-store' } });
}
