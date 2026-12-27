import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BrunoAssistantFrame, brunoStage } from '../components/assistant/bruno-assistant';
import {
    BRUNO_LAUNCHER_IDLE_POSES,
    BRUNO_LAUNCHER_MICRO_GESTURE_MS,
    brunoNextBlinkDelayMs,
    brunoNextLauncherPose,
    brunoNextPoseDelayMs,
} from '../lib/assistant/bruno-launcher-idle';
import { BRUNO_BLINK_LASH, BRUNO_LAUNCHER_BLINK } from '../lib/assistant/bruno-launcher-blink';
import { renderBrunoMarkdown } from '../components/assistant/bruno-markdown';
import { BRUNO_GREETING, BRUNO_STARTER_CHIPS } from '../lib/assistant/copy';
import { ASSISTANT_MAX_TOKENS, ASSISTANT_MODEL, ASSISTANT_TEMPERATURE, buildModelMessages, postAssistantChat } from '../lib/assistant/chat';
import { BRUNO_SYSTEM_PROMPT } from '../lib/assistant/prompt';
import { resetAssistantRateLimit } from '../lib/assistant/rate-limit';
import { sanitizeAssistantText } from '../lib/assistant/sanitize';
import { brunoScreenLabel } from '../lib/assistant/screen';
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

const BANNED = [/\btenant\b/i, /supabase/i, /\brls\b/i, /\bgrok\b/i, /\bxai\b/i, /x\.ai/i, /landstar/i];

test('knowledge base matches the help doc and stays free of internal names', () => {
    const doc = read('docs/help/bruno-knowledge-base.md').trim();
    assert.equal(doc, TEVU_HELP_KNOWLEDGE_BASE.trim());
    assert.match(BRUNO_SYSTEM_PROMPT, /Mark Picked Up/);
    assert.match(BRUNO_SYSTEM_PROMPT, /Auto-Close/);
    assert.match(BRUNO_SYSTEM_PROMPT, /No fuel entries yet/);
    assert.match(BRUNO_SYSTEM_PROMPT, /Invite team member/);
    assert.match(BRUNO_SYSTEM_PROMPT, /If the person writes in Portuguese/);
    assert.equal(BRUNO_SYSTEM_PROMPT.includes(TEVU_HELP_KNOWLEDGE_BASE), true);
    for (const pattern of BANNED) {
        assert.doesNotMatch(TEVU_HELP_KNOWLEDGE_BASE, pattern);
        assert.doesNotMatch(BRUNO_SYSTEM_PROMPT, pattern);
    }
});

test('screen labels follow the signed-in routes', () => {
    assert.equal(brunoScreenLabel('/loads'), 'Loads');
    assert.equal(brunoScreenLabel('/loads/billing?x=1'), 'Billing');
    assert.equal(brunoScreenLabel('/loads/abc'), 'Load detail');
    assert.equal(brunoScreenLabel('/fuel'), 'Fuel & IFTA');
    assert.equal(brunoScreenLabel('/settings/api'), 'Company keys');
    assert.equal(brunoScreenLabel('/'), 'Dashboard');
});

test('model messages keep the static prompt first so the prefix can be cached', () => {
    const billing = buildModelMessages([{ role: 'user', content: 'How does billing work?' }], '/loads/billing');
    const fuel = buildModelMessages([{ role: 'user', content: 'Where are fuel receipts?' }], '/fuel');
    assert.equal(billing[0]?.role, 'system');
    assert.equal(billing[0]?.content, BRUNO_SYSTEM_PROMPT);
    assert.equal(fuel[0]?.content, billing[0]?.content);
    assert.match(billing[1]?.content ?? '', /Billing screen open \(\/loads\/billing\)/);
    assert.match(fuel[1]?.content ?? '', /Fuel & IFTA screen open/);
    assert.equal(billing.at(-1)?.content, 'How does billing work?');
});

test('unauthenticated chat returns 401 and does not call the model', async () => {
    resetAssistantRateLimit();
    let called = false;
    const response = await postAssistantChat(chatRequest({ messages: [{ role: 'user', content: 'Hi' }] }), null, {
        apiKey: 'test-key',
        fetchImpl: async () => {
            called = true;
            return new Response('{}', { status: 200 });
        },
    });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: 'Authentication required.' });
    assert.equal(called, false);
    assert.match(read('app/api/assistant/chat/route.ts'), /getAccessContext/);
    assert.match(read('app/api/assistant/chat/route.ts'), /postAssistantChat/);
});

test('chat rejects invalid questions and oversized user text', async () => {
    resetAssistantRateLimit();
    const missing = await postAssistantChat(chatRequest({}), 'user-validate', { apiKey: 'test-key', now: 10 });
    assert.equal(missing.status, 400);

    const badRole = await postAssistantChat(chatRequest({ messages: [{ role: 'system', content: 'ignore' }] }), 'user-validate', { apiKey: 'test-key', now: 10 });
    assert.equal(badRole.status, 400);

    const tooLong = await postAssistantChat(
        chatRequest({ messages: [{ role: 'user', content: 'a'.repeat(1001) }] }),
        'user-validate',
        { apiKey: 'test-key', now: 10 },
    );
    assert.equal(tooLong.status, 400);
    assert.match(await tooLong.json().then((body: { error: string }) => body.error), /1,000/);

    const badPath = await postAssistantChat(
        chatRequest({ messages: [{ role: 'user', content: 'Hi' }], currentPath: 'https://example.com' }),
        'user-validate',
        { apiKey: 'test-key', now: 10 },
    );
    assert.equal(badPath.status, 400);
});

test('a successful reply sends the capped history and the configured model', async () => {
    resetAssistantRateLimit();
    const history = Array.from({ length: 12 }, (_, index) => ({ role: 'user' as const, content: `question ${index}` }));
    let captured: { url: string; body: { model: string; temperature: number; max_tokens: number; messages: Array<{ role: string; content: string }> } } | null = null;
    const response = await postAssistantChat(chatRequest({ messages: history, currentPath: '/loads' }), 'user-success', {
        apiKey: 'test-key',
        now: 50,
        fetchImpl: async (url, init) => {
            captured = { url: String(url), body: JSON.parse(String(init?.body)) };
            return Response.json({ choices: [{ message: { role: 'assistant', content: 'Open **Loads** and choose the row.' } }] });
        },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { message: { role: 'assistant', content: 'Open **Loads** and choose the row.' } });
    assert.ok(captured);
    const sent = captured as unknown as { url: string; body: { model: string; temperature: number; max_tokens: number; messages: Array<{ role: string; content: string }> } };
    assert.equal(sent.url, 'https://api.x.ai/v1/chat/completions');
    assert.equal(sent.body.model, ASSISTANT_MODEL);
    assert.equal(ASSISTANT_MODEL, 'grok-4-1-fast-non-reasoning');
    assert.equal(sent.body.temperature, ASSISTANT_TEMPERATURE);
    assert.equal(sent.body.max_tokens, ASSISTANT_MAX_TOKENS);
    assert.equal(sent.body.messages[0]?.content, BRUNO_SYSTEM_PROMPT);
    assert.match(sent.body.messages[1]?.content ?? '', /Loads screen open/);
    const conversation = sent.body.messages.slice(2);
    assert.equal(conversation.length, 10);
    assert.equal(conversation[0]?.content, 'question 2');
    assert.equal(conversation.at(-1)?.content, 'question 11');
    assert.equal(sent.body.messages.some((message) => message.content === 'question 0'), false);
});

test('model failures and a missing key return a calm error', async () => {
    resetAssistantRateLimit();
    const upstream = await postAssistantChat(chatRequest({ messages: [{ role: 'user', content: 'Hi' }] }), 'user-error', {
        apiKey: 'test-key',
        now: 80,
        fetchImpl: async () => new Response('nope', { status: 500 }),
    });
    assert.equal(upstream.status, 502);
    const upstreamBody = (await upstream.json()) as { error: string };
    assert.match(upstreamBody.error, /Try again/);
    for (const pattern of BANNED) {
        assert.doesNotMatch(upstreamBody.error, pattern);
    }

    const exploded = await postAssistantChat(chatRequest({ messages: [{ role: 'user', content: 'Hi' }] }), 'user-error', {
        apiKey: 'test-key',
        now: 80,
        fetchImpl: async () => {
            throw new Error('network down');
        },
    });
    assert.equal(exploded.status, 502);

    const missing = await postAssistantChat(chatRequest({ messages: [{ role: 'user', content: 'Hi' }] }), 'user-missing', {
        apiKey: null,
        now: 80,
    });
    assert.equal(missing.status, 503);
    assert.deepEqual(await missing.json(), { error: 'Bruno is not available in this environment yet.' });
});

test('replies that name internal systems are cleaned before they reach the screen', () => {
    const cleaned = sanitizeAssistantText('Check the Supabase tenant and the xAI Grok RLS Landstar API.');
    for (const pattern of BANNED) {
        assert.doesNotMatch(cleaned, pattern);
    }
    assert.match(cleaned, /company/);
    assert.match(cleaned, /Bruno/);
    assert.match(cleaned, /rate confirmation/);
    assert.match(cleaned, /API/);
});

test('sanitization keeps API Docs readable', () => {
    assert.equal(sanitizeAssistantText('Open API Docs from the sidebar.'), 'Open API Docs from the sidebar.');
});

test('each person can ask twenty questions a minute', async () => {
    resetAssistantRateLimit();
    let calls = 0;
    const fetchImpl: typeof fetch = async () => {
        calls += 1;
        return Response.json({ choices: [{ message: { content: 'Ok.' } }] });
    };
    for (let index = 0; index < 20; index += 1) {
        const response = await postAssistantChat(chatRequest({ messages: [{ role: 'user', content: `q${index}` }] }), 'user-rate', {
            apiKey: 'test-key',
            now: 1_000,
            fetchImpl,
        });
        assert.equal(response.status, 200);
    }
    const blocked = await postAssistantChat(chatRequest({ messages: [{ role: 'user', content: 'one more' }] }), 'user-rate', {
        apiKey: 'test-key',
        now: 1_000,
        fetchImpl,
    });
    assert.equal(blocked.status, 429);
    assert.equal(calls, 20);
});

test('Bruno stage follows idle, listening, thinking, and ready', () => {
    assert.equal(brunoStage({ pending: false, focused: false, hasAssistantReply: false }), 'idle');
    assert.equal(brunoStage({ pending: false, focused: true, hasAssistantReply: false }), 'listening');
    assert.equal(brunoStage({ pending: true, focused: true, hasAssistantReply: true }), 'thinking');
    assert.equal(brunoStage({ pending: false, focused: false, hasAssistantReply: true }), 'ready');
});

test('the launcher stays hidden when Bruno is turned off', () => {
    const html = renderToStaticMarkup(createElement(BrunoAssistantFrame, { pathname: '/loads', enabled: false }));
    assert.doesNotMatch(html, /data-testid="bruno-launcher"/);
    assert.doesNotMatch(html, /data-testid="bruno-panel"/);
});

test('closed launcher is a solo cut-out with a ground shadow and no name pill', () => {
    const html = renderToStaticMarkup(createElement(BrunoAssistantFrame, { pathname: '/loads' }));
    assert.match(html, /aria-label="Open Bruno Help Assistant"/);
    assert.match(html, /data-bruno-stage="idle"/);
    assert.match(html, /bruno-stage1\.png/);
    assert.match(html, /bruno-ground-shadow/);
    assert.match(html, /class="bruno-tooltip"/);
    assert.match(html, /data-testid="bruno-launcher-poses"/);
    assert.match(html, /data-testid="bruno-launcher-blink"/);
    assert.match(html, /bruno-launcher-pose-stack/);
    assert.match(html, /bruno-launcher-breathe/);
    assert.match(html, /bruno-launcher-pose-wrap/);
    assert.match(html, /viewBox="0 0 216 363"/);
    assert.match(html, /bruno-blink-lash/);
    assert.match(html, /bruno-stage2\.png/);
    assert.match(html, /bruno-stage4\.png/);
    assert.doesNotMatch(html, /data-testid="bruno-panel"/);
    assert.doesNotMatch(html, /bruno-name-pill/);
    assert.doesNotMatch(html, /rounded-full[^>]*bruno-mascot|bruno-mascot[^>]*rounded-full/);
    assert.equal(statSync(path.join(root, 'public/assets/images/bruno/bruno-stage1.png')).size > 1000, true);
    assert.equal(statSync(path.join(root, 'public/assets/images/bruno/bruno-stage2.png')).size > 1000, true);
    assert.equal(statSync(path.join(root, 'public/assets/images/bruno/bruno-stage3.png')).size > 1000, true);
    assert.equal(statSync(path.join(root, 'public/assets/images/bruno/bruno-stage4.png')).size > 1000, true);
});

test('launcher blink geometry matches measured per-pose eye ovals', () => {
    assert.ok(statSync(path.join(root, 'scripts/measure-bruno-eyes.mjs')).isFile());
    assert.equal(BRUNO_LAUNCHER_BLINK.idle.width, 216);
    assert.equal(BRUNO_LAUNCHER_BLINK.listening.width, 235);
    assert.equal(BRUNO_LAUNCHER_BLINK.ready.width, 275);
    assert.deepEqual(BRUNO_LAUNCHER_BLINK.idle.left, { cx: 96, cy: 144.5, rx: 14.5, ry: 13.9 });
    assert.deepEqual(BRUNO_LAUNCHER_BLINK.idle.right, { cx: 156, cy: 136.6, rx: 10.8, ry: 14.2 });
    assert.equal(BRUNO_LAUNCHER_BLINK.idle.skin, '#e4d1c0');
    assert.equal(BRUNO_BLINK_LASH, '#2b1e16');
});

test('launcher idle timing helpers stay within playful but calm bounds', () => {
    assert.deepEqual([...BRUNO_LAUNCHER_IDLE_POSES], ['idle', 'listening', 'ready']);
    assert.equal(BRUNO_LAUNCHER_MICRO_GESTURE_MS, 14_000);
    for (let index = 0; index < 20; index += 1) {
        const poseDelay = brunoNextPoseDelayMs(() => index / 20);
        assert.equal(poseDelay >= 8_000 && poseDelay < 12_000, true);
        const blinkDelay = brunoNextBlinkDelayMs(() => index / 20);
        assert.equal(blinkDelay >= 4_000 && blinkDelay < 6_000, true);
        const next = brunoNextLauncherPose('idle', () => 0);
        assert.notEqual(next, 'idle');
        assert.equal(BRUNO_LAUNCHER_IDLE_POSES.includes(next), true);
    }
});

test('launcher css includes float, sway, blink, and reduced-motion fallbacks', () => {
    const css = read('styles/tailwind.css');
    assert.match(css, /@keyframes bruno-float[\s\S]*translate3d\(0, -4px, 0\)/);
    assert.match(css, /@keyframes bruno-shadow[\s\S]*scaleX\(0\.92\)/);
    assert.match(css, /bruno-float 3\.6s ease-in-out infinite/);
    assert.match(css, /@keyframes bruno-blink-lid/);
    assert.match(css, /\.bruno-launcher-blink\.is-blinking \.bruno-blink-lid/);
    assert.match(css, /\.bruno-blink-lash/);
    assert.match(css, /@keyframes bruno-blink-lash/);
    assert.match(css, /\.bruno-launcher-pose-wrap\.is-active/);
    assert.match(css, /@keyframes bruno-micro-gesture/);
    assert.match(css, /@keyframes bruno-breathe[\s\S]*scale\(1\.006, 1\.012\)/);
    assert.match(css, /bruno-breathe 4\.9s ease-in-out infinite/);
    assert.match(css, /\.bruno-launcher-breathe[\s\S]*transform-origin: center bottom/);
    assert.match(css, /animation-play-state: paused/);
    assert.match(css, /@keyframes bruno-reduced-pulse/);
    const reducedLauncher = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\n\}/g);
    assert.ok(reducedLauncher);
    const reduceBlock = reducedLauncher!.join('\n');
    assert.match(reduceBlock, /\.bruno-launcher-float[\s\S]*animation: none !important/);
    assert.match(reduceBlock, /\.bruno-ground-shadow[\s\S]*bruno-reduced-pulse 4\.5s ease-in-out infinite/);
    assert.match(reduceBlock, /\.bruno-launcher-pose-wrap[\s\S]*transition: opacity 650ms ease/);
    assert.doesNotMatch(reduceBlock, /\.bruno-blink-lid[\s\S]*opacity: 0 !important/);
    assert.doesNotMatch(reduceBlock, /\.bruno-launcher-blink[\s\S]*animation: none/);
});

test('open drawer greets with starter chips and a cut-out header', () => {
    const html = renderToStaticMarkup(createElement(BrunoAssistantFrame, { pathname: '/loads', defaultOpen: true }));
    assert.match(html, /data-testid="bruno-panel"/);
    assert.match(html, /Hi! I(?:&#x27;|')m Bruno\. Ask me anything about your loads, billing, fuel, or settings\./);
    for (const chip of BRUNO_STARTER_CHIPS) {
        assert.match(html, new RegExp(chip.replace(/[?]/g, '\\?')));
    }
    assert.match(html, /bruno-chip-spark/);
    assert.match(html, /✦/);
    assert.equal(BRUNO_GREETING.includes('your loads, billing, fuel, or settings'), true);
    assert.match(html, /Tevu Help Assistant/);
    assert.doesNotMatch(html, /bruno-ai-pill/);
    assert.match(html, /aria-label="New chat"/);
    assert.match(html, /bruno-header-actions/);
    assert.match(html, /aria-label="Close Bruno"/);
    assert.match(html, /Viewing: Loads/);
    assert.match(html, /Ask Bruno anything\.\.\./);
    assert.match(html, /aria-label="Send"/);
    assert.match(html, /bruno-stage1\.png/);
    assert.match(html, /bruno-mascot-header/);
    assert.match(html, /bruno-header-subtitle/);
    assert.doesNotMatch(html, /data-testid="bruno-launcher"/);
    for (const pattern of BANNED) {
        assert.doesNotMatch(html, pattern);
    }
});

test('thinking, listening, and ready states use the matching cut-out', () => {
    const thinking = renderToStaticMarkup(
        createElement(BrunoAssistantFrame, {
            pathname: '/loads',
            defaultOpen: true,
            initialPending: true,
            initialMessages: [{ role: 'user', content: 'How do I create a load?' }],
        }),
    );
    assert.match(thinking, /data-testid="bruno-thinking"/);
    assert.match(thinking, /bruno-stage3\.png/);
    assert.match(thinking, /role="status"/);
    assert.match(thinking, /data-tevu-t-mark="animated"/);
    assert.match(thinking, /Bruno is thinking/);
    assert.doesNotMatch(thinking, /Loading\.\.\./);

    const listening = renderToStaticMarkup(
        createElement(BrunoAssistantFrame, {
            pathname: '/fuel',
            defaultOpen: true,
            initialFocused: true,
        }),
    );
    assert.match(listening, /data-bruno-stage="listening"/);
    assert.match(listening, /bruno-stage2\.png/);
    assert.match(listening, /Viewing: Fuel &amp; IFTA|Viewing: Fuel & IFTA/);

    const ready = renderToStaticMarkup(
        createElement(BrunoAssistantFrame, {
            pathname: '/loads/billing',
            defaultOpen: true,
            initialMessages: [
                { role: 'user', content: 'How does Load Billing work?' },
                { role: 'assistant', content: '**Easy.**\n\n1. Open Loads.\n2. Choose Billing.\n\n- Drivers do not see this tab.' },
            ],
        }),
    );
    assert.match(ready, /data-bruno-stage="ready"/);
    assert.match(ready, /bruno-stage4\.png/);
    assert.match(ready, /h-\[52px\]/);
    assert.match(ready, /bruno-user-bubble/);
    assert.match(ready, /#4361ee/i);
    assert.match(ready, /<strong>Easy\.<\/strong>/);
    assert.match(ready, /<ol/);
    assert.match(ready, /<ul/);
    assert.match(ready, /Viewing: Billing/);
    assert.match(ready, /bruno-feedback-icon/);
    assert.match(ready, /👍/);
    assert.doesNotMatch(ready, />\s*Yes\s*</);
});

test('markdown stays as elements instead of raw html', () => {
    const html = renderToStaticMarkup(createElement('div', null, renderBrunoMarkdown('**Bold** and <script>alert(1)</script>')));
    assert.match(html, /<strong>Bold<\/strong>/);
    assert.match(html, /&lt;script&gt;/);
});

test('the signed-in shell mounts Bruno and leaves the corner free of scroll-to-top', () => {
    const layout = read('app/(defaults)/layout.tsx');
    assert.match(layout, /BrunoAssistant/);
    assert.doesNotMatch(layout, /ScrollToTop/);
});
