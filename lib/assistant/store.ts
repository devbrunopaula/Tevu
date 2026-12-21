import type { PlanTier } from '@/lib/api/v1/types';
import { defaultBrunoSettings, parsePlanLimits, parseStarterChips, type BrunoPlanLimits } from '@/lib/assistant/config';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import type { SupabaseClient } from '@supabase/supabase-js';

export type BrunoSettingsRecord = {
    enabled: boolean;
    greeting: string;
    personalityPrompt: string;
    monthlySpendCapUsd: number;
    planLimits: BrunoPlanLimits;
    starterChips: string[];
    updatedAt: string | null;
};

export type BrunoArticleRecord = {
    id: string;
    title: string;
    category: string;
    content: string;
    attachmentName: string | null;
    status: 'published' | 'draft';
    updatedAt: string;
};

export type BrunoQuestionInsert = {
    tenantId: string | null;
    userId: string;
    screenPath: string | null;
    question: string;
    answer: string;
    helpful: boolean | null;
    needsAnswer: boolean;
    resolved: boolean;
    cacheHit: boolean;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
    createdAt: string;
};

export type BrunoKpis = {
    questions30d: number;
    questionsDeltaPct: number | null;
    cacheHitRate: number;
    cacheSavingsUsd: number;
    helpfulRate: number | null;
    spend30dUsd: number;
};

export type BrunoGap = {
    question: string;
    askedCount: number;
    feedback: 'not_helpful' | 'low_confidence';
    latestLogId: string;
};

export type BrunoStore = {
    getSettings(): Promise<BrunoSettingsRecord>;
    saveSettings(patch: Partial<BrunoSettingsRecord>, updatedBy: string | null): Promise<BrunoSettingsRecord>;
    listArticles(): Promise<BrunoArticleRecord[]>;
    publishedArticles(): Promise<BrunoArticleRecord[]>;
    upsertArticle(
        input: {
            id?: string;
            title: string;
            category: string;
            content: string;
            attachmentName?: string | null;
            status: 'published' | 'draft';
        },
        updatedBy: string | null,
    ): Promise<BrunoArticleRecord>;
    setArticlePublished(id: string, published: boolean, updatedBy: string | null): Promise<BrunoArticleRecord | null>;
    findCache(normalizedQuestion: string, screenContext: string): Promise<{ id: string; answer: string } | null>;
    rememberAnswer(normalizedQuestion: string, screenContext: string, answer: string): Promise<void>;
    bumpCache(id: string): Promise<void>;
    logQuestion(input: BrunoQuestionInsert): Promise<{ id: string }>;
    setFeedback(logId: string, userId: string, helpful: boolean): Promise<{ ok: boolean }>;
    countUserQuestionsSince(userId: string, sinceIso: string): Promise<number>;
    sumCostSince(sinceIso: string): Promise<number>;
    kpis(now: Date): Promise<BrunoKpis>;
    unanswered(): Promise<BrunoGap[]>;
    resolveQuestion(question: string): Promise<void>;
    companyPlan(tenantId: string | null): Promise<PlanTier | null>;
};

type SettingsRow = {
    enabled: boolean;
    greeting: string;
    personality_prompt: string;
    monthly_spend_cap_usd: number | string;
    plan_limits: unknown;
    starter_chips: unknown;
    updated_at: string | null;
};

type ArticleRow = {
    id: string;
    title: string;
    category: string;
    content: string;
    attachment_name: string | null;
    status: 'published' | 'draft';
    updated_at: string;
};

type LogRow = {
    id: string;
    question: string;
    helpful: boolean | null;
    needs_answer: boolean;
    resolved: boolean;
    cache_hit: boolean;
    estimated_cost_usd: number | string;
    created_at: string;
};

function mapSettings(row: SettingsRow | null): BrunoSettingsRecord {
    const fallback = defaultBrunoSettings();
    if (!row) {
        return { ...fallback, updatedAt: null };
    }
    return {
        enabled: row.enabled === true,
        greeting: typeof row.greeting === 'string' && row.greeting.trim() ? row.greeting : fallback.greeting,
        personalityPrompt: typeof row.personality_prompt === 'string' ? row.personality_prompt : fallback.personalityPrompt,
        monthlySpendCapUsd: Number(row.monthly_spend_cap_usd) || fallback.monthlySpendCapUsd,
        planLimits: parsePlanLimits(row.plan_limits),
        starterChips: parseStarterChips(row.starter_chips),
        updatedAt: row.updated_at,
    };
}

function mapArticle(row: ArticleRow): BrunoArticleRecord {
    return {
        id: row.id,
        title: row.title,
        category: row.category,
        content: row.content,
        attachmentName: row.attachment_name,
        status: row.status,
        updatedAt: row.updated_at,
    };
}

export function tryCreateServiceRoleClient(): SupabaseClient | null {
    try {
        return createServiceRoleClient();
    } catch {
        return null;
    }
}

export class SupabaseBrunoStore implements BrunoStore {
    constructor(private readonly client: SupabaseClient) {}

    async getSettings(): Promise<BrunoSettingsRecord> {
        const { data, error } = await this.client.from('bruno_settings').select('enabled, greeting, personality_prompt, monthly_spend_cap_usd, plan_limits, starter_chips, updated_at').eq('id', true).maybeSingle();
        if (error) {
            throw error;
        }
        return mapSettings((data as SettingsRow | null) ?? null);
    }

    async saveSettings(patch: Partial<BrunoSettingsRecord>, updatedBy: string | null): Promise<BrunoSettingsRecord> {
        const current = await this.getSettings();
        const next = {
            enabled: patch.enabled ?? current.enabled,
            greeting: patch.greeting ?? current.greeting,
            personality_prompt: patch.personalityPrompt ?? current.personalityPrompt,
            monthly_spend_cap_usd: patch.monthlySpendCapUsd ?? current.monthlySpendCapUsd,
            plan_limits: patch.planLimits ?? current.planLimits,
            starter_chips: patch.starterChips ?? current.starterChips,
            updated_by: updatedBy,
        };
        const { data, error } = await this.client
            .from('bruno_settings')
            .update(next)
            .eq('id', true)
            .select('enabled, greeting, personality_prompt, monthly_spend_cap_usd, plan_limits, starter_chips, updated_at')
            .maybeSingle();
        if (error) {
            throw error;
        }
        return mapSettings((data as SettingsRow | null) ?? null);
    }

    async listArticles(): Promise<BrunoArticleRecord[]> {
        const { data, error } = await this.client.from('bruno_knowledge_articles').select('id, title, category, content, attachment_name, status, updated_at').order('updated_at', { ascending: false });
        if (error) {
            throw error;
        }
        return ((data as ArticleRow[] | null) ?? []).map(mapArticle);
    }

    async publishedArticles(): Promise<BrunoArticleRecord[]> {
        const { data, error } = await this.client
            .from('bruno_knowledge_articles')
            .select('id, title, category, content, attachment_name, status, updated_at')
            .eq('status', 'published')
            .order('updated_at', { ascending: false });
        if (error) {
            throw error;
        }
        return ((data as ArticleRow[] | null) ?? []).map(mapArticle);
    }

    async upsertArticle(
        input: { id?: string; title: string; category: string; content: string; attachmentName?: string | null; status: 'published' | 'draft' },
        updatedBy: string | null,
    ): Promise<BrunoArticleRecord> {
        const row = {
            title: input.title.trim(),
            category: input.category.trim(),
            content: input.content.trim(),
            attachment_name: input.attachmentName?.trim() || null,
            status: input.status,
            updated_by: updatedBy,
        };
        const query = input.id
            ? this.client.from('bruno_knowledge_articles').update(row).eq('id', input.id)
            : this.client.from('bruno_knowledge_articles').insert(row);
        const { data, error } = await query.select('id, title, category, content, attachment_name, status, updated_at').maybeSingle();
        if (error || !data) {
            throw error ?? new Error('Could not save the article.');
        }
        return mapArticle(data as ArticleRow);
    }

    async setArticlePublished(id: string, published: boolean, updatedBy: string | null): Promise<BrunoArticleRecord | null> {
        const { data, error } = await this.client
            .from('bruno_knowledge_articles')
            .update({ status: published ? 'published' : 'draft', updated_by: updatedBy })
            .eq('id', id)
            .select('id, title, category, content, attachment_name, status, updated_at')
            .maybeSingle();
        if (error) {
            throw error;
        }
        return data ? mapArticle(data as ArticleRow) : null;
    }

    async findCache(normalizedQuestion: string, screenContext: string): Promise<{ id: string; answer: string } | null> {
        const exact = await this.client.from('bruno_answer_cache').select('id, answer').eq('normalized_question', normalizedQuestion).eq('screen_context', screenContext).maybeSingle();
        if (exact.data) {
            return { id: (exact.data as { id: string; answer: string }).id, answer: (exact.data as { id: string; answer: string }).answer };
        }
        if (screenContext) {
            const fallback = await this.client.from('bruno_answer_cache').select('id, answer').eq('normalized_question', normalizedQuestion).eq('screen_context', '').maybeSingle();
            if (fallback.data) {
                return { id: (fallback.data as { id: string; answer: string }).id, answer: (fallback.data as { id: string; answer: string }).answer };
            }
        }
        return null;
    }

    async rememberAnswer(normalizedQuestion: string, screenContext: string, answer: string): Promise<void> {
        const { error } = await this.client.from('bruno_answer_cache').upsert(
            { normalized_question: normalizedQuestion, screen_context: screenContext, answer, hit_count: 0 },
            { onConflict: 'normalized_question,screen_context' },
        );
        if (error) {
            throw error;
        }
    }

    async bumpCache(id: string): Promise<void> {
        const { data } = await this.client.from('bruno_answer_cache').select('hit_count').eq('id', id).maybeSingle();
        const hits = Number((data as { hit_count?: number } | null)?.hit_count ?? 0) + 1;
        await this.client.from('bruno_answer_cache').update({ hit_count: hits }).eq('id', id);
    }

    async logQuestion(input: BrunoQuestionInsert): Promise<{ id: string }> {
        const { data, error } = await this.client
            .from('bruno_question_logs')
            .insert({
                tenant_id: input.tenantId,
                user_id: input.userId,
                screen_path: input.screenPath,
                question: input.question,
                answer: input.answer,
                helpful: input.helpful,
                needs_answer: input.needsAnswer,
                resolved: input.resolved,
                cache_hit: input.cacheHit,
                input_tokens: input.inputTokens,
                output_tokens: input.outputTokens,
                estimated_cost_usd: input.estimatedCostUsd,
                created_at: input.createdAt,
            })
            .select('id')
            .maybeSingle();
        if (error || !data) {
            throw error ?? new Error('Could not save the question.');
        }
        return { id: (data as { id: string }).id };
    }

    async setFeedback(logId: string, userId: string, helpful: boolean): Promise<{ ok: boolean }> {
        const { data, error } = await this.client
            .from('bruno_question_logs')
            .update({ helpful, needs_answer: helpful ? false : true })
            .eq('id', logId)
            .eq('user_id', userId)
            .select('id')
            .maybeSingle();
        if (error) {
            throw error;
        }
        return { ok: Boolean(data) };
    }

    async countUserQuestionsSince(userId: string, sinceIso: string): Promise<number> {
        const { count, error } = await this.client.from('bruno_question_logs').select('id', { count: 'exact', head: true }).eq('user_id', userId).gte('created_at', sinceIso);
        if (error) {
            throw error;
        }
        return count ?? 0;
    }

    async sumCostSince(sinceIso: string): Promise<number> {
        const { data, error } = await this.client.from('bruno_question_logs').select('estimated_cost_usd').gte('created_at', sinceIso);
        if (error) {
            throw error;
        }
        return ((data as Array<{ estimated_cost_usd: number | string }> | null) ?? []).reduce((sum, row) => sum + Number(row.estimated_cost_usd || 0), 0);
    }

    async kpis(now: Date): Promise<BrunoKpis> {
        const end = now.getTime();
        const start30 = new Date(end - 30 * 24 * 60 * 60 * 1000).toISOString();
        const start60 = new Date(end - 60 * 24 * 60 * 60 * 1000).toISOString();
        const { data, error } = await this.client
            .from('bruno_question_logs')
            .select('helpful, cache_hit, estimated_cost_usd, created_at')
            .gte('created_at', start60);
        if (error) {
            throw error;
        }
        return kpisFromLogs(((data as LogRow[] | null) ?? []).map((row) => ({ ...row, estimated_cost_usd: Number(row.estimated_cost_usd) })), now, start30, start60);
    }

    async unanswered(): Promise<BrunoGap[]> {
        const { data, error } = await this.client
            .from('bruno_question_logs')
            .select('id, question, helpful, needs_answer, resolved, created_at')
            .eq('needs_answer', true)
            .eq('resolved', false)
            .order('created_at', { ascending: false })
            .limit(200);
        if (error) {
            throw error;
        }
        return gapsFromLogs((data as LogRow[] | null) ?? []);
    }

    async resolveQuestion(question: string): Promise<void> {
        const { error } = await this.client.from('bruno_question_logs').update({ resolved: true, needs_answer: false }).eq('question', question).eq('resolved', false);
        if (error) {
            throw error;
        }
    }

    async companyPlan(tenantId: string | null): Promise<PlanTier | null> {
        if (!tenantId) {
            return null;
        }
        const { data } = await this.client.from('tenants').select('plan_tier').eq('id', tenantId).maybeSingle();
        const tier = (data as { plan_tier?: string } | null)?.plan_tier;
        return tier === 'solo' || tier === 'fleet' || tier === 'enterprise' ? tier : null;
    }
}

export function kpisFromLogs(
    rows: Array<{ helpful: boolean | null; cache_hit: boolean; estimated_cost_usd: number; created_at: string }>,
    now: Date,
    start30: string,
    start60: string,
): BrunoKpis {
    const recent = rows.filter((row) => row.created_at >= start30);
    const previous = rows.filter((row) => row.created_at >= start60 && row.created_at < start30);
    const questions30d = recent.length;
    const previousCount = previous.length;
    const questionsDeltaPct = previousCount === 0 ? (questions30d > 0 ? 100 : null) : Math.round(((questions30d - previousCount) / previousCount) * 100);
    const cacheHits = recent.filter((row) => row.cache_hit).length;
    const paid = recent.filter((row) => !row.cache_hit);
    const avgPaid = paid.length ? paid.reduce((sum, row) => sum + row.estimated_cost_usd, 0) / paid.length : 0;
    const rated = recent.filter((row) => row.helpful === true || row.helpful === false);
    const helpful = rated.filter((row) => row.helpful === true).length;
    return {
        questions30d,
        questionsDeltaPct,
        cacheHitRate: questions30d === 0 ? 0 : (cacheHits / questions30d) * 100,
        cacheSavingsUsd: cacheHits * avgPaid,
        helpfulRate: rated.length === 0 ? null : (helpful / rated.length) * 100,
        spend30dUsd: recent.reduce((sum, row) => sum + row.estimated_cost_usd, 0),
    };
}

export function gapsFromLogs(rows: Array<{ id: string; question: string; helpful: boolean | null; needs_answer: boolean; resolved: boolean }>): BrunoGap[] {
    const groups = new Map<string, BrunoGap>();
    for (const row of rows) {
        if (!row.needs_answer || row.resolved) {
            continue;
        }
        const current = groups.get(row.question);
        if (current) {
            current.askedCount += 1;
            if (row.helpful === false) {
                current.feedback = 'not_helpful';
            }
            continue;
        }
        groups.set(row.question, {
            question: row.question,
            askedCount: 1,
            feedback: row.helpful === false ? 'not_helpful' : 'low_confidence',
            latestLogId: row.id,
        });
    }
    return Array.from(groups.values()).sort((left, right) => right.askedCount - left.askedCount);
}

export class MemoryBrunoStore implements BrunoStore {
    settings: BrunoSettingsRecord = { ...defaultBrunoSettings(), updatedAt: new Date().toISOString() };
    articles: BrunoArticleRecord[] = [];
    logs: Array<BrunoQuestionInsert & { id: string }> = [];
    cache: Array<{ id: string; normalizedQuestion: string; screenContext: string; answer: string; hitCount: number }> = [];
    plans = new Map<string, PlanTier>();
    nowIso = () => new Date().toISOString();
    private seq = 0;

    private nextId(prefix: string): string {
        this.seq += 1;
        return `${prefix}-${this.seq}`;
    }

    async getSettings(): Promise<BrunoSettingsRecord> {
        return { ...this.settings, planLimits: { ...this.settings.planLimits }, starterChips: [...this.settings.starterChips] };
    }

    async saveSettings(patch: Partial<BrunoSettingsRecord>, _updatedBy: string | null): Promise<BrunoSettingsRecord> {
        this.settings = {
            ...this.settings,
            ...patch,
            planLimits: patch.planLimits ?? this.settings.planLimits,
            starterChips: patch.starterChips ?? this.settings.starterChips,
            updatedAt: this.nowIso(),
        };
        return this.getSettings();
    }

    async listArticles(): Promise<BrunoArticleRecord[]> {
        return [...this.articles].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    }

    async publishedArticles(): Promise<BrunoArticleRecord[]> {
        return (await this.listArticles()).filter((article) => article.status === 'published');
    }

    async upsertArticle(
        input: { id?: string; title: string; category: string; content: string; attachmentName?: string | null; status: 'published' | 'draft' },
        _updatedBy: string | null,
    ): Promise<BrunoArticleRecord> {
        const updatedAt = this.nowIso();
        if (input.id) {
            const index = this.articles.findIndex((article) => article.id === input.id);
            const next: BrunoArticleRecord = {
                id: input.id,
                title: input.title.trim(),
                category: input.category.trim(),
                content: input.content.trim(),
                attachmentName: input.attachmentName ?? null,
                status: input.status,
                updatedAt,
            };
            if (index >= 0) {
                this.articles[index] = next;
            } else {
                this.articles.push(next);
            }
            return next;
        }
        const created: BrunoArticleRecord = {
            id: this.nextId('article'),
            title: input.title.trim(),
            category: input.category.trim(),
            content: input.content.trim(),
            attachmentName: input.attachmentName ?? null,
            status: input.status,
            updatedAt,
        };
        this.articles.push(created);
        return created;
    }

    async setArticlePublished(id: string, published: boolean, updatedBy: string | null): Promise<BrunoArticleRecord | null> {
        const article = this.articles.find((row) => row.id === id);
        if (!article) {
            return null;
        }
        return this.upsertArticle({ ...article, status: published ? 'published' : 'draft' }, updatedBy);
    }

    async findCache(normalizedQuestion: string, screenContext: string): Promise<{ id: string; answer: string } | null> {
        const exact = this.cache.find((row) => row.normalizedQuestion === normalizedQuestion && row.screenContext === screenContext);
        if (exact) {
            return { id: exact.id, answer: exact.answer };
        }
        const fallback = this.cache.find((row) => row.normalizedQuestion === normalizedQuestion && row.screenContext === '');
        return fallback ? { id: fallback.id, answer: fallback.answer } : null;
    }

    async rememberAnswer(normalizedQuestion: string, screenContext: string, answer: string): Promise<void> {
        const existing = this.cache.find((row) => row.normalizedQuestion === normalizedQuestion && row.screenContext === screenContext);
        if (existing) {
            existing.answer = answer;
            return;
        }
        this.cache.push({ id: this.nextId('cache'), normalizedQuestion, screenContext, answer, hitCount: 0 });
    }

    async bumpCache(id: string): Promise<void> {
        const row = this.cache.find((item) => item.id === id);
        if (row) {
            row.hitCount += 1;
        }
    }

    async logQuestion(input: BrunoQuestionInsert): Promise<{ id: string }> {
        const id = this.nextId('log');
        this.logs.push({ ...input, id });
        return { id };
    }

    async setFeedback(logId: string, userId: string, helpful: boolean): Promise<{ ok: boolean }> {
        const row = this.logs.find((log) => log.id === logId && log.userId === userId);
        if (!row) {
            return { ok: false };
        }
        row.helpful = helpful;
        row.needsAnswer = !helpful;
        return { ok: true };
    }

    async countUserQuestionsSince(userId: string, sinceIso: string): Promise<number> {
        return this.logs.filter((log) => log.userId === userId && log.createdAt >= sinceIso).length;
    }

    async sumCostSince(sinceIso: string): Promise<number> {
        return this.logs.filter((log) => log.createdAt >= sinceIso).reduce((sum, log) => sum + log.estimatedCostUsd, 0);
    }

    async kpis(now: Date): Promise<BrunoKpis> {
        const start30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
        const start60 = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000).toISOString();
        return kpisFromLogs(
            this.logs.map((log) => ({
                helpful: log.helpful,
                cache_hit: log.cacheHit,
                estimated_cost_usd: log.estimatedCostUsd,
                created_at: log.createdAt,
            })),
            now,
            start30,
            start60,
        );
    }

    async unanswered(): Promise<BrunoGap[]> {
        return gapsFromLogs(this.logs.map((log) => ({ id: log.id, question: log.question, helpful: log.helpful, needs_answer: log.needsAnswer, resolved: log.resolved })));
    }

    async resolveQuestion(question: string): Promise<void> {
        for (const log of this.logs) {
            if (log.question === question && !log.resolved) {
                log.resolved = true;
                log.needsAnswer = false;
            }
        }
    }

    async companyPlan(tenantId: string | null): Promise<PlanTier | null> {
        if (!tenantId) {
            return null;
        }
        return this.plans.get(tenantId) ?? null;
    }
}

export function supabaseBrunoStoreFromEnv(): BrunoStore | null {
    const client = tryCreateServiceRoleClient();
    return client ? new SupabaseBrunoStore(client) : null;
}
