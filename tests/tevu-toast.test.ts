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

test('tevu toast host uses panel tokens and provider mount', () => {
    const host = read('components/elements/tevu-toast.tsx');
    assert.match(host, /role=\{isError \? 'alert' : 'status'\}/);
    assert.match(host, /z-\[70\]/);
    assert.match(host, /pointer-events-none/);
    assert.match(host, /pointer-events-auto/);
    assert.match(host, /#2889FE/);
    assert.doesNotMatch(host, /style=\{\{/);
    assert.match(read('components/layouts/provider-component.tsx'), /TevuToastHost/);
    assert.equal(TOAST_DEFAULT_DURATION_MS, 3500);
});

test('app version is 1.1.1', () => {
    assert.match(read('lib/app-version.ts'), /APP_VERSION = '1.1.1'/);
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

    const html = `<!DOCTYPE html>
<html lang="en" class="dark"><head><meta charset="utf-8"/><style>${cssInline}</style></head>
<body class="dark bg-[#060818] min-h-screen">
<div class="tevu-toast-host pointer-events-none fixed z-[70] flex flex-col gap-2 top-4 right-4 max-w-sm">
  <div class="tevu-toast-item pointer-events-auto flex items-start gap-3 rounded-md border px-4 py-3 border-success/30 bg-success-light text-success dark:border-success/40 dark:bg-success-dark-light" data-toast-variant="success"><p class="text-sm font-semibold">Load saved</p></div>
  <div class="tevu-toast-item pointer-events-auto flex items-start gap-3 rounded-md border px-4 py-3 border-danger/30 bg-danger-light text-danger dark:border-danger/40 dark:bg-danger-dark-light" data-toast-variant="error"><p class="text-sm font-semibold">Could not save</p></div>
  <div class="tevu-toast-item pointer-events-auto flex items-start gap-3 rounded-md border px-4 py-3 border-warning/30 bg-warning-light text-warning dark:border-warning/40 dark:bg-warning-dark-light" data-toast-variant="warning"><p class="text-sm font-semibold">Review required</p></div>
  <div class="tevu-toast-item pointer-events-auto flex items-start gap-3 rounded-md border px-4 py-3 border-[#2889FE]/30 bg-[#2889FE]/5 text-white-light dark:border-[#2889FE]/40 dark:bg-[#2889FE]/10" data-toast-variant="info"><p class="text-sm font-semibold">Sync started</p></div>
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
            await page.screenshot({ path: path.join(shotDir, `toast-variants-dark-${layout.name}.png`), fullPage: false });
            await page.close();
        }
    } finally {
        await browser.close();
    }
});