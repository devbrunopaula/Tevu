import { BRUNO_AUTH_REQUIRED, BRUNO_TRY_AGAIN } from '@/lib/assistant/copy';
import type { BrunoStore } from '@/lib/assistant/store';

function json(body: unknown, status: number) {
    return Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
}

export async function postAssistantFeedback(request: Request, userId: string | null, store: BrunoStore | null): Promise<Response> {
    if (!userId) {
        return json({ error: BRUNO_AUTH_REQUIRED }, 401);
    }
    if (!store) {
        return json({ ok: true }, 200);
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return json({ error: 'Choose helpful or not helpful.' }, 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return json({ error: 'Choose helpful or not helpful.' }, 400);
    }
    const record = body as { logId?: unknown; helpful?: unknown };
    if (typeof record.logId !== 'string' || !record.logId.trim()) {
        return json({ error: 'Choose helpful or not helpful.' }, 400);
    }
    if (typeof record.helpful !== 'boolean') {
        return json({ error: 'Choose helpful or not helpful.' }, 400);
    }

    try {
        const result = await store.setFeedback(record.logId.trim(), userId, record.helpful);
        if (!result.ok) {
            return json({ error: 'That answer could not be rated.' }, 404);
        }
        return json({ ok: true }, 200);
    } catch {
        return json({ error: BRUNO_TRY_AGAIN }, 502);
    }
}
