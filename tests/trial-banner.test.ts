import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { Provider } from 'react-redux';
import store from '../store';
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
    const reduxStore = 'getState' in store ? store : (store as { default: typeof store }).default;
    return renderToStaticMarkup(createElement(Provider, { store: reduxStore } as never, createElement(TrialStatusBanner, { trial })));
}

test('the trial banner is visible only while the subscription is trialing', () => {
    const trialing = model({ status: 'trialing' });
    assert.ok(trialing);
    assert.equal(trialing.desktopLabel, 'Free Trial · 14 days left');
    assert.equal(trialing.mobileLabel, 'Free Trial · 14 days left');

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
    assert.equal(markup(null), '');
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
    assert.equal(trialDaysRemaining(endsInDays(1), NOW), 1);
    assert.equal(trialDaysRemaining(endsInDays(0), NOW), 0);
    assert.equal(trialDaysRemaining(endsInDays(-2), NOW), 0);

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
    assert.equal(boundary.mobileLabel, 'Free Trial · 3 days left');

    const ending = model({ trialEndsAt: endsInDays(2), planTier: 'fleet' });
    assert.ok(ending);
    assert.equal(ending.urgent, true);
    assert.equal(ending.desktopLabel, 'Free Trial · 2 days left');
    assert.equal(ending.mobileLabel, 'Free Trial · 2 days left');

    const tomorrow = model({ trialEndsAt: endsInDays(1) });
    assert.ok(tomorrow);
    assert.equal(tomorrow.desktopLabel, 'Free Trial · 1 day left');
    assert.equal(tomorrow.mobileLabel, 'Free Trial · 1 day left');

    const lastDay = model({ trialEndsAt: endsInDays(0) });
    assert.ok(lastDay);
    assert.equal(lastDay.urgent, true);
    assert.equal(lastDay.daysLeft, 0);
    assert.equal(lastDay.desktopLabel, 'Trial ended · Upgrade to keep editing');
    assert.equal(lastDay.mobileLabel, 'Trial ended · Upgrade to keep editing');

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

test('rendered banner links to the subscription tab and uses normal vs final-day colors', () => {
    const calm = model({ trialEndsAt: endsInDays(14) });
    const calmHtml = markup(calm);
    assert.match(calmHtml, /href="\/users\/profile\?tab=subscription"/);
    assert.match(calmHtml, /data-trial-banner="bar"/);
    assert.match(calmHtml, /data-trial-state="default"/);
    assert.match(calmHtml, /Free Trial · 14 days left/);
    assert.match(calmHtml, /bg-\[#f18e94\]/);
    assert.match(calmHtml, /border-danger\/30/);
    assert.match(calmHtml, /bg-danger/);
    assert.equal(calmHtml.includes('data-trial-banner="pill"'), false);
    assert.equal(/Fleet Trial|Solo Trial/.test(calmHtml), false);
    assert.equal(/stripe/i.test(calmHtml), false);

    const urgent = model({ trialEndsAt: endsInDays(2) });
    const urgentHtml = markup(urgent);
    assert.match(urgentHtml, /data-trial-state="ending-soon"/);
    assert.match(urgentHtml, /Free Trial · 2 days left/);
    assert.match(urgentHtml, /bg-danger/);
    assert.match(urgentHtml, /bg-\[#b91c1c\]/);
    assert.equal(/stripe/i.test(urgentHtml), false);
});

test('the shell renders the slim bar under the top row and omits the header pill', () => {
    const banner = readFileSync(path.join(process.cwd(), 'components/layouts/trial-status-banner.tsx'), 'utf8');
    assert.match(banner, /data-trial-banner="bar"/);
    assert.doesNotMatch(banner, /data-trial-banner="pill"/);
    assert.match(banner, /h-9/);
    assert.match(banner, /sm:h-10/);

    const header = readFileSync(path.join(process.cwd(), 'components/layouts/header.tsx'), 'utf8');
    assert.equal(header.includes('data-trial-slot="center"'), false);
    assert.equal(header.includes('placement="pill"'), false);
    assert.match(header, /<TrialStatusBanner trial=\{trial\}/);
    assert.match(header, /<HeaderQuickAdd/);

    const layout = readFileSync(path.join(process.cwd(), 'app/(defaults)/layout.tsx'), 'utf8');
    assert.match(layout, /canSeeTrialBanner/);
    assert.match(layout, /trialBannerFromSnapshot/);
});

test('trial banner copy is translated in en, pt, and es, including the last day and Upgrade', () => {
    const keys = [
        'trial_banner_free',
        'trial_banner_free_status',
        'trial_banner_free_ends_today',
        'trial_banner_free_ends_in',
        'trial_days_left',
        'trial_day_left',
        'trial_ends_today',
        'upgrade',
        'plan_name_solo',
        'plan_name_fleet',
        'plan_name_enterprise',
    ];
    for (const locale of ['en', 'pt', 'es'] as const) {
        const file = JSON.parse(readFileSync(path.join(process.cwd(), 'public/locales', `${locale}.json`), 'utf8')) as Record<string, string>;
        for (const key of keys) {
            assert.equal(typeof file[key], 'string', `${locale}.${key}`);
            assert.equal(/stripe/i.test(file[key]), false, `${locale}.${key}`);
        }
    }
    assert.equal(translate('en', 'trial_banner_free_status', { status: translate('en', 'trial_days_left', { count: 14 }) }), 'Free Trial · 14 days left');
    assert.equal(translate('en', 'trial_day_left'), '1 day left');
    assert.equal(translate('en', 'trial_ends_today'), 'Ends today');
    assert.equal(translate('en', 'upgrade'), 'Upgrade');

    const calm = model({ trialEndsAt: endsInDays(14) });
    const last = model({ trialEndsAt: endsInDays(0) });
    assert.ok(calm && last);
    try {
        setLocale('en');
        assert.equal(trialBannerCopy(calm), 'Free Trial · 14 days left');
        assert.equal(trialBannerCopy(last), 'Trial ended · Upgrade to keep editing');
        assert.match(markup(calm), /Free Trial · 14 days left/);
        assert.match(markup(calm), />Upgrade</);

        setLocale('pt');
        assert.equal(trialBannerCopy(calm), 'Teste grátis · 14 dias restantes');
        assert.equal(trialBannerCopy(last), 'Trial ended · Upgrade to keep editing');
        const portuguese = markup(calm);
        assert.match(portuguese, /Teste grátis · 14 dias restantes/);
        assert.equal(portuguese.includes('Fleet Trial'), false);

        setLocale('es');
        assert.equal(trialBannerCopy(last), 'Trial ended · Upgrade to keep editing');
        const spanish = markup(last);
        assert.match(spanish, /Trial ended · Upgrade to keep editing/);
        assert.equal(spanish.includes('Fleet Trial'), false);
    } finally {
        setLocale('en');
    }
});

test('company tab preload and TevuLoader remain available after merge', () => {
    const panel = readFileSync(path.join(process.cwd(), 'components/users/account-settings/company-tab-panel.tsx'), 'utf8');
    assert.match(panel, /TevuLoader/);
});