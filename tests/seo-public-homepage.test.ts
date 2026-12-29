import assert from 'node:assert/strict';
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PublicMarketingLayout from '../app/(public)/layout';
import PublicMarketingHomePage from '../app/(public)/home/page';
import { decideAccess, isPublicPath } from '../lib/auth/access';
import { isProductionSeoHost, shouldNoIndexSeoHost } from '../lib/seo/hosts';
import { withStagingSeoHeaders } from '../lib/seo/middleware-headers';
import {
    TEVU_FORBIDDEN_MARKETING_TERMS,
    TEVU_HOME_CANONICAL,
    TEVU_HOME_META_DESCRIPTION,
    TEVU_HOME_TITLE,
    TEVU_JSON_LD,
    TEVU_ROBOTS_TXT,
} from '../lib/seo/site';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

async function withMarketingStaticServer<T>(handler: (baseUrl: string) => Promise<T>): Promise<T> {
    const server = createServer((req, res) => {
        try {
            const url = new URL(req.url ?? '/', 'http://127.0.0.1');
            const pathname = decodeURIComponent(url.pathname);
            let filePath: string;
            if (pathname === '/' || pathname === '') {
                filePath = path.join(root, '.tmp/seo-marketing-home.html');
            } else if (pathname.startsWith('/assets/') || pathname.startsWith('/brand/')) {
                filePath = path.join(root, 'public', pathname);
            } else {
                filePath = path.join(root, pathname.replace(/^\//, ''));
            }
            if (!filePath.startsWith(root) || !existsSync(filePath) || statSync(filePath).isDirectory()) {
                res.statusCode = 404;
                res.end('Not found');
                return;
            }
            const ext = path.extname(filePath).toLowerCase();
            const type =
                ext === '.png'
                    ? 'image/png'
                    : ext === '.jpg' || ext === '.jpeg'
                      ? 'image/jpeg'
                      : ext === '.webp'
                        ? 'image/webp'
                        : ext === '.svg'
                          ? 'image/svg+xml'
                          : ext === '.css'
                            ? 'text/css'
                            : 'text/html';
            res.setHeader('Content-Type', type);
            createReadStream(filePath).pipe(res);
        } catch {
            res.statusCode = 500;
            res.end('Error');
        }
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') {
        server.close();
        throw new Error('static server failed to bind');
    }
  const baseUrl = `http://127.0.0.1:${address.port}`;
    try {
        return await handler(baseUrl);
    } finally {
        await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    }
}

function readNextBuiltCss() {
    const cssDir = path.join(root, '.next/static/css');
    const chunks = readdirSync(cssDir)
        .filter((name) => name.endsWith('.css'))
        .sort()
        .map((name) => readFileSync(path.join(cssDir, name), 'utf8'));
    assert.ok(chunks.length > 0, 'run next build before playwright screenshots');
    return chunks.join('\n');
}

test('public SEO routes bypass auth redirects', () => {
    for (const pathname of ['/', '/robots.txt', '/sitemap.xml', '/home'] as const) {
        const decision = decideAccess({ authenticated: false, role: null, pathname });
        assert.equal(decision.allow, true, pathname);
    }
    assert.equal(isPublicPath('/'), false);
    assert.equal(isPublicPath('/robots.txt'), true);
});

test('staging host guard attaches X-Robots-Tag and production omits it', () => {
    assert.equal(isProductionSeoHost('tevu.app'), true);
    assert.equal(isProductionSeoHost('www.tevu.app'), true);
    assert.equal(shouldNoIndexSeoHost('tevu.app'), false);
    assert.equal(shouldNoIndexSeoHost('www.tevu.app'), false);
    assert.equal(shouldNoIndexSeoHost('dev.tevu.app'), true);
    assert.equal(shouldNoIndexSeoHost('tevu-git-dev.vercel.app'), true);
    assert.equal(shouldNoIndexSeoHost('localhost'), true);

    const { NextRequest, NextResponse } = require('next/server') as typeof import('next/server');
    const preview = new NextRequest('https://dev.tevu.app/', { headers: { host: 'dev.tevu.app' } });
    const tagged = withStagingSeoHeaders(preview, NextResponse.next());
    assert.equal(tagged.headers.get('X-Robots-Tag'), 'noindex, nofollow');

    const prod = new NextRequest('https://tevu.app/', { headers: { host: 'tevu.app' } });
    const clean = withStagingSeoHeaders(prod, NextResponse.next());
    assert.equal(clean.headers.get('X-Robots-Tag'), null);
});

test('robots.txt and sitemap.xml route handlers return HTTP 200 bodies', async () => {
    const { GET: robots } = await import('../app/robots.txt/route');
    const { GET: sitemap } = await import('../app/sitemap.xml/route');
    const robotsRes = robots();
    const sitemapRes = sitemap();
    assert.equal(robotsRes.status, 200);
    assert.equal(sitemapRes.status, 200);
    const robotsBody = await robotsRes.text();
    const sitemapBody = await sitemapRes.text();
    assert.equal(robotsBody.trim(), TEVU_ROBOTS_TXT.trim());
    assert.match(robotsBody, /Sitemap: https:\/\/tevu\.app\/sitemap\.xml/);
    assert.match(sitemapBody, /<loc>https:\/\/tevu\.app\/<\/loc>/);
    assert.match(sitemapBody, /<loc>https:\/\/tevu\.app\/docs<\/loc>/);
});

test('marketing homepage HTML includes metadata constants, JSON-LD, and no forbidden terms', () => {
    const pageHtml = renderToStaticMarkup(createElement(PublicMarketingHomePage));
    const combined = pageHtml;
    const middleware = read('middleware.ts');
    assert.match(middleware, /!user && pathname === '\/'/);
    assert.match(middleware, /url\.pathname = '\/home'/);

    assert.match(combined, /Tevu \(tevu\.app\) is a U\.S\.-based multi-tenant trucking/);
    assert.match(combined, /Sign In/);
    assert.match(combined, /Start Free Trial/);
    const lockupCount = (combined.match(/data-tevu-lockup/g) ?? []).length;
    assert.ok(lockupCount >= 2, 'header and footer light lockups');
    assert.doesNotMatch(combined, /href="\/docs"[^>]*>[\s\S]*?<\/header>/);
    assert.match(combined, /id="features"/);
    assert.match(combined, /data-marketing-header/);
    assert.match(combined, /sticky\s+top-0/);
    assert.match(combined, /id="showcase"/);
    assert.match(combined, /hero-dashboard-light\.jpg/);
    assert.match(combined, /tevu\.app\/dashboard/);
    assert.doesNotMatch(read('components/marketing/marketing-product-showcase.tsx'), />dev</);
    assert.doesNotMatch(combined, /bg-emerald-100[^>]*>dev</);
    assert.match(combined, /hero-mobile-signin-light\.jpg/);
    assert.match(combined, /bruno-stage1\.png/);
    assert.ok(existsSync(path.join(root, 'public/assets/images/marketing/hero-dashboard-light.jpg')));
    assert.ok(existsSync(path.join(root, 'public/assets/images/marketing/hero-mobile-signin-light.jpg')));
    assert.ok(existsSync(path.join(root, 'public/assets/images/bruno/bruno-stage1.png')));
    assert.match(combined, /id="bruno-ai"/);

    assert.match(pageHtml, /application\/ld\+json/);
    assert.match(pageHtml, /"Organization"/);
    assert.match(pageHtml, /"SoftwareApplication"/);
    assert.match(pageHtml, /https:\/\/tevu\.app\/brand\/tevu-logo\/tevu-lockup-dark-bg-transparent\.png/);

    const org = TEVU_JSON_LD['@graph'][0];
    const app = TEVU_JSON_LD['@graph'][1];
    assert.equal(org['@type'], 'Organization');
    assert.equal(app['@type'], 'SoftwareApplication');
    assert.equal(org.name, 'Tevu Inc.');
    assert.equal(app.name, 'Tevu TMS');

    const copyWithoutProductMock = combined.replace(/id="showcase"[\s\S]*?(?=id="features")/, '');
    for (const term of TEVU_FORBIDDEN_MARKETING_TERMS) {
        assert.equal(copyWithoutProductMock.includes(term), false, `forbidden term: ${term}`);
    }

    assert.equal(TEVU_HOME_TITLE, 'Tevu — Trucking TMS Software for Carriers, Fleets & BCOs | Manage Every Mile');
    assert.equal(TEVU_HOME_META_DESCRIPTION.includes('Tevu (tevu.app)'), true);
    assert.equal(TEVU_HOME_CANONICAL, 'https://tevu.app/');
});

test('playwright: public marketing homepage desktop and mobile screenshots', async () => {
    const { chromium } = await import('playwright');
    const artifactDir = '/opt/cursor/artifacts';
    mkdirSync(artifactDir, { recursive: true });
    const css = readNextBuiltCss();
    const pageMarkup = renderToStaticMarkup(createElement(PublicMarketingLayout, null, createElement(PublicMarketingHomePage)));
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${TEVU_HOME_TITLE}</title><link rel="canonical" href="${TEVU_HOME_CANONICAL}" />
<style>${css}</style></head><body>${pageMarkup}</body></html>`;
    const htmlPath = path.join(root, '.tmp/seo-marketing-home.html');
    mkdirSync(path.dirname(htmlPath), { recursive: true });
    writeFileSync(htmlPath, html);

    const browser = await chromium.launch();
    try {
        await withMarketingStaticServer(async (baseUrl) => {
        for (const { name, width, height } of [
            { name: 'seo-home-desktop-1440', width: 1440, height: 900 },
            { name: 'seo-home-mobile-390', width: 390, height: 844 },
        ] as const) {
            const context = await browser.newContext({ viewport: { width, height } });
            const page = await context.newPage();
            await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
            const layoutBeforeScroll = await page.evaluate(`
                (() => {
                  const header = document.querySelector('[data-marketing-header]');
                  const headerSignIn = document.querySelector('header [data-header-cta="sign-in"]');
                  const headerTrial = document.querySelector('header [data-header-cta="trial"]');
                  const headerStyle = header ? getComputedStyle(header) : null;
                  const visible = (el) => {
                    if (!el) return false;
                    const rect = el.getBoundingClientRect();
                    return rect.width > 2 && rect.height > 2;
                  };
                  return {
                    headerSticky: headerStyle?.position === 'sticky',
                    headerTop: headerStyle?.top === '0px',
                    headerSignInVisible: visible(headerSignIn),
                    headerTrialVisible: visible(headerTrial),
                  };
                })()
            `);
            assert.ok(layoutBeforeScroll.headerSticky, `${name}: header position sticky`);
            assert.ok(layoutBeforeScroll.headerTop, `${name}: header top-0`);
            assert.ok(layoutBeforeScroll.headerSignInVisible, `${name}: header sign-in pill visible`);

            await page.evaluate(() => window.scrollTo(0, 1200));
            const headerStuck = await page.evaluate(`
                (() => {
                  const header = document.querySelector('[data-marketing-header]');
                  if (!header) return { ok: false };
                  const rect = header.getBoundingClientRect();
                  return { ok: rect.top >= -1 && rect.top <= 1, top: rect.top };
                })()
            `);
            assert.ok(headerStuck.ok, `${name}: sticky header at scroll (top=${headerStuck.top})`);

            const layout = await page.evaluate(`
                (() => {
                  const root = document.querySelector('div.min-h-dvh.flex-col');
                  const signIn = document.querySelector('header [data-header-cta="sign-in"]');
                  const trial = document.querySelector('header [data-header-cta="trial"]');
                  const lockup = document.querySelector('[data-tevu-lockup]');
                    const showcase = document.querySelector('#showcase');
                    const dashboardHero = document.querySelector('#showcase img[alt*="fleet profit dashboard"]');
                    const mobileHero = document.querySelector('#showcase img[alt*="mobile app sign-in"]');
                    const brunoMascot = document.querySelector('#bruno-ai img[alt*="Bruno"]');
                    const feature = document.querySelector('#features li');
                  const h1 = document.querySelector('h1');
                  const visible = (el) => {
                    if (!el) return false;
                    const rect = el.getBoundingClientRect();
                    return rect.width > 2 && rect.height > 2;
                  };
                  const bg = root ? getComputedStyle(root).backgroundColor : '';
                  const overflowX = document.documentElement.scrollWidth > window.innerWidth + 1;
                  const heroDocs = Array.from(document.querySelectorAll('main a[href="/docs"]')).length;
                  const heroLoaded = (img) => {
                    if (!img) return false;
                    return img.complete && img.naturalWidth > 40 && img.naturalHeight > 40;
                  };
                  return {
                        backgroundColor: bg,
                        lockups: document.querySelectorAll('[data-tevu-lockup]').length,
                        signInVisible: visible(signIn),
                        trialVisible: visible(trial),
                        lockupVisible: visible(lockup),
                        showcaseVisible: visible(showcase),
                        dashboardHeroLoaded: heroLoaded(dashboardHero),
                        mobileHeroLoaded: heroLoaded(mobileHero),
                        brunoMascotLoaded: heroLoaded(brunoMascot),
                        featureVisible: visible(feature),
                    profitHeadline: h1 ? h1.textContent.includes('Profit') : false,
                    noHorizontalOverflow: !overflowX,
                    heroDocsCount: heroDocs,
                  };
                })()
            `);
            assert.ok(layout.backgroundColor === 'rgb(255, 255, 255)' || layout.backgroundColor === 'rgba(255, 255, 255, 1)', `${name}: light bg ${layout.backgroundColor}`);
            assert.ok(layout.lockups >= 2, `${name}: lockups`);
            assert.ok(layout.signInVisible, `${name}: header sign-in visible after scroll`);
            if (name === 'seo-home-mobile-390') {
                assert.equal(layout.trialVisible, false, `${name}: header trial hidden on mobile`);
            } else {
                assert.ok(layout.trialVisible, `${name}: header trial visible on desktop`);
            }
            assert.ok(layout.lockupVisible, `${name}: lockup visible`);
            assert.ok(layout.showcaseVisible, `${name}: product showcase`);
            assert.ok(layout.dashboardHeroLoaded, `${name}: dashboard hero image loaded`);
            assert.ok(layout.mobileHeroLoaded, `${name}: mobile hero image loaded`);
            assert.ok(layout.brunoMascotLoaded, `${name}: Bruno mascot in spotlight`);
            assert.ok(layout.featureVisible, `${name}: bento feature`);
            assert.ok(layout.profitHeadline, `${name}: profit headline`);
            assert.ok(layout.noHorizontalOverflow, `${name}: horizontal overflow`);
            assert.equal(layout.heroDocsCount, 0, `${name}: API docs not in hero/main CTAs`);
            await page.screenshot({ path: path.join(artifactDir, `${name}.png`), fullPage: true });
            await context.close();
        }
        });
    } finally {
        await browser.close();
    }
});