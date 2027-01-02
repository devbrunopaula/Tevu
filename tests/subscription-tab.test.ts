import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { SubscriptionPanel } from '../components/users/account-settings/subscription-panel';
import {
    billingActionForPlan,
    billingReturnNotice,
    customerBillingError,
    EMPTY_SUBSCRIPTION,
    openBillingSession,
    planButtonState,
    planTierFromBillingRow,
    resolveAccountSettingsTab,
    snapshotFromBillingRow,
    subscriptionDetail,
    subscriptionHeading,
    subscriptionStatusPill,
    visibleAccountSettingsTabs,
    type SubscriptionSnapshot,
} from '../lib/billing/subscription';
import { billingReturnUrls } from '../lib/stripe/server';

const PRICES = { solo: 'price_solo', fleet: 'price_fleet', enterprise: 'price_enterprise' };

function billing(patch: Partial<SubscriptionSnapshot>): SubscriptionSnapshot {
    return { ...EMPTY_SUBSCRIPTION, ...patch };
}

function planMarkup(snapshot: SubscriptionSnapshot) {
    return renderToStaticMarkup(createElement(SubscriptionPanel, { subscription: snapshot, notice: null }));
}

test('subscription tab is visible to owners and platform admins and hidden from company drivers', () => {
    const ownerTabs = ['personal', 'company', 'payment-details', 'subscription', 'preferences', 'audit-log'];
    assert.deepEqual(visibleAccountSettingsTabs('tenant_owner'), ownerTabs);
    assert.deepEqual(visibleAccountSettingsTabs('platform_super_admin'), ownerTabs);
    // d@tevu.app signs in as the company driver role. Security is its own settings page.
    assert.deepEqual(visibleAccountSettingsTabs('driver'), ['personal', 'preferences']);
    assert.deepEqual(visibleAccountSettingsTabs('dispatcher'), ['personal', 'preferences', 'audit-log']);
    assert.equal(resolveAccountSettingsTab('audit-log', 'driver'), 'personal');
    assert.equal(resolveAccountSettingsTab('audit-log', 'dispatcher'), 'audit-log');
    assert.equal(resolveAccountSettingsTab('subscription', 'driver'), 'personal');
    assert.equal(resolveAccountSettingsTab('payment-details', 'driver'), 'personal');
    assert.equal(resolveAccountSettingsTab('subscription', 'tenant_owner'), 'subscription');
    assert.equal(resolveAccountSettingsTab('billing', 'platform_super_admin'), 'personal');
    assert.equal(resolveAccountSettingsTab('home', 'tenant_owner'), 'personal');

    const tabBar = readFileSync(path.join(process.cwd(), 'components/users/account-settings/account-settings-tab-bar.tsx'), 'utf8');
    assert.match(tabBar, /visibleAccountSettingsTabs\(role\)/);
    const labels = ['account_tab_personal', 'account_tab_company', 'account_tab_payment_details', 'account_tab_subscription', 'account_tab_preferences', 'account_tab_audit_log', 'account_tab_security'];
    let cursor = -1;
    for (const label of labels) {
        const index = tabBar.indexOf(`'${label}'`);
        assert.ok(index > cursor, `${label} is out of order`);
        cursor = index;
    }
    const settings = readFileSync(path.join(process.cwd(), 'components/users/account-settings/components-users-account-settings-tabs.tsx'), 'utf8');
    assert.match(settings, /AccountSettingsTabBar/);
    assert.match(settings, /tabs === 'subscription'/);
    assert.match(settings, /PaymentDetailsPanel/);
});

test('trial status uses tenant billing and never names the payment provider', () => {
    const snapshot = snapshotFromBillingRow(
        {
            stripe_customer_id: 'cus_secret',
            stripe_price_id: 'price_solo',
            subscription_status: 'trialing',
            trial_ends_at: '2027-01-01T00:00:00.000Z',
            current_period_end: '2027-01-01T00:00:00.000Z',
            cancel_at_period_end: false,
        },
        PRICES,
    );
    assert.equal(snapshot.planTier, 'solo');
    assert.equal(snapshot.status, 'trialing');
    assert.equal(snapshot.hasCustomer, true);
    assert.equal(JSON.stringify(snapshot).includes('cus_secret'), false);
    assert.equal(JSON.stringify(snapshot).includes('price_solo'), false);
    assert.equal(subscriptionHeading(snapshot), 'Solo Plan ($9.99/mo)');
    assert.equal(subscriptionDetail(snapshot), 'Trial ends Jan 1, 2027 · Card on file');
    assert.equal(subscriptionStatusPill(snapshot).label, '14-Day Free Trial · Active');
    assert.equal(/stripe/i.test(`${subscriptionHeading(snapshot)} ${subscriptionDetail(snapshot)} ${subscriptionStatusPill(snapshot).label}`), false);

    const fleet = snapshotFromBillingRow({ stripe_price_id: 'price_fleet', subscription_status: 'active', stripe_customer_id: 'cus_ready' }, PRICES);
    assert.equal(subscriptionHeading(fleet), 'Fleet Plan ($39.99/mo)');
    const enterprise = snapshotFromBillingRow({ stripe_price_id: 'price_enterprise', subscription_status: 'active', stripe_customer_id: 'cus_ready' }, PRICES);
    assert.equal(subscriptionHeading(enterprise), 'Enterprise Plan ($99/mo)');
    const none = snapshotFromBillingRow(null, PRICES);
    assert.equal(subscriptionHeading(none), 'No Plan Selected');
    assert.equal(subscriptionStatusPill(none).label, 'Start Your 14-Day Free Trial');
    assert.equal(subscriptionStatusPill(billing({ status: 'past_due', planTier: 'solo', hasCustomer: true })).label, 'Past Due');
    assert.equal(subscriptionStatusPill(billing({ status: 'canceled' })).label, 'No Active Plan');
});

test('no-card trial resolves plan from plan_tier when stripe_price_id is empty', () => {
    for (const tier of ['solo', 'fleet', 'enterprise'] as const) {
        const row = {
            plan_tier: tier,
            stripe_price_id: null,
            subscription_status: 'trialing',
            trial_ends_at: '2027-01-01T00:00:00.000Z',
        };
        assert.equal(planTierFromBillingRow(row, PRICES), tier);
        const snapshot = snapshotFromBillingRow(row, PRICES);
        assert.equal(snapshot.planTier, tier);
        assert.equal(snapshot.status, 'trialing');
        assert.equal(snapshot.hasCustomer, false);
        assert.equal(subscriptionHeading(snapshot), `${tier === 'solo' ? 'Solo' : tier === 'fleet' ? 'Fleet' : 'Enterprise'} Plan (${tier === 'solo' ? '$9.99' : tier === 'fleet' ? '$39.99' : '$99'}/mo)`);
        assert.equal(subscriptionDetail(snapshot), 'Trial ends Jan 1, 2027');
        assert.equal(subscriptionStatusPill(snapshot).label, '14-Day Free Trial · Active');
    }

    const fleetNoCard = snapshotFromBillingRow(
        { plan_tier: 'fleet', stripe_price_id: '', subscription_status: 'trialing', trial_ends_at: '2027-01-01T00:00:00.000Z' },
        PRICES,
    );
    assert.equal(planButtonState(fleetNoCard, 'fleet').label, 'Current Plan');
    assert.equal(planButtonState(fleetNoCard, 'solo').label, 'Switch to Solo');
    assert.equal(planButtonState(fleetNoCard, 'solo').action, 'change');

    const loadSubscription = readFileSync(path.join(process.cwd(), 'lib/billing/load-subscription.ts'), 'utf8');
    assert.match(loadSubscription, /plan_tier/);
});

test('plan buttons follow the current subscription and change plans in the app', () => {
    for (const tier of ['solo', 'fleet', 'enterprise'] as const) {
        const state = planButtonState(EMPTY_SUBSCRIPTION, tier);
        assert.equal(state.label, 'Start 14-Day Trial');
        assert.equal(state.action, 'change');
        assert.equal(state.disabled, false);
        assert.deepEqual(billingActionForPlan(EMPTY_SUBSCRIPTION, tier), { kind: 'change', planTier: tier });
    }
    assert.equal(planButtonState(EMPTY_SUBSCRIPTION, 'fleet').tone, 'primary');
    assert.equal(planButtonState(EMPTY_SUBSCRIPTION, 'solo').tone, 'outline');
    assert.equal(planButtonState(EMPTY_SUBSCRIPTION, 'enterprise').tone, 'outline');

    const soloTrial = billing({ status: 'trialing', planTier: 'solo', hasCustomer: true, trialEndsAt: '2027-01-01T00:00:00.000Z' });
    assert.equal(planButtonState(soloTrial, 'solo').label, 'Current Plan');
    assert.equal(planButtonState(soloTrial, 'solo').disabled, true);
    assert.equal(planButtonState(soloTrial, 'solo').action, 'none');
    assert.equal(planButtonState(soloTrial, 'fleet').label, 'Upgrade to Fleet');
    assert.equal(planButtonState(soloTrial, 'fleet').action, 'change');
    assert.equal(planButtonState(soloTrial, 'enterprise').label, 'Upgrade to Enterprise');
    assert.equal(planButtonState(soloTrial, 'enterprise').action, 'change');
    assert.equal(billingActionForPlan(soloTrial, 'solo'), null);
    assert.deepEqual(billingActionForPlan(soloTrial, 'fleet'), { kind: 'change', planTier: 'fleet' });

    const fleetActive = billing({ status: 'active', planTier: 'fleet', hasCustomer: true });
    assert.equal(planButtonState(fleetActive, 'fleet').label, 'Current Plan');
    assert.equal(planButtonState(fleetActive, 'solo').label, 'Switch to Solo');
    assert.equal(planButtonState(fleetActive, 'solo').action, 'change');
    assert.equal(planButtonState(fleetActive, 'enterprise').label, 'Upgrade to Enterprise');

    const pastDue = billing({ status: 'past_due', planTier: 'solo', hasCustomer: true });
    assert.equal(planButtonState(pastDue, 'solo').label, 'Current Plan');
    assert.equal(planButtonState(pastDue, 'fleet').action, 'change');

    const ended = billing({ status: 'canceled', planTier: 'fleet', hasCustomer: true });
    assert.equal(planButtonState(ended, 'fleet').label, 'Start 14-Day Trial');
    assert.equal(planButtonState(ended, 'fleet').action, 'change');
});

test('subscription tab renders in-app plan controls and never opens hosted billing', () => {
    const fresh = planMarkup(EMPTY_SUBSCRIPTION);
    assert.match(fresh, /Subscription/);
    assert.match(fresh, /Change plan/);
    assert.equal(fresh.includes('Manage Billing'), false);
    assert.equal(/stripe/i.test(fresh), false);
    assert.equal(fresh.includes('/api/stripe/checkout'), false);
    assert.equal(fresh.includes('/api/stripe/portal'), false);

    const current = planMarkup(billing({ status: 'active', planTier: 'fleet', hasCustomer: true, currentPeriodEnd: '2027-02-01T00:00:00.000Z' }));
    assert.match(current, /Fleet/);
    assert.match(current, /Change plan/);
    assert.equal(/stripe/i.test(current), false);

    const restricted = renderToStaticMarkup(createElement(SubscriptionPanel, { subscription: EMPTY_SUBSCRIPTION, canManage: false }));
    assert.match(restricted, /Billing is managed by your Account Owner/);
});

test('billing calls post to the in-app plan API and hide provider names', async () => {
    const calls: Array<{ url: string; body?: string }> = [];
    const fetchImpl: typeof fetch = async (input, init) => {
        calls.push({ url: String(input), body: typeof init?.body === 'string' ? init.body : undefined });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const started = await openBillingSession({ kind: 'change', planTier: 'solo' }, fetchImpl);
    assert.deepEqual(started, { ok: true });
    assert.equal(calls[0]?.url, '/api/billing/plan');
    assert.equal(calls[0]?.body, JSON.stringify({ planTier: 'solo' }));

    const missing = await openBillingSession({ kind: 'change', planTier: 'fleet' }, async () => {
        return new Response(JSON.stringify({ error: 'This tenant does not have a Stripe customer yet.' }), { status: 400 });
    });
    assert.equal(missing.ok, false);
    if (!missing.ok) {
        assert.equal(missing.error, 'No billing profile exists yet. Start a plan before managing billing.');
        assert.equal(/stripe/i.test(missing.error), false);
    }
    assert.equal(/stripe/i.test(customerBillingError(502, 'Stripe request failed.')), false);

    const urls = billingReturnUrls('https://dev.tevu.app');
    const success = new URL(urls.successUrl);
    const cancel = new URL(urls.cancelUrl);
    const subscription = new URL(urls.subscriptionUrl);
    assert.equal(success.pathname, '/users/profile');
    assert.equal(cancel.pathname, '/users/profile');
    assert.equal(subscription.pathname, '/users/profile');
    assert.equal(urls.successUrl.includes('/users/user-account-settings'), false);
    assert.equal(urls.cancelUrl.includes('/users/user-account-settings'), false);
    assert.equal(urls.subscriptionUrl.includes('/users/user-account-settings'), false);
    assert.equal(success.searchParams.get('tab'), 'subscription');
    assert.equal(success.searchParams.get('billing'), 'success');
    assert.equal(success.searchParams.get('checkout'), null);
    assert.equal(cancel.searchParams.get('tab'), 'subscription');
    assert.equal(cancel.searchParams.get('billing'), 'canceled');
    assert.equal(subscription.searchParams.get('tab'), 'subscription');
    const notice = billingReturnNotice('success', null);
    assert.equal(notice?.tone, 'success');
    assert.match(notice?.message ?? '', /confirmed/);
    assert.equal(/stripe/i.test(notice?.message ?? ''), false);
    assert.equal(billingReturnNotice(null, 'canceled')?.tone, 'canceled');
    assert.equal(billingReturnNotice('success', null)?.message.toLowerCase().includes('you are subscribed'), false);
});
