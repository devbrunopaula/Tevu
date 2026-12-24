import { postAssistantFeedback } from '@/lib/assistant/feedback';
import { supabaseBrunoStoreFromEnv } from '@/lib/assistant/store';
import { getAccessContext } from '@/lib/auth/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    let userId: string | null = null;
    try {
        const access = await getAccessContext();
        userId = access.user?.id ?? null;
    } catch {
        userId = null;
    }
    return postAssistantFeedback(request, userId, supabaseBrunoStoreFromEnv());
}
