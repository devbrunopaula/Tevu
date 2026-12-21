import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import BrunoAiScreen from '../components/admin/bruno-ai-screen';
import { mutateBrunoAdmin, parseBrunoAdminAction } from '../lib/assistant/admin';
import { postAssistantChat } from '../lib/assistant/chat';
import { BRUNO_ADMIN_GREETING, BRUNO_DISABLED, BRUNO_OPEN_EVENT } from '../lib/assistant/copy';
import { estimateBrunoCostUsd, formatPercent, formatUsd } from '../lib/assistant/config';
import { postAssistantFeedback } from '../lib/assistant/feedback';
import { htmlToMarkdown, markdownToHtml } from '../lib/assistant/markup';
import { seedKnowledgeArticles } from '../lib/assistant/seed-articles';
import { readBrunoStatus } from '../lib/assistant/status';
import { MemoryBrunoStore } from '../lib/assistant/store';
import { resetAssistantRateLimit } from '../lib/assistant/rate-limit';
import { TEVU_HELP_KNOWLEDGE_BASE } from '../lib/assistant/tevu-help-kb';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function chatRequest(body: unknown) {
    return new Request('https://tevu.test/api/assistant/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
    });
}

function feedbackRequest(body: unknown) {
    return new Request('https://tevu.test/api/assistant/feedback', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
    });
}

const BANNED = [/\btenant\b/i, /supabase/i, /\brls\b/i, /\bgrok\b/i, /\bxai\b/i, /x\.ai/i, /landstar/i, /postgres/i];

test('seeded knowledge articles come from the Tevu help guide', () => {
    const articles = seedKnowledgeArticles();
    assert.equal(articles.length >= 10, true);
    assert.ok(articles.some((article) => article.title === 'Creating & Managing Loads'));
    assert.ok(articles.some((article) => article.title === 'Load Billing & Driver Privacy'));
    assert.ok(articles.some((article) => article.title === 'Fuel Receipts & IFTA'));
    assert.ok(articles.some((article) => article.title === 'Sidebar Auto-Close & Settings'));
    assert.equal(articles.every((article) => article.status === 'published'), true);
    assert.match(TEVU_HELP_KNOWLEDGE_BASE, /Loads table/);
    for (const article of articles) {
        for (const pattern of BANNED) {
            assert.doesNotMatch(article.title, pattern);
            assert.doesNotMatch(article.content, pattern);
        }
    }
});

test('admin settings parse rejects oversized copy and keeps plan labels customer-facing', () => {
    const bad = parseBrunoAdminAction({ action: 'save_settings', settings: { greeting: 'x'.repeat(281) } });
    assert.equal(bad.ok, false);
    const ok = parseBrunoAdminAction({
        action: 'save_settings',
        settings: { enabled: false, greeting: BRUNO_ADMIN_GREETING, monthlySpendCapUsd: 50, planLimits: { dailyQuestionsPerUser: 20, solo: { enabled: true }, fleet: { enabled: true }, enterprise: { enabled: true } } },
    });
    assert.equal(ok.ok, true);
    if (ok.ok) {
        assert.equal(ok.value.action, 'save_settings');
    }
    const article = parseBrunoAdminAction({ action: 'upsert_article', article: { title: '', category: 'Loads', content: 'Hi', status: 'published' } });
    assert.equal(article.ok, false);
});

test('admin mutations save settings, publish articles, and clear the unanswered queue', async () => {
    const store = new MemoryBrunoStore();
    store.logs.push({
        id: 'log-1',
        tenantId: null,
        userId: 'user-1',
        screenPath: '/settlements',
        question: 'How do I split a settlement between two drivers?',
        answer: 'I am not sure.',
        helpful: false,
        needsAnswer: true,
        resolved: false,
        cacheHit: false,
        inputTokens: 10,
        outputTokens: 8,
        estimatedCostUsd: 0.00001,
        createdAt: new Date().toISOString(),
    });
    const saved = await mutateBrunoAdmin(
        store,
        { action: 'save_settings', settings: { enabled: false, greeting: 'Hello from admin.' } },
        'admin-1',
    );
    assert.equal(saved.settings.enabled, false);
    assert.equal(saved.settings.greeting, 'Hello from admin.');
    assert.equal(saved.gaps.length, 1);

    const published = await mutateBrunoAdmin(
        store,
        {
            action: 'upsert_article',
            article: {
                title: 'How do I split a settlement between two drivers?',
                category: 'Settlements',
                content: 'Open Settlements and split the payout.',
                status: 'published',
            },
            resolveQuestion: 'How do I split a settlement between two drivers?',
        },
        'admin-1',
    );
    assert.equal(published.articles.some((article) => article.title.startsWith('How do I split')), true);
    assert.equal(published.gaps.length, 0);
});

test('chat respects the master switch, cache hits, and daily limits', async () => {
    resetAssistantRateLimit();
    const store = new MemoryBrunoStore();
    store.settings.enabled = false;
    const disabled = await postAssistantChat(chatRequest({ messages: [{ role: 'user', content: 'Hi' }] }), 'user-limits', {
        apiKey: 'test-key',
        now: 10,
        store,
        actor: { userId: 'user-limits', role: 'tenant_owner', tenantId: 'co-1' },
        fetchImpl: async () => Response.json({ choices: [{ message: { content: 'Open Loads.' } }] }),
    });
    assert.equal(disabled.status, 403);
    assert.deepEqual(await disabled.json(), { error: BRUNO_DISABLED });

    store.settings.enabled = true;
    store.settings.planLimits.solo.enabled = false;
    store.plans.set('co-1', 'solo');
    const blocked = await postAssistantChat(chatRequest({ messages: [{ role: 'user', content: 'Hi' }] }), 'user-limits', {
        apiKey: 'test-key',
        now: 20,
        store,
        actor: { userId: 'user-limits', role: 'tenant_owner', tenantId: 'co-1' },
        fetchImpl: async () => Response.json({ choices: [{ message: { content: 'Open Loads.' } }] }),
    });
    assert.equal(blocked.status, 403);

    store.settings.planLimits.solo.enabled = true;
    await store.rememberAnswer('how do i create a load?', '/loads', 'Open **Loads** and choose New Load.');
    const cached = await postAssistantChat(chatRequest({ messages: [{ role: 'user', content: 'How do I create a load?' }], currentPath: '/loads' }), 'user-limits', {
        apiKey: 'test-key',
        now: 30,
        store,
        actor: { userId: 'user-limits', role: 'tenant_owner', tenantId: 'co-1' },
        fetchImpl: async () => {
            throw new Error('model should not run on a cache hit');
        },
    });
    assert.equal(cached.status, 200);
    const cachedBody = (await cached.json()) as { cacheHit: boolean; logId: string; message: { content: string } };
    assert.equal(cachedBody.cacheHit, true);
    assert.match(cachedBody.message.content, /Loads/);
    assert.equal(store.logs[0]?.estimatedCostUsd, 0);

    const down = await postAssistantFeedback(feedbackRequest({ logId: cachedBody.logId, helpful: false }), 'user-limits', store);
    assert.equal(down.status, 200);
    assert.equal(store.logs[0]?.helpful, false);
    assert.equal(store.logs[0]?.needsAnswer, true);
    const gaps = await store.unanswered();
    assert.equal(gaps[0]?.question, 'How do I create a load?');
});

test('platform admins can still talk to Bruno when the public switch is off', async () => {
    resetAssistantRateLimit();
    const store = new MemoryBrunoStore();
    store.settings.enabled = false;
    const response = await postAssistantChat(chatRequest({ messages: [{ role: 'user', content: 'How does billing work?' }] }), 'admin-1', {
        apiKey: 'test-key',
        now: 40,
        store,
        actor: { userId: 'admin-1', role: 'platform_super_admin', tenantId: null },
        fetchImpl: async () => Response.json({ choices: [{ message: { content: 'Open **Billing**.' } }], usage: { prompt_tokens: 100, completion_tokens: 20 } }),
    });
    assert.equal(response.status, 200);
    const body = (await response.json()) as { logId: string };
    assert.equal(typeof body.logId, 'string');
    assert.equal(store.logs[0]?.inputTokens, 100);
    assert.equal(store.logs[0]?.estimatedCostUsd, estimateBrunoCostUsd(100, 20));
});

test('launcher status hides Bruno when the company plan is off', async () => {
    const store = new MemoryBrunoStore();
    store.settings.planLimits.solo.enabled = false;
    store.plans.set('co-1', 'solo');
    const hidden = await readBrunoStatus(store, { role: 'tenant_owner', tenantId: 'co-1' });
    assert.equal(hidden.enabled, false);
    const admin = await readBrunoStatus(store, { role: 'platform_super_admin', tenantId: null });
    assert.equal(admin.enabled, true);
    assert.equal(admin.greeting, BRUNO_ADMIN_GREETING);
});

test('article markup round-trips headings and lists', () => {
    const markdown = '## Title\n\nHello **world**.\n\n1. First\n2. Second\n\n- Bullet';
    const html = markdownToHtml(markdown);
    assert.match(html, /<h2>/);
    assert.match(html, /<strong>world<\/strong>/);
    assert.match(html, /<ol>/);
    assert.match(html, /<ul>/);
    const back = htmlToMarkdown(html);
    assert.match(back, /## Title/);
    assert.match(back, /\*\*world\*\*/);
    assert.match(back, /1\. First/);
});

test('Bruno admin screen matches the approved labels', () => {
    const html = renderToStaticMarkup(
        createElement(BrunoAiScreen, {
            initial: {
                settings: {
                    enabled: true,
                    greeting: BRUNO_ADMIN_GREETING,
                    personalityPrompt: 'Be friendly and concise. Never share one company\'s data with another.',
                    monthlySpendCapUsd: 50,
                    planLimits: { dailyQuestionsPerUser: 50, solo: { enabled: false }, fleet: { enabled: true }, enterprise: { enabled: true } },
                    starterChips: ['How do I create a load?', 'How does Load Billing work?', 'How do I upload fuel receipts?'],
                    updatedAt: '2026-12-18T00:00:00.000Z',
                },
                kpis: { questions30d: 12480, questionsDeltaPct: 18, cacheHitRate: 46, cacheSavingsUsd: 0, helpfulRate: 94, spend30dUsd: 6.42 },
                articles: [
                    { id: 'a1', title: 'Creating & Managing Loads', category: 'Loads', content: 'Open Loads.', attachmentName: null, status: 'published', updatedAt: '2026-12-18T00:00:00.000Z' },
                    { id: 'a2', title: 'Sidebar Auto-Close & Settings', category: 'Settings', content: 'Draft copy.', attachmentName: null, status: 'draft', updatedAt: '2026-12-12T00:00:00.000Z' },
                ],
                gaps: [
                    { question: 'How do I split a settlement between two drivers?', askedCount: 4, feedback: 'not_helpful', latestLogId: 'g1' },
                    { question: 'Can I export my fuel receipts for IFTA by quarter?', askedCount: 2, feedback: 'low_confidence', latestLogId: 'g2' },
                ],
            },
            unavailable: null,
        }),
    );
    assert.match(html, /Bruno AI Control/);
    assert.match(html, /Enabled for all companies/);
    assert.match(html, /Test Bruno/);
    assert.match(html, /Save Changes/);
    assert.match(html, /Questions \(30d\)/);
    assert.match(html, /12,480/);
    assert.match(html, /Cache Hit Rate/);
    assert.match(html, /Helpful Rating/);
    assert.match(html, /Estimated Spend \(30d\)/);
    assert.match(html, /Knowledge Base/);
    assert.match(html, /Train Bruno/);
    assert.match(html, /\+ Add Help Article/);
    assert.match(html, /Unanswered Questions/);
    assert.match(html, /\+ Add Answer/);
    assert.match(html, /Access &amp; Plan Gating|Access & Plan Gating/);
    assert.match(html, /Starter Plan/);
    assert.match(html, /Pro Plan/);
    assert.match(html, /Fleet Plan/);
    assert.match(html, /Personality &amp; Greeting|Personality & Greeting/);
    assert.doesNotMatch(html, /Add a starter question/);
    assert.match(html, /lg:hidden/);
    assert.match(html, /text-primary/);
    assert.equal(formatPercent(94), '94%');
    assert.equal(formatUsd(6.42), '$6.42');
    for (const pattern of BANNED) {
        assert.doesNotMatch(html, pattern);
    }
});

function quotedCopy(source: string): string {
    return Array.from(source.matchAll(/`(?:\\.|[^`\\])*`|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g))
        .map((match) => match[0])
        .join('\n');
}

test('admin routes, APIs, and copy stay free of internal names', () => {
    const files = [
        'components/admin/bruno-ai-screen.tsx',
        'components/admin/bruno-article-editor.tsx',
        'lib/assistant/copy.ts',
        'app/(defaults)/admin/page.tsx',
    ];
    for (const file of files) {
        const source = quotedCopy(read(file));
        for (const pattern of BANNED) {
            assert.doesNotMatch(source, pattern, file);
        }
        assert.doesNotMatch(source, /Postgres/i, file);
    }
    assert.match(read('app/api/assistant/feedback/route.ts'), /postAssistantFeedback/);
    assert.match(read('app/api/assistant/status/route.ts'), /readBrunoStatus/);
    assert.match(read('app/api/admin/bruno/route.ts'), /mutateBrunoAdmin/);
    assert.match(read('components/layouts/sidebar.tsx'), /admin_bruno/);
    assert.match(read('components/layouts/sidebar.tsx'), /\/admin\/bruno-ai/);
    assert.match(read('public/locales/en.json'), /"admin_bruno": "Bruno AI Control"/);
    assert.match(read('components/assistant/bruno-assistant.tsx'), /\/api\/assistant\/feedback/);
    assert.match(read('components/assistant/bruno-assistant.tsx'), /\/api\/assistant\/status/);
    assert.equal(BRUNO_OPEN_EVENT, 'bruno:open');
    assert.match(read('supabase/migrations/20270206140000_bruno_ai_admin.sql'), /bruno_settings_admin_all/);
    assert.match(read('supabase/migrations/20270206140000_bruno_ai_admin.sql'), /FORCE ROW LEVEL SECURITY/);
    assert.match(read('supabase/migrations/20270206140000_bruno_ai_admin.sql'), /Creating & Managing Loads/);
    assert.match(read('package.json'), /tests\/bruno-admin\.test\.ts/);
    assert.match(read('package.json'), /tests\/bruno-rls\.test\.ts/);
});
