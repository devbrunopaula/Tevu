import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { combineReducers, configureStore } from '@reduxjs/toolkit';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';
import Header from '../components/layouts/header';
import Sidebar from '../components/layouts/sidebar';
import type { AccountSummary } from '../lib/auth/access';
import themeConfigSlice from '../store/themeConfigSlice';

const root = process.cwd();
const artifactDir = '/opt/cursor/artifacts';

const owner: AccountSummary = {
    name: 'Ada Owner',
    email: 'ada@tevu.app',
    role: 'tenant_owner',
    roleLabel: 'BCO Tenant Owner',
    avatarUrl: null,
};

const router = {
    back() {},
    forward() {},
    refresh() {},
    push() {},
    replace() {},
    prefetch() {},
};

function readNextBuiltCss() {
    const cssDir = path.join(root, '.next/static/css');
    const chunks = readdirSync(cssDir)
        .filter((name) => name.endsWith('.css'))
        .map((name) => readFileSync(path.join(cssDir, name), 'utf8'));
    assert.ok(chunks.length > 0, 'missing .next/static/css — run npm run build first');
    return chunks.join('\n');
}

function dashboardShellHtml({ width, expanded, dark }: { width: number; expanded: boolean; dark: boolean }) {
    const isolated = configureStore({
        reducer: combineReducers({ themeConfig: themeConfigSlice }),
    });
    const headerMarkup = renderToStaticMarkup(
        createElement(
            PathnameContext.Provider,
            { value: '/' },
            createElement(
                AppRouterContext.Provider,
                { value: router as never },
                createElement(Provider, { store: isolated }, createElement(Header, { account: owner })),
            ),
        ),
    );
    const sidebarMarkup = renderToStaticMarkup(
        createElement(
            PathnameContext.Provider,
            { value: '/' },
            createElement(
                AppRouterContext.Provider,
                { value: router as never },
                createElement(Provider, { store: isolated }, createElement(Sidebar, { account: owner })),
            ),
        ),
    );
    const cssInline = readNextBuiltCss();
    const shell = `collapsible-vertical${expanded ? ' toggle-sidebar' : ''}`;
  const mdSidebar =
        width >= 768
            ? `
.collapsible-vertical .sidebar { width: ${expanded ? 260 : 100}px !important; transform: translateX(0) !important; }
.collapsible-vertical .main-container .main-content { margin-left: ${expanded ? 260 : 100}px !important; width: calc(100% - ${expanded ? 260 : 100}px) !important; }
`
            : `
.collapsible-vertical .sidebar { transform: translateX(-100%) !important; }
`;
    return `<!DOCTYPE html>
<html lang="en"${dark ? ' class="dark"' : ''}><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>${cssInline}\n${mdSidebar}</style></head>
<body class="${dark ? 'dark bg-black' : 'bg-white'}" style="margin:0">
<div class="main-section ${shell} relative w-full max-w-full overflow-x-clip">
  <div class="collapsible-vertical main-container min-h-screen w-full min-w-0 max-w-full overflow-x-clip">
    ${sidebarMarkup}
    <div class="main-content flex min-w-0 max-w-full flex-col">${headerMarkup}</div>
  </div>
</div>
</body></html>`;
}

function visibleLogoCounts() {
    return `
(() => {
  const visible = (sel) => {
    let n = 0;
    for (const el of document.querySelectorAll(sel)) {
      const r = el.getBoundingClientRect();
      if (r.width > 2 && r.height > 2) n++;
    }
    return n;
  };
  const headerMarks = visible('.horizontal-logo [data-tevu-t-mark]');
  const headerLockups = visible('.horizontal-logo [data-tevu-lockup]');
  const sidebarMarks = visible('.sidebar .main-logo [data-tevu-t-mark]');
  const sidebarLockups = visible('.sidebar .main-logo [data-tevu-lockup]');
  const headerLogoKinds = (headerMarks > 0 ? 1 : 0) + (headerLockups > 0 ? 1 : 0);
  const sidebarLogoKinds = (sidebarMarks > 0 ? 1 : 0) + (sidebarLockups > 0 ? 1 : 0);
  return { headerMarks, headerLockups, sidebarMarks, sidebarLockups, headerLogoKinds, sidebarLogoKinds };
})()`;
}

test('TevuHorizontalLockup theme variants do not force block display that overrides hidden', () => {
    const source = readFileSync(path.join(root, 'components/brand/tevu-mark.tsx'), 'utf8');
    assert.doesNotMatch(source, /dark:block/);
    assert.doesNotMatch(source, /block dark:hidden/);
});

test('playwright: one logo in top chrome at phone, iPad, and desktop (light + dark)', async () => {
    const { chromium } = await import('playwright');
    mkdirSync(artifactDir, { recursive: true });
    mkdirSync(path.join(root, '.tmp'), { recursive: true });

    const browser = await chromium.launch();
    try {
        const viewports = [
            { width: 390, height: 844, name: 'header-phone-390', expanded: false },
            { width: 768, height: 1024, name: 'header-ipad-768', expanded: false },
            { width: 1024, height: 768, name: 'header-ipad-1024', expanded: false },
            { width: 1440, height: 900, name: 'header-desktop-1440', expanded: true },
        ] as const;

        for (const { width, height, name, expanded } of viewports) {
            for (const dark of [false, true] as const) {
                const context = await browser.newContext({
                    viewport: { width, height },
                    colorScheme: dark ? 'dark' : 'light',
                });
                const page = await context.newPage();
                const htmlPath = path.join(root, `.tmp/${name}-${dark ? 'dark' : 'light'}.html`);
                writeFileSync(htmlPath, dashboardShellHtml({ width, expanded, dark }));
                await page.goto(`file://${htmlPath}`);

                const counts = await page.evaluate(visibleLogoCounts());
                if (width < 768) {
                    assert.equal(counts.headerLogoKinds, 1, `${name} ${dark ? 'dark' : 'light'}: header should show exactly one logo kind`);
                    assert.equal(counts.headerMarks, 1, `${name}: standalone T-mark only`);
                    assert.equal(counts.headerLockups, 0, `${name}: no horizontal lockup beside T-mark`);
                    const avatarBox = await page.locator('button.group.relative.block').first().boundingBox();
                    assert.ok(avatarBox, `${name}: profile avatar trigger visible`);
                    assert.ok(avatarBox.x + avatarBox.width <= width + 1, `${name}: avatar clipped off-screen (${avatarBox.x + avatarBox.width} > ${width})`);
                } else {
                    assert.ok(counts.headerLogoKinds <= 1, `${name}: header never stacks T-mark and lockup`);
                    assert.ok(counts.sidebarLogoKinds <= 1, `${name}: sidebar never stacks T-mark and lockup`);
                    assert.ok(
                        counts.headerLogoKinds + counts.sidebarLogoKinds >= 1,
                        `${name}: at least one logo visible in chrome`,
                    );
                }

                const screenshotPath = path.join(
                    artifactDir,
                    dark ? `${name}.png` : `${name}-light.png`,
                );
                await page.screenshot({ path: screenshotPath, fullPage: false });
                await context.close();
            }
        }
    } finally {
        await browser.close();
    }
});