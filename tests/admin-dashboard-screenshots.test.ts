import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = process.cwd();
const artifactDir = '/opt/cursor/artifacts';

async function waitForHttpOk(url: string, attempts = 80, intervalMs = 500): Promise<void> {
    for (let i = 0; i < attempts; i += 1) {
        try {
            const response = await fetch(url, { redirect: 'manual' });
            if (response.status < 500) {
                return;
            }
        } catch {
            // not ready
        }
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
    throw new Error(`Timed out waiting for ${url}`);
}

async function resolveAppBaseUrl(): Promise<{ baseUrl: string; stop?: () => Promise<void> }> {
    const external = process.env.PLAYWRIGHT_BASE_URL?.trim();
    if (external) {
        return { baseUrl: external.replace(/\/$/, '') };
    }
    const port = Number(process.env.PLAYWRIGHT_APP_PORT ?? '4013');
    const baseUrl = `http://127.0.0.1:${port}`;
    const child: ChildProcess = spawn('npx', ['next', 'dev', '-p', String(port)], {
        cwd: root,
        env: { ...process.env, PORT: String(port) },
        stdio: 'pipe',
    });
    await waitForHttpOk(`${baseUrl}/auth/login`);
    return {
        baseUrl,
        stop: async () => {
            child.kill('SIGTERM');
        },
    };
}

test('playwright: Admin Dashboard charts at 1440, 1024, 390, and 375 in light and dark', async (t) => {
    const email = process.env.ADMIN_SCREENSHOT_EMAIL?.trim();
    const password = process.env.ADMIN_SCREENSHOT_PASSWORD?.trim();
    if (!email || !password) {
        t.skip('ADMIN_SCREENSHOT_EMAIL and ADMIN_SCREENSHOT_PASSWORD are required for live dashboard screenshots.');
        return;
    }
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
        t.skip('Supabase public env is required for live dashboard screenshots.');
        return;
    }

    mkdirSync(artifactDir, { recursive: true });
    const { chromium } = await import('playwright');
    const app = await resolveAppBaseUrl();
    const browser = await chromium.launch();
    try {
        for (const theme of ['light', 'dark'] as const) {
            for (const viewport of [
                { name: '1440', width: 1440, height: 1100 },
                { name: '1024', width: 1024, height: 1100 },
                { name: '390', width: 390, height: 1200 },
                { name: '375', width: 375, height: 1200 },
            ] as const) {
                const context = await browser.newContext({
                    viewport: { width: viewport.width, height: viewport.height },
                    colorScheme: theme,
                });
                const page = await context.newPage();
                await page.addInitScript((mode) => {
                    localStorage.setItem('theme', mode);
                    document.documentElement.classList.toggle('dark', mode === 'dark');
                }, theme);
                await page.goto(`${app.baseUrl}/auth/login`, { waitUntil: 'networkidle' });
                await page.fill('#email', email);
                await page.fill('#password', password);
                await page.click('button[type="submit"]');
                await page.waitForURL(/\/admin/, { timeout: 30000 });
                await page.goto(`${app.baseUrl}/admin`, { waitUntil: 'networkidle' });
                await page.getByRole('heading', { name: 'Admin Dashboard' }).waitFor({ timeout: 20000 });
                await page.evaluate((mode) => {
                    document.documentElement.classList.toggle('dark', mode === 'dark');
                    document.body.classList.toggle('dark', mode === 'dark');
                    document.body.setAttribute('data-color-scheme', mode);
                }, theme);
                await page.waitForFunction(
                    () => {
                        const titles = ['MRR trend', 'New signups per week', 'Accounts by status', 'Churn & past due'];
                        return titles.every((title) => {
                            const heading = [...document.querySelectorAll('h2')].find((node) => node.textContent === title);
                            const svg = heading?.closest('section')?.querySelector('.apexcharts-svg');
                            return Boolean(svg && Number(svg.getAttribute('width')) > 40 && svg.clientWidth > 40);
                        });
                    },
                    { timeout: 30000 },
                );
                await page.waitForTimeout(600);
                const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
                assert.equal(overflow, false, `${viewport.name} ${theme} has horizontal scroll`);
                const funnelPercents = await page.evaluate(() => {
                    const heading = [...document.querySelectorAll('h2')].find((node) => node.textContent === 'Trial-to-paid conversion');
                    const rows = [...(heading?.closest('section')?.querySelectorAll('.funnel-share') ?? [])].map((node) => node.textContent ?? '');
                    return rows.flatMap((text) => [...text.matchAll(/(\d+)%/g)].map((match) => Number(match[1])));
                });
                assert.ok(funnelPercents.length >= 6, `${viewport.name} ${theme} funnel shares are missing`);
                assert.ok(funnelPercents.every((value) => value <= 100), `${viewport.name} ${theme} funnel percent exceeded 100`);
                const pickerAligned = await page.evaluate(() => {
                    return [...document.querySelectorAll('section.panel')]
                        .filter((section) => section.querySelector('[aria-label$="period"]'))
                        .every((section) => {
                            const title = section.querySelector('h2');
                            const picker = section.querySelector('[aria-label$="period"]');
                            if (!title || !picker) {
                                return false;
                            }
                            return Math.abs(title.getBoundingClientRect().top - picker.getBoundingClientRect().top) < 12;
                        });
                });
                assert.equal(pickerAligned, true, `${viewport.name} ${theme} period picker wrapped below the title`);
                await page.screenshot({
                    path: path.join(artifactDir, `admin-dashboard-${viewport.name}-${theme}.png`),
                    fullPage: true,
                });
                await context.close();
            }
        }
    } finally {
        await browser.close();
        await app.stop?.();
    }
});
