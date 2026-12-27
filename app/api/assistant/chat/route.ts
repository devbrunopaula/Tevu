import { postAssistantChat } from '@/lib/assistant/chat';
import { supabaseBrunoStoreFromEnv } from '@/lib/assistant/store';
import { getAccessContext } from '@/lib/auth/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    let userId: string | null = null;
    let role = null;
    let tenantId: string | null = null;
    try {
        const access = await getAccessContext();
        userId = access.user?.id ?? null;
        role = access.role;
        tenantId = access.tenant?.id ?? null;
    } catch {
        userId = null;
    }
    return postAssistantChat(request, userId, {
        store: supabaseBrunoStoreFromEnv(),
        actor: userId ? { userId, role, tenantId } : null,
    });
}
