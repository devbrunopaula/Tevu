import type { AppRole } from '@/lib/auth/access';
import { apiError } from '@/lib/api/v1/errors';
import { BRUNO_ARTICLE_CATEGORIES, parsePlanLimits, parseStarterChips } from '@/lib/assistant/config';
import type { BrunoArticleRecord, BrunoGap, BrunoKpis, BrunoSettingsRecord, BrunoStore } from '@/lib/assistant/store';

export type BrunoAdminView = {
    settings: BrunoSettingsRecord;
    kpis: BrunoKpis;
    articles: BrunoArticleRecord[];
    gaps: BrunoGap[];
};

export function authorizeBrunoAdmin(role: AppRole | null, userId: string | null): Response | null {
    if (!userId || !role) {
        return apiError(401, 'unauthorized', 'Sign in to continue.');
    }
    if (role !== 'platform_super_admin') {
        return apiError(403, 'forbidden', 'You do not have access to this admin page.');
    }
    return null;
}

export async function readBrunoAdmin(store: BrunoStore, now = new Date()): Promise<BrunoAdminView> {
    const [settings, kpis, articles, gaps] = await Promise.all([store.getSettings(), store.kpis(now), store.listArticles(), store.unanswered()]);
    return { settings, kpis, articles, gaps };
}

export type BrunoAdminAction =
    | { action: 'save_settings'; settings: Partial<BrunoSettingsRecord> }
    | {
          action: 'upsert_article';
          article: { id?: string; title: string; category: string; content: string; attachmentName?: string | null; status: 'published' | 'draft' };
          resolveQuestion?: string | null;
      }
    | { action: 'set_article_status'; id: string; published: boolean };

export function parseBrunoAdminAction(body: unknown): { ok: true; value: BrunoAdminAction } | { ok: false; error: string } {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { ok: false, error: 'That change could not be saved.' };
    }
    const record = body as { action?: unknown };
    if (record.action === 'save_settings') {
        const settings = (record as { settings?: unknown }).settings;
        if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
            return { ok: false, error: 'Check the Bruno settings and try again.' };
        }
        const row = settings as Record<string, unknown>;
        const greeting = typeof row.greeting === 'string' ? row.greeting.trim() : undefined;
        const personalityPrompt = typeof row.personalityPrompt === 'string' ? row.personalityPrompt.trim() : undefined;
        if (greeting !== undefined && (greeting.length < 1 || greeting.length > 280)) {
            return { ok: false, error: 'Keep the welcome greeting under 280 characters.' };
        }
        if (personalityPrompt !== undefined && personalityPrompt.length > 2000) {
            return { ok: false, error: 'Keep custom rules under 2,000 characters.' };
        }
        const cap = row.monthlySpendCapUsd == null ? undefined : Number(row.monthlySpendCapUsd);
        if (cap !== undefined && (!Number.isFinite(cap) || cap < 0 || cap > 100000)) {
            return { ok: false, error: 'Enter a monthly spend cap between 0 and 100,000.' };
        }
        return {
            ok: true,
            value: {
                action: 'save_settings',
                settings: {
                    enabled: typeof row.enabled === 'boolean' ? row.enabled : undefined,
                    greeting,
                    personalityPrompt,
                    monthlySpendCapUsd: cap,
                    planLimits: row.planLimits ? parsePlanLimits(row.planLimits) : undefined,
                    starterChips: row.starterChips ? parseStarterChips(row.starterChips, []) : undefined,
                },
            },
        };
    }
    if (record.action === 'upsert_article') {
        const article = (record as { article?: unknown }).article;
        if (!article || typeof article !== 'object' || Array.isArray(article)) {
            return { ok: false, error: 'Add a title and article content.' };
        }
        const row = article as Record<string, unknown>;
        const title = typeof row.title === 'string' ? row.title.trim() : '';
        const category = typeof row.category === 'string' ? row.category.trim() : '';
        const content = typeof row.content === 'string' ? row.content.trim() : '';
        const status = row.status === 'published' || row.status === 'draft' ? row.status : null;
        if (!title || title.length > 160) {
            return { ok: false, error: 'Enter an article title of 160 characters or fewer.' };
        }
        if (!category || category.length > 40) {
            return { ok: false, error: 'Choose a category.' };
        }
        if (!content || content.length > 20000) {
            return { ok: false, error: 'Add article content of 20,000 characters or fewer.' };
        }
        if (!status) {
            return { ok: false, error: 'Choose Published or Draft.' };
        }
        const resolveQuestion = typeof (record as { resolveQuestion?: unknown }).resolveQuestion === 'string' ? String((record as { resolveQuestion?: string }).resolveQuestion) : null;
        return {
            ok: true,
            value: {
                action: 'upsert_article',
                article: {
                    id: typeof row.id === 'string' && row.id ? row.id : undefined,
                    title,
                    category,
                    content,
                    attachmentName: typeof row.attachmentName === 'string' ? row.attachmentName : null,
                    status,
                },
                resolveQuestion,
            },
        };
    }
    if (record.action === 'set_article_status') {
        const id = typeof (record as { id?: unknown }).id === 'string' ? (record as { id: string }).id.trim() : '';
        const published = (record as { published?: unknown }).published;
        if (!id || typeof published !== 'boolean') {
            return { ok: false, error: 'Choose Published or Draft.' };
        }
        return { ok: true, value: { action: 'set_article_status', id, published } };
    }
    return { ok: false, error: 'That change could not be saved.' };
}

export async function mutateBrunoAdmin(store: BrunoStore, action: BrunoAdminAction, userId: string | null, now = new Date()): Promise<BrunoAdminView> {
    if (action.action === 'save_settings') {
        await store.saveSettings(action.settings, userId);
    } else if (action.action === 'upsert_article') {
        await store.upsertArticle(action.article, userId);
        if (action.article.status === 'published' && action.resolveQuestion) {
            await store.resolveQuestion(action.resolveQuestion);
        }
    } else {
        await store.setArticlePublished(action.id, action.published, userId);
    }
    return readBrunoAdmin(store, now);
}

export function isBrunoCategory(value: string): boolean {
    return (BRUNO_ARTICLE_CATEGORIES as readonly string[]).includes(value);
}
