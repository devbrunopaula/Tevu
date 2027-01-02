import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
    TOAST_DEFAULT_DURATION_MS,
    TOAST_MAX_VISIBLE,
    dismissToast,
    getToastSnapshot,
    subscribeToasts,
    toast,
    toastMutationResult,
} from '../lib/ui/toast';

const root = process.cwd();

function read(rel: string) {
    return readFileSync(path.join(root, rel), 'utf8');
}

test('toast store caps stack and exposes variants', () => {
    const seen: number[] = [];
    const unsub = subscribeToasts((items) => seen.push(items.length));
    try {
        for (let i = 0; i < TOAST_MAX_VISIBLE + 2; i++) {
            toast.info(`Message ${i}`);
        }
        const snapshot = getToastSnapshot();
        assert.equal(snapshot.length, TOAST_MAX_VISIBLE);
        assert.equal(snapshot.at(-1)?.message, `Message ${TOAST_MAX_VISIBLE + 1}`);
        dismissToast(snapshot[0]!.id);
        assert.equal(getToastSnapshot().length, TOAST_MAX_VISIBLE - 1);
    } finally {
        unsub();
        for (const item of [...getToastSnapshot()]) {
            dismissToast(item.id);
        }
    }
});

test('toastMutationResult maps ok and error', () => {
    const messages: string[] = [];
    const unsub = subscribeToasts((items) => {
        const last = items[items.length - 1];
        if (last) {
            messages.push(`${last.variant}:${last.message}`);
        }
    });
    try {
        assert.equal(toastMutationResult({ ok: true }, 'Saved'), true);
        assert.equal(toastMutationResult({ ok: false, error: 'Nope' }, 'Saved'), false);
        assert.match(messages.join('|'), /success:Saved/);
        assert.match(messages.join('|'), /error:Nope/);
    } finally {
        unsub();
        for (const item of [...getToastSnapshot()]) {
            dismissToast(item.id);
        }
    }
});

test('tevu toast host uses opaque panel tokens and provider mount', () => {
    const host = read('components/elements/tevu-toast.tsx');
    assert.match(host, /role=\{isError \? 'alert' : 'status'\}/);
    assert.match(host, /z-\[9999\]/);
    assert.match(host, /tevu-toast-message/);
    assert.match(host, /dark:text-white/);
    assert.match(host, /dark:text-\[#e0e6ed\]/);
    assert.match(host, /top-16 left-4 right-4 md:top-4 md:left-auto md:right-4/);
    assert.match(read('styles/tailwind.css'), /\.tevu-toast-item \{[^}]*bg-white[^}]*dark:bg-\[#1B2E4B\]/);
    assert.match(host, /border-l-4/);
    assert.match(host, /border-l-\[#00AB55\]/);
    assert.match(host, /dark:border-l-\[#34D399\]/);
    assert.match(host, /dark:text-\[#60A5FA\]/);
    assert.doesNotMatch(host, /style=\{\{/);
    assert.doesNotMatch(host, /bg-success-light/);
    assert.match(read('components/layouts/provider-component.tsx'), /TevuToastHost/);
    assert.equal(TOAST_DEFAULT_DURATION_MS, 3500);
});

test('app version is 1.11.0', () => {
    assert.match(read('lib/app-version.ts'), /APP_VERSION = '1.11.0'/);
});

test('playwright: tevu toast variants render with built css', async () => {
    const { chromium } = await import('playwright');
    const { mkdirSync } = await import('node:fs');
    const cssDir = path.join(root, '.next/static/css');
    let cssInline = '';
    try {
        const { readdirSync } = await import('node:fs');
        for (const name of readdirSync(cssDir)) {
            if (name.endsWith('.css')) {
                cssInline += readFileSync(path.join(cssDir, name), 'utf8');
            }
        }
    } catch {
        // optional built CSS
    }

    const toastCard = (variant: string, accent: string, iconColor: string, message: string) => `
  <div class="tevu-toast-item pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-md border border-l-4 border-[#e0e6ed] px-4 py-3 shadow-xl dark:border-[#324667] ${accent}" data-toast-variant="${variant}">
    <svg class="mt-0.5 h-5 w-5 shrink-0 ${iconColor}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="9"/></svg>
    <p class="tevu-toast-message min-w-0 flex-1 text-sm font-semibold leading-snug text-[#0E1726] dark:text-white">${message}</p>
    <button type="button" class="tevu-toast-dismiss shrink-0 rounded p-0.5 text-[#506690] dark:text-[#e0e6ed]" aria-label="Dismiss"><svg class="h-4 w-4" viewBox="0 0 24 24" stroke="currentColor" fill="none"><path stroke-width="2" d="M6 6l12 12M18 6L6 18"/></svg></button>
  </div>`;

    const html = `<!DOCTYPE html>
<html lang="en" class="dark"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><style>${cssInline}</style></head>
<body class="dark min-h-screen bg-[#060818] text-white">
<div class="panel relative z-0 mx-4 mt-24 space-y-2 p-6 text-sm md:mx-8 md:mt-8">
  <h1 class="text-2xl font-bold text-white">Dispatch board</h1>
  <p class="text-[#888ea8]">Behind the toast stack — load numbers, rates, and lane text should not show through opaque cards.</p>
  <p class="font-mono text-white">LD-20481 · Dallas TX → Atlanta GA · $3,420 · DELIVERED</p>
  <p class="font-mono text-white">LD-20482 · Houston TX → Memphis TN · $2,890 · IN TRANSIT</p>
  <p class="font-mono text-white">LD-20483 · Phoenix AZ → Denver CO · $4,105 · BOOKED</p>
</div>
<div class="tevu-toast-host pointer-events-none fixed isolate z-[9999] flex flex-col items-center gap-2 top-16 left-4 right-4 md:top-4 md:left-auto md:right-4 md:w-full md:max-w-sm md:items-end">
${toastCard('success', 'border-l-[#00AB55] dark:border-l-[#34D399]', 'text-[#00AB55] dark:text-[#34D399]', 'Load saved')}
${toastCard('error', 'border-l-[#E7515A] dark:border-l-[#F87171]', 'text-[#E7515A] dark:text-[#F87171]', 'Could not save load')}
${toastCard('warning', 'border-l-[#E2A03F] dark:border-l-[#FBBF24]', 'text-[#E2A03F] dark:text-[#FBBF24]', 'Review required fields')}
${toastCard('info', 'border-l-[#2889FE] dark:border-l-[#2889FE]', 'text-[#2889FE] dark:text-[#60A5FA]', 'Diesel prices synced')}
</div>
</body></html>`;

    const shotDir = path.join(root, '.tmp/tevu-toast-shots');
    mkdirSync(shotDir, { recursive: true });
    const browser = await chromium.launch();
    try {
        for (const layout of [
            { name: 'desktop', width: 1440, height: 900 },
            { name: 'mobile', width: 390, height: 844 },
        ] as const) {
            const page = await browser.newPage({ viewport: { width: layout.width, height: layout.height } });
            await page.setContent(html);
            await page.waitForTimeout(280);
            await page.screenshot({ path: path.join(shotDir, `toast-variants-dark-${layout.name}.png`), fullPage: false });
            await page.close();
        }
    } finally {
        await browser.close();
    }
});