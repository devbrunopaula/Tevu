import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = process.cwd();
const templateDir = path.join(root, 'supabase/templates');

function readTemplate(name: string) {
    return readFileSync(path.join(templateDir, name), 'utf8');
}

const AUTH_TEMPLATES = ['confirmation.html', 'recovery.html', 'magic_link.html', 'invite.html'] as const;

test('supabase auth templates use a single-line Tevu footer only', () => {
    for (const file of AUTH_TEMPLATES) {
        const html = readTemplate(file);
        assert.match(html, /© 2027 Tevu/, file);
        assert.doesNotMatch(html, /built for trucking/i, file);
        assert.doesNotMatch(html, /built independently/i, file);
        assert.doesNotMatch(html, /unsubscribe/i, file);
        assert.doesNotMatch(html, /tracking/i, file);
        assert.match(html, /\{\{ \.ConfirmationURL \}\}/, file);
    }
});

test('playwright: confirmation email preview screenshot', async () => {
    const { chromium } = await import('playwright');
    const artifactDir = '/opt/cursor/artifacts';
    mkdirSync(artifactDir, { recursive: true });
    const preview = readTemplate('confirmation.html').replace('{{ .ConfirmationURL }}', 'https://tevu.app/auth/callback?example=1').replace('{{ .Email }}', 'owner@carrier.com');
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 640, height: 900 } });
        await page.setContent(preview);
        await page.screenshot({ path: path.join(artifactDir, 'signup-confirmation-email-footer.png'), fullPage: true });
    } finally {
        await browser.close();
    }
});