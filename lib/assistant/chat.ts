import { BRUNO_AUTH_REQUIRED, BRUNO_RATE_LIMIT, BRUNO_TRY_AGAIN, BRUNO_UNAVAILABLE } from '@/lib/assistant/copy';
import { BRUNO_SYSTEM_PROMPT } from '@/lib/assistant/prompt';
import { consumeAssistantRateLimit } from '@/lib/assistant/rate-limit';
import { sanitizeAssistantText } from '@/lib/assistant/sanitize';
import { screenContextNote } from '@/lib/assistant/screen';
import { parseAssistantRequest, type AssistantMessage } from '@/lib/assistant/validate';

export const ASSISTANT_MODEL = 'grok-4-1-fast-non-reasoning';
export const ASSISTANT_TEMPERATURE = 0.3;
export const ASSISTANT_MAX_TOKENS = 600;
export const ASSISTANT_COMPLETIONS_URL = 'https://api.x.ai/v1/chat/completions';

export type AssistantDeps = {
    /** Pass null to simulate a missing key. Omit to read the server environment. */
    apiKey?: string | null;
    fetchImpl?: typeof fetch;
    now?: number;
};

export function buildModelMessages(messages: AssistantMessage[], currentPath?: string) {
    const note = screenContextNote(currentPath);
    return [
        { role: 'system' as const, content: BRUNO_SYSTEM_PROMPT },
        ...(note ? [{ role: 'system' as const, content: note }] : []),
        ...messages,
    ];
}

function json(body: unknown, status: number) {
    return Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
}

function readCompletion(payload: unknown): string {
    if (!payload || typeof payload !== 'object') {
        return '';
    }
    const choices = (payload as { choices?: unknown }).choices;
    if (!Array.isArray(choices) || !choices[0] || typeof choices[0] !== 'object') {
        return '';
    }
    const message = (choices[0] as { message?: unknown }).message;
    if (!message || typeof message !== 'object') {
        return '';
    }
    const content = (message as { content?: unknown }).content;
    return typeof content === 'string' ? content : '';
}

export async function postAssistantChat(request: Request, userId: string | null, deps: AssistantDeps = {}): Promise<Response> {
    if (!userId) {
        return json({ error: BRUNO_AUTH_REQUIRED }, 401);
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return json({ error: 'Send a question for Bruno.' }, 400);
    }

    const parsed = parseAssistantRequest(body);
    if (!parsed.ok) {
        return json({ error: parsed.error }, parsed.status);
    }

    const now = deps.now ?? Date.now();
    if (!consumeAssistantRateLimit(userId, now)) {
        return json({ error: BRUNO_RATE_LIMIT }, 429);
    }

    const apiKey = deps.apiKey === undefined ? process.env.XAI_API_KEY?.trim() || null : deps.apiKey;
    if (!apiKey) {
        return json({ error: BRUNO_UNAVAILABLE }, 503);
    }

    const fetchImpl = deps.fetchImpl ?? fetch;
    let upstream: Response;
    try {
        upstream = await fetchImpl(ASSISTANT_COMPLETIONS_URL, {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
                model: ASSISTANT_MODEL,
                temperature: ASSISTANT_TEMPERATURE,
                max_tokens: ASSISTANT_MAX_TOKENS,
                messages: buildModelMessages(parsed.value.messages, parsed.value.currentPath),
            }),
            signal: AbortSignal.timeout(25_000),
        });
    } catch {
        return json({ error: BRUNO_TRY_AGAIN }, 502);
    }

    if (!upstream.ok) {
        return json({ error: BRUNO_TRY_AGAIN }, 502);
    }

    let payload: unknown;
    try {
        payload = await upstream.json();
    } catch {
        return json({ error: BRUNO_TRY_AGAIN }, 502);
    }

    const content = sanitizeAssistantText(readCompletion(payload));
    if (!content) {
        return json({ error: BRUNO_TRY_AGAIN }, 502);
    }

    return json({ message: { role: 'assistant', content } }, 200);
}
