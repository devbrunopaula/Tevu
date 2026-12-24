import type { AppRole } from '@/lib/auth/access';
import type { PlanTier } from '@/lib/api/v1/types';
import {
    BRUNO_AUTH_REQUIRED,
    BRUNO_DAILY_LIMIT,
    BRUNO_DISABLED,
    BRUNO_PLAN_BLOCKED,
    BRUNO_RATE_LIMIT,
    BRUNO_SPEND_CAP,
    BRUNO_TRY_AGAIN,
    BRUNO_UNAVAILABLE,
} from '@/lib/assistant/copy';
import { answerNeedsFollowUp, estimateBrunoCostUsd, normalizeBrunoQuestion, planAllowsBruno } from '@/lib/assistant/config';
import { BRUNO_SYSTEM_PROMPT, buildBrunoSystemPrompt } from '@/lib/assistant/prompt';
import { consumeAssistantRateLimit } from '@/lib/assistant/rate-limit';
import { sanitizeAssistantText } from '@/lib/assistant/sanitize';
import { screenContextNote } from '@/lib/assistant/screen';
import type { BrunoStore } from '@/lib/assistant/store';
import { parseAssistantRequest, type AssistantMessage } from '@/lib/assistant/validate';

export const ASSISTANT_MODEL = 'grok-4-1-fast-non-reasoning';
export const ASSISTANT_TEMPERATURE = 0.3;
export const ASSISTANT_MAX_TOKENS = 600;
export const ASSISTANT_COMPLETIONS_URL = 'https://api.x.ai/v1/chat/completions';

export type AssistantActor = {
    userId: string;
    role: AppRole | null;
    tenantId: string | null;
};

export type AssistantDeps = {
    /** Pass null to simulate a missing key. Omit to read the server environment. */
    apiKey?: string | null;
    fetchImpl?: typeof fetch;
    now?: number;
    store?: BrunoStore | null;
    actor?: AssistantActor | null;
};

export function buildModelMessages(messages: AssistantMessage[], currentPath?: string, systemPrompt = BRUNO_SYSTEM_PROMPT) {
    const note = screenContextNote(currentPath);
    return [
        { role: 'system' as const, content: systemPrompt },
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

function readUsage(payload: unknown): { inputTokens: number; outputTokens: number } {
    if (!payload || typeof payload !== 'object') {
        return { inputTokens: 0, outputTokens: 0 };
    }
    const usage = (payload as { usage?: unknown }).usage;
    if (!usage || typeof usage !== 'object') {
        return { inputTokens: 0, outputTokens: 0 };
    }
    const record = usage as { prompt_tokens?: unknown; completion_tokens?: unknown; input_tokens?: unknown; output_tokens?: unknown };
    const inputTokens = Number(record.prompt_tokens ?? record.input_tokens ?? 0);
    const outputTokens = Number(record.completion_tokens ?? record.output_tokens ?? 0);
    return {
        inputTokens: Number.isFinite(inputTokens) ? Math.max(0, Math.round(inputTokens)) : 0,
        outputTokens: Number.isFinite(outputTokens) ? Math.max(0, Math.round(outputTokens)) : 0,
    };
}

function startOfUtcDay(now: number): string {
    const date = new Date(now);
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())).toISOString();
}

function startOfUtcMonth(now: number): string {
    const date = new Date(now);
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)).toISOString();
}

function lastUserQuestion(messages: AssistantMessage[]): string {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
        if (messages[index]?.role === 'user') {
            return messages[index]?.content ?? '';
        }
    }
    return '';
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

    const actor = deps.actor ?? { userId, role: null, tenantId: null };
    const store = deps.store === undefined ? null : deps.store;
    const question = lastUserQuestion(parsed.value.messages);
    const screenPath = parsed.value.currentPath ?? null;
    const screenContext = screenPath ?? '';
    const createdAt = new Date(now).toISOString();
    const isAdmin = actor.role === 'platform_super_admin';

    let systemPrompt = BRUNO_SYSTEM_PROMPT;
    let activeStore = store;
    if (store) {
        try {
            const settings = await store.getSettings();
            if (!settings.enabled && !isAdmin) {
                return json({ error: BRUNO_DISABLED }, 403);
            }
            const planTier: PlanTier | null = isAdmin ? 'enterprise' : await store.companyPlan(actor.tenantId);
            if (!planAllowsBruno(isAdmin ? 'enterprise' : planTier, settings.planLimits, isAdmin)) {
                return json({ error: BRUNO_PLAN_BLOCKED }, 403);
            }
            const askedToday = await store.countUserQuestionsSince(userId, startOfUtcDay(now));
            if (askedToday >= settings.planLimits.dailyQuestionsPerUser) {
                return json({ error: BRUNO_DAILY_LIMIT }, 429);
            }
            const spent = await store.sumCostSince(startOfUtcMonth(now));
            if (spent >= settings.monthlySpendCapUsd) {
                return json({ error: BRUNO_SPEND_CAP }, 429);
            }

            const normalized = normalizeBrunoQuestion(question);
            const cached = await store.findCache(normalized, screenContext);
            if (cached) {
                await store.bumpCache(cached.id);
                const answer = sanitizeAssistantText(cached.answer);
                const log = await store.logQuestion({
                    tenantId: actor.tenantId,
                    userId,
                    screenPath,
                    question,
                    answer,
                    helpful: null,
                    needsAnswer: answerNeedsFollowUp(answer),
                    resolved: false,
                    cacheHit: true,
                    inputTokens: 0,
                    outputTokens: 0,
                    estimatedCostUsd: 0,
                    createdAt,
                });
                return json({ message: { role: 'assistant', content: answer }, logId: log.id, cacheHit: true }, 200);
            }

            const articles = await store.publishedArticles();
            systemPrompt = buildBrunoSystemPrompt({
                personalityPrompt: settings.personalityPrompt,
                articles: articles.map((article) => ({ title: article.title, category: article.category, content: article.content })),
            });
        } catch {
            activeStore = null;
        }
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
                messages: buildModelMessages(parsed.value.messages, parsed.value.currentPath, systemPrompt),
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

    const usage = readUsage(payload);
    const estimatedCostUsd = estimateBrunoCostUsd(usage.inputTokens, usage.outputTokens);
    const needsAnswer = answerNeedsFollowUp(content);
    let logId: string | undefined;
    if (activeStore) {
        try {
            const log = await activeStore.logQuestion({
                tenantId: actor.tenantId,
                userId,
                screenPath,
                question,
                answer: content,
                helpful: null,
                needsAnswer,
                resolved: false,
                cacheHit: false,
                inputTokens: usage.inputTokens,
                outputTokens: usage.outputTokens,
                estimatedCostUsd,
                createdAt,
            });
            logId = log.id;
            if (!needsAnswer) {
                await activeStore.rememberAnswer(normalizeBrunoQuestion(question), screenContext, content);
            }
        } catch {
            // Reply still reaches the person if logging fails.
        }
    }

    return json({ message: { role: 'assistant', content }, ...(logId ? { logId, cacheHit: false } : {}) }, 200);
}
