import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = process.cwd();
const marketingHtml = path.join(root, 'marketing/index.html');
const artifactDir = '/opt/cursor/artifacts';

test('marketing cover uses Option B lockup SVG instead of legacy wordmark PNG', () => {
    const html = readFileSync(marketingHtml, 'utf8');
    assert.match(html, /tevu-lockup-dark-bg\.svg/);
    assert.match(html, /data-tevu-lockup/);
    assert.match(html, /class="hero-lockup"/);
    assert.doesNotMatch(html, /tevu-wordmark\.png/);
});

test('playwright: marketing landing shows one hero lockup at phone and desktop', async () => {
    const { chromium } = await import('playwright');
    const { mkdirSync } = await import('node:fs');
    mkdirSync(artifactDir, { recursive: true });

    const browser = await chromium.launch();
    try {
        for (const { width, height, name } of [
            { width: 390, height: 844, name: 'marketing-phone-390' },
            { width: 768, height: 1024, name: 'marketing-ipad-768' },
            { width: 1024, height: 768, name: 'marketing-ipad-1024' },
            { width: 1440, height: 900, name: 'marketing-desktop-1440' },
        ] as const) {
            const context = await browser.newContext({ viewport: { width, height }, colorScheme: 'light' });
            const page = await context.newPage();
            await page.goto(`file://${marketingHtml}`);

            const stats = await page.evaluate(`
                (() => {
                  const visible = (el) => {
                    const r = el.getBoundingClientRect();
                    return r.width > 2 && r.height > 2;
                  };
                  let heroLockups = 0;
                  for (const el of document.querySelectorAll('[data-tevu-lockup]')) {
                    if (visible(el)) heroLockups++;
                  }
                  const signIn = document.querySelector('.signin');
                  const tagline = document.querySelector('.tagline');
                  return {
                    heroLockups,
                    hasSignIn: signIn ? visible(signIn) : false,
                    hasTagline: tagline ? visible(tagline) : false,
                  };
                })()
            `);

            assert.equal(stats.heroLockups, 1, `${name}: exactly one visible Option B hero lockup`);
            assert.ok(stats.hasSignIn, `${name}: sign-in control visible`);
            assert.ok(stats.hasTagline, `${name}: tagline visible`);

            await page.screenshot({ path: path.join(artifactDir, `${name}.png`), fullPage: false });
            await context.close();
        }
    } finally {
        await browser.close();
    }
});