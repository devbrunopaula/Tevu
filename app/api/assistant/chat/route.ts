import { postAssistantChat } from '@/lib/assistant/chat';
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
    return postAssistantChat(request, userId);
}
