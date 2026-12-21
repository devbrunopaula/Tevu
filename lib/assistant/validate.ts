import { normalizeAssistantPath } from '@/lib/assistant/screen';

export type AssistantRole = 'user' | 'assistant';

export type AssistantMessage = {
    role: AssistantRole;
    content: string;
};

export type ParsedAssistantRequest = {
    messages: AssistantMessage[];
    currentPath?: string;
};

const MAX_INCOMING = 40;
const MAX_HISTORY = 10;
const MAX_USER_CHARS = 1000;
const MAX_ASSISTANT_CHARS = 8000;

export function parseAssistantRequest(body: unknown): { ok: true; value: ParsedAssistantRequest } | { ok: false; status: number; error: string } {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { ok: false, status: 400, error: 'Send a question for Bruno.' };
    }
    const record = body as { messages?: unknown; currentPath?: unknown };
    if (!Array.isArray(record.messages)) {
        return { ok: false, status: 400, error: 'Send a question for Bruno.' };
    }
    if (record.messages.length === 0) {
        return { ok: false, status: 400, error: 'Send a question for Bruno.' };
    }
    if (record.messages.length > MAX_INCOMING) {
        return { ok: false, status: 400, error: 'Send a shorter conversation.' };
    }

    const messages: AssistantMessage[] = [];
    for (const item of record.messages) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
            return { ok: false, status: 400, error: 'Send a question for Bruno.' };
        }
        const role = (item as { role?: unknown }).role;
        const content = (item as { content?: unknown }).content;
        if (role !== 'user' && role !== 'assistant') {
            return { ok: false, status: 400, error: 'Send a question for Bruno.' };
        }
        if (typeof content !== 'string') {
            return { ok: false, status: 400, error: 'Send a question for Bruno.' };
        }
        const trimmed = content.trim();
        if (!trimmed) {
            return { ok: false, status: 400, error: 'Send a question for Bruno.' };
        }
        if (role === 'user' && trimmed.length > MAX_USER_CHARS) {
            return { ok: false, status: 400, error: 'Keep each question under 1,000 characters.' };
        }
        if (role === 'assistant' && trimmed.length > MAX_ASSISTANT_CHARS) {
            return { ok: false, status: 400, error: 'Send a shorter conversation.' };
        }
        messages.push({ role, content: trimmed });
    }

    const history = messages.slice(-MAX_HISTORY);
    if (!history.some((message) => message.role === 'user')) {
        return { ok: false, status: 400, error: 'Send a question for Bruno.' };
    }

    let currentPath: string | undefined;
    if (record.currentPath != null) {
        if (typeof record.currentPath !== 'string') {
            return { ok: false, status: 400, error: 'Choose a Tevu screen.' };
        }
        const normalized = normalizeAssistantPath(record.currentPath);
        if (!normalized) {
            return { ok: false, status: 400, error: 'Choose a Tevu screen.' };
        }
        currentPath = normalized;
    }

    return { ok: true, value: { messages: history, currentPath } };
}
