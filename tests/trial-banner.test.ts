import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TrialStatusBanner, trialBannerCopy } from '../components/layouts/trial-status-banner';
import { setLocale, translate } from '../i18n';
import { snapshotFromBillingRow, type SubscriptionSnapshot } from '../lib/billing/subscription';
import { canSeeTrialBanner, TRIAL_BANNER_UPGRADE_HREF, trialBannerFromSnapshot, trialBannerModel, trialDaysRemaining, type TrialBannerModel } from '../lib/billing/trial-banner';
import type { AppRole } from '../lib/auth/access';

const NOW = new Date('2026-12-19T00:00:00.000Z');
const PRICES = { solo: 'price_solo', fleet: 'price_fleet', enterprise: 'price_enterprise' };

function endsInDays(days: number, extraMs = 0): string {
    return new Date(NOW.getTime() + days * 86_400_000 + extraMs).toISOString();
}

function model(input: { role?: AppRole; status?: SubscriptionSnapshot['status']; planTier?: SubscriptionSnapshot['planTier']; trialEndsAt?: string | null }) {
    return trialBannerModel({
        role: input.role ?? 'tenant_owner',
        status: input.status === undefined ? 'trialing' : input.status,
        planTier: input.planTier === undefined ? 'fleet' : input.planTier,
        trialEndsAt: input.trialEndsAt === undefined ? endsInDays(14) : input.trialEndsAt,
        now: NOW,
    });
}

function markup(trial: TrialBannerModel | null) {
    const pill = renderToStaticMarkup(createElement(TrialStatusBanner, { trial, placement: 'pill' }));
    const bar = renderToStaticMarkup(createElement(TrialStatusBanner, { trial, placement: 'bar' }));
    return `${pill}${bar}`;
}

test('the trial banner is visible only while the subscription is trialing', () => {
    const trialing = model({ status: 'trialing' });
    assert.ok(trialing);
    assert.equal(trialing.desktopLabel, 'Free Trial · 14 days left');

    for (const status of ['active', 'canceled', 'past_due', 'unpaid', 'paused', 'incomplete', 'incomplete_expired'] as const) {
        assert.equal(model({ status }), null, status);
    }
    assert.equal(model({ status: null }), null);

    const activeRow = snapshotFromBillingRow({ stripe_price_id: 'price_fleet', subscription_status: 'active', trial_ends_at: endsInDays(14), stripe_customer_id: 'cus_secret' }, PRICES);
    assert.equal(trialBannerFromSnapshot('tenant_owner', activeRow, NOW), null);
    const canceledRow = snapshotFromBillingRow({ stripe_price_id: 'price_fleet', subscription_status: 'canceled', trial_ends_at: endsInDays(2) }, PRICES);
    assert.equal(trialBannerFromSnapshot('tenant_owner', canceledRow, NOW), null);
    const missingRow = snapshotFromBillingRow(null, PRICES);
    assert.equal(trialBannerFromSnapshot('tenant_owner', missingRow, NOW), null);
    assert.equal(missingRow.status, null);
});

test('company drivers and office staff never see the banner; owners and super admins do', () => {
    assert.equal(canSeeTrialBanner('driver'), false);
    assert.equal(canSeeTrialBanner('dispatcher'), false);
    assert.equal(canSeeTrialBanner('unassigned'), false);
    assert.equal(canSeeTrialBanner('tenant_owner'), true);
    assert.equal(canSeeTrialBanner('platform_super_admin'), true);

    assert.equal(model({ role: 'driver' }), null);
    assert.equal(model({ role: 'dispatcher' }), null);
    assert.equal(model({ role: 'unassigned' }), null);

    const owner = model({ role: 'tenant_owner', planTier: 'solo' });
    const admin = model({ role: 'platform_super_admin', planTier: 'enterprise' });
    assert.ok(owner);
    assert.ok(admin);
    assert.equal(owner.desktopLabel, 'Free Trial · 14 days left');
    assert.equal(admin.desktopLabel, 'Free Trial · 14 days left');
    assert.equal(owner.upgradeHref, '/users/profile?tab=subscription');
    assert.equal(admin.upgradeHref, TRIAL_BANNER_UPGRADE_HREF);
});

test('days remaining switches to the urgent state at 3 days left, including the last day', () => {
    assert.equal(trialDaysRemaining(endsInDays(14), NOW), 14);
    assert.equal(trialDaysRemaining(endsInDays(4), NOW), 4);
    assert.equal(trialDaysRemaining(endsInDays(3), NOW), 3);
    assert.equal(trialDaysRemaining(endsInDays(3, 1), NOW), 4);
    assert.equal(trialDaysRemaining(endsInDays(2, 86_400_000 - 1), NOW), 3);
    assert.equal(trialDaysRemaining(endsInDays(1), NOW), 1);
    assert.equal(trialDaysRemaining(endsInDays(0), NOW), 0);
    assert.equal(trialDaysRemaining(endsInDays(-2), NOW), 0);
    assert.equal(trialDaysRemaining(null, NOW), null);
    assert.equal(trialDaysRemaining('not-a-date', NOW), null);

    const comfortable = model({ trialEndsAt: endsInDays(4) });
    assert.ok(comfortable);
    assert.equal(comfortable.urgent, false);
    assert.equal(comfortable.daysLeft, 4);
    assert.equal(comfortable.desktopLabel, 'Free Trial · 4 days left');
    assert.equal(comfortable.mobileLabel, 'Free Trial · 4 days left');

    const boundary = model({ trialEndsAt: endsInDays(3) });
    assert.ok(boundary);
    assert.equal(boundary.urgent, true);
    assert.equal(boundary.daysLeft, 3);
    assert.equal(boundary.desktopLabel, 'Free Trial · 3 days left');
    assert.equal(boundary.mobileLabel, 'Free trial ends in 3 days');

    const ending = model({ trialEndsAt: endsInDays(2), planTier: 'fleet' });
    assert.ok(ending);
    assert.equal(ending.urgent, true);
    assert.equal(ending.desktopLabel, 'Free Trial · 2 days left');
    assert.equal(ending.mobileLabel, 'Free trial ends in 2 days');

    const tomorrow = model({ trialEndsAt: endsInDays(1) });
    assert.ok(tomorrow);
    assert.equal(tomorrow.desktopLabel, 'Free Trial · 1 day left');
    assert.equal(tomorrow.mobileLabel, 'Free trial ends in 1 day');

    const lastDay = model({ trialEndsAt: endsInDays(0) });
    assert.ok(lastDay);
    assert.equal(lastDay.urgent, true);
    assert.equal(lastDay.daysLeft, 0);
    assert.equal(lastDay.desktopLabel, 'Free Trial · 0 days left');
    assert.equal(lastDay.mobileLabel, 'Free trial ends in 0 days');

    const stillTrialingAfterEnd = model({ trialEndsAt: endsInDays(-1) });
    assert.ok(stillTrialingAfterEnd);
    assert.equal(stillTrialingAfterEnd.daysLeft, 0);
    assert.equal(stillTrialingAfterEnd.urgent, true);

    const fromBilling = snapshotFromBillingRow(
        {
            stripe_customer_id: 'cus_secret',
            stripe_price_id: 'price_fleet',
            subscription_status: 'trialing',
            trial_ends_at: endsInDays(2),
        },
        PRICES,
    );
    const billed = trialBannerFromSnapshot('tenant_owner', fromBilling, NOW);
    assert.ok(billed);
    assert.equal(billed.planName, 'Fleet');
    assert.equal(billed.daysLeft, 2);
    assert.equal(billed.urgent, true);
    assert.equal(JSON.stringify(billed).includes('cus_secret'), false);
    assert.equal(JSON.stringify(billed).includes('price_fleet'), false);
});

test('rendered banner links to the subscription tab and never names the payment provider', () => {
    const hidden = markup(null);
    assert.equal(hidden, '');

    const calm = model({ trialEndsAt: endsInDays(14) });
    const calmHtml = markup(calm);
    assert.equal((calmHtml.match(/href="\/users\/profile\?tab=subscription"/g) || []).length, 2);
    assert.match(calmHtml, /data-trial-banner="pill"/);
    assert.match(calmHtml, /data-trial-banner="bar"/);
    assert.match(calmHtml, /data-trial-state="default"/);
    assert.match(calmHtml, /Free Trial · 14 days left/);
    const calmPill = calmHtml.match(/<div[^>]*data-trial-banner="pill"[^>]*>/)?.[0] ?? '';
    const calmBar = calmHtml.match(/<div[^>]*data-trial-banner="bar"[^>]*>/)?.[0] ?? '';
    assert.match(calmPill, /w-auto/);
    assert.match(calmPill, /inline-flex/);
    assert.match(calmPill, /shrink-0/);
    assert.match(calmPill, /whitespace-nowrap/);
    assert.match(calmPill, /px-2/);
    assert.match(calmPill, /py-0\.5/);
    assert.match(calmPill, /lg:px-3/);
    assert.match(calmPill, /lg:py-1/);
    assert.match(calmPill, /gap-1\.5/);
    assert.match(calmPill, /lg:gap-2\.5/);
    assert.match(calmHtml, /text-\[11px\] font-bold lg:text-xs/);
    assert.match(calmPill, /md:inline-flex/);
    assert.doesNotMatch(calmPill, /(?:^|[\s"])(?:flex-1|w-full|xl:flex)(?:[\s"])/);
    assert.match(calmPill, /bg-\[#FEF2F2\]/);
    assert.match(calmPill, /border-\[#FECACA\]/);
    assert.match(calmPill, /text-\[#B91C1C\]/);
    assert.match(calmPill, /dark:bg-\[#3A171B\]/);
    assert.match(calmPill, /dark:text-\[#FECACA\]/);
    assert.match(calmBar, /md:hidden/);
    assert.match(calmBar, /max-w-full/);
    assert.doesNotMatch(calmBar, /xl:hidden/);
    assert.match(calmHtml, /h-\[28px\]/);
    assert.match(calmHtml, /h-\[44px\]/);
    assert.match(calmHtml, /trial-status-clock\.svg/);
    assert.match(calmHtml, /trial-status-arrow\.svg/);
    assert.equal(calmHtml.includes('trial-status-clock-urgent.svg'), false);
    assert.equal(/stripe/i.test(calmHtml), false);
    assert.equal(calmHtml.includes('ends in'), false);

    const urgent = model({ trialEndsAt: endsInDays(2) });
    const urgentHtml = markup(urgent);
    assert.equal((urgentHtml.match(/href="\/users\/profile\?tab=subscription"/g) || []).length, 2);
    assert.match(urgentHtml, /data-trial-state="ending-soon"/);
    assert.match(urgentHtml, /Free Trial · 2 days left/);
    assert.match(urgentHtml, /Free trial ends in 2 days/);
    assert.match(urgentHtml, /bg-\[#FEE2E2\]/);
    assert.match(urgentHtml, /border-\[#DC2626\]/);
    assert.match(urgentHtml, /text-\[#991B1B\]/);
    assert.match(urgentHtml, /dark:bg-\[#451414\]/);
    assert.match(urgentHtml, /trial-status-clock-urgent\.svg/);
    assert.match(urgentHtml, /h-\[44px\]/);
    assert.equal(/stripe/i.test(urgentHtml), false);
    assert.equal(urgentHtml.includes('cus_'), false);
});

test('the header pill stays compact on tablet portrait and restores comfortable sizing at lg', () => {
    const banner = readFileSync(path.join(process.cwd(), 'components/layouts/trial-status-banner.tsx'), 'utf8');
    const pillShell = banner.match(/placement === 'pill'[\s\S]*?return \([\s\S]*?className=\{`([^`]+)`\}/)?.[1] ?? '';
    assert.match(pillShell, /px-2 py-0\.5/);
    assert.match(pillShell, /lg:px-3 lg:py-1/);
    assert.match(pillShell, /gap-1\.5/);
    assert.match(pillShell, /lg:gap-2\.5/);
    assert.match(banner, /text-\[11px\] font-bold lg:text-xs/);
});

test('the shell centers the compact pill in the top bar, keeps the bar under it on small screens, and the dashboard padding', () => {
    const banner = readFileSync(path.join(process.cwd(), 'components/layouts/trial-status-banner.tsx'), 'utf8');
    assert.match(banner, /md:inline-flex/);
    assert.match(banner, /md:hidden/);
    assert.match(banner, /getTranslation/);
    assert.doesNotMatch(banner, /xl:(?:flex|hidden|inline-flex)/);
    const header = readFileSync(path.join(process.cwd(), 'components/layouts/header.tsx'), 'utf8');
    const search = header.indexOf('data-topbar-item="search"');
    const slot = header.indexOf('data-trial-slot="center"');
    const pill = header.indexOf('placement="pill"');
    const theme = header.indexOf('data-topbar-item="theme"');
    const bar = header.indexOf('placement="bar"');
    const menu = header.indexOf('<ul className="horizontal-menu');
    assert.ok(search > -1 && slot > search && pill > slot && pill < theme, 'desktop pill is centered after search and before the trailing controls');
    assert.match(header, /md:grid-cols-\[minmax\(0,1fr\)_auto_minmax\(0,1fr\)\]/);
    assert.match(header, /hidden shrink-0 md:col-start-2 md:flex md:items-center md:justify-self-center/);
    assert.match(header, /gap-1\.5/);
    assert.match(header, /sm:gap-2/);
    assert.doesNotMatch(header, /gap-4/);
    assert.doesNotMatch(header, /toggle-sidebar/);
    assert.ok(bar > theme && bar < menu, 'mobile bar sits under the top row');
    assert.match(header, /AccountAvatar/);
    assert.doesNotMatch(header, /max-w-\[9rem\]/);
    assert.equal(/stripe/i.test(header), false);

    const css = readFileSync(path.join(process.cwd(), 'styles/tailwind.css'), 'utf8');
    assert.match(css, /\.main-container \.main-content \{[^}]*lg:ltr:ml-\[260px\]/);
    assert.match(css, /\.vertical\.toggle-sidebar \.main-container \.main-content \{[^}]*ltr:ml-0/);
    assert.match(css, /\.vertical\.hide-left-nav \.main-container \.main-content \{[^}]*lg:ltr:ml-0/);

    const layout = readFileSync(path.join(process.cwd(), 'app/(defaults)/layout.tsx'), 'utf8');
    assert.match(layout, /canSeeTrialBanner/);
    assert.match(layout, /loadTenantSubscription/);
    assert.match(layout, /trialBannerFromSnapshot/);
    assert.equal(/stripe/i.test(layout), false);

    const content = readFileSync(path.join(process.cwd(), 'components/layouts/content-animation.tsx'), 'utf8');
    assert.match(content, /p-6/);
});

test('trial banner copy is translated in en, pt, and es, including the last day and Upgrade', () => {
    const keys = [
        'trial_banner_free',
        'trial_banner_free_status',
        'trial_banner_free_ends_today',
        'trial_banner_free_ends_in',
        'trial_banner_plan',
        'trial_banner_plain',
        'trial_banner_plan_status',
        'trial_banner_status',
        'trial_days_left',
        'trial_day_left',
        'trial_ends_today',
        'trial_banner_ends_today',
        'trial_banner_ends_in',
        'trial_banner_plain_ends_in',
        'trial_days',
        'trial_day',
        'upgrade',
        'plan_name_solo',
        'plan_name_fleet',
        'plan_name_enterprise',
    ];
    for (const locale of ['en', 'pt', 'es'] as const) {
        const file = JSON.parse(readFileSync(path.join(process.cwd(), 'public/locales', `${locale}.json`), 'utf8')) as Record<string, string>;
        for (const key of keys) {
            assert.equal(typeof file[key], 'string', `${locale}.${key}`);
            assert.equal(file[key].trim().length > 0, true, `${locale}.${key}`);
            assert.equal(/stripe/i.test(file[key]), false, `${locale}.${key}`);
        }
        assert.notEqual(file.trial_days_left, file.trial_day_left);
        assert.notEqual(file.trial_ends_today, file.trial_days_left);
    }
    assert.equal(translate('en', 'trial_banner_free_status', { status: translate('en', 'trial_days_left', { count: 14 }) }), 'Free Trial · 14 days left');
    assert.equal(translate('en', 'trial_day_left'), '1 day left');
    assert.equal(translate('en', 'trial_ends_today'), 'Ends today');
    assert.equal(translate('en', 'upgrade'), 'Upgrade');
    assert.equal(translate('pt', 'trial_banner_plan', { plan: translate('pt', 'plan_name_fleet') }), 'Teste Frota');
    assert.equal(translate('pt', 'trial_ends_today'), 'Termina hoje');
    assert.notEqual(translate('pt', 'upgrade'), 'Upgrade');
    assert.equal(translate('es', 'trial_banner_plan', { plan: translate('es', 'plan_name_solo') }), 'Prueba Solo');
    assert.equal(translate('es', 'trial_banner_plan', { plan: translate('es', 'plan_name_enterprise') }), 'Prueba Empresa');
    assert.equal(translate('es', 'trial_ends_today'), 'Termina hoy');
    assert.notEqual(translate('es', 'upgrade'), 'Upgrade');

    const calm = model({ trialEndsAt: endsInDays(14) });
    const ending = model({ trialEndsAt: endsInDays(2) });
    const last = model({ trialEndsAt: endsInDays(0) });
    assert.ok(calm && ending && last);
    try {
        setLocale('en');
        assert.equal(trialBannerCopy(calm, 'pill'), 'Free Trial · 14 days left');
        assert.equal(trialBannerCopy(ending, 'bar'), 'Free trial ends in 2 days');
        assert.equal(trialBannerCopy(last, 'pill'), 'Free Trial · Ends today');
        assert.equal(trialBannerCopy(last, 'bar'), 'Free trial ends today');
        const english = markup(calm);
        assert.match(english, /Free Trial · 14 days left/);
        assert.match(english, />Upgrade</);

        setLocale('pt');
        assert.equal(trialBannerCopy(calm, 'pill'), 'Teste grátis · 14 dias restantes');
        assert.equal(trialBannerCopy(ending, 'bar'), 'Teste grátis termina em 2 dias');
        assert.equal(trialBannerCopy(last, 'pill'), 'Teste grátis · Termina hoje');
        const portuguese = markup(calm);
        assert.match(portuguese, /Teste grátis · 14 dias restantes/);
        assert.match(portuguese, />Atualizar</);
        assert.equal(portuguese.includes('Fleet Trial'), false);
        assert.equal(portuguese.includes('>Upgrade<'), false);

        setLocale('es');
        assert.equal(trialBannerCopy(calm, 'pill'), 'Prueba gratis · 14 días restantes');
        assert.equal(trialBannerCopy(ending, 'bar'), 'Prueba gratis termina en 2 días');
        assert.equal(trialBannerCopy(last, 'bar'), 'Prueba gratis termina hoy');
        const spanish = markup(last);
        assert.match(spanish, /Termina hoy/);
        assert.match(spanish, />Mejorar</);
        assert.equal(spanish.includes('Fleet Trial'), false);
    } finally {
        setLocale('en');
    }
});
