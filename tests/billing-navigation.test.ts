import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
    BILLING_HISTORY_STORAGE_KEY,
    applyExternalBillingRepair,
    beginExternalBillingNavigation,
    commitAccountHistory,
    externalBillingTraversalActive,
    planAccountTabChange,
    planBillingQueryCleanup,
    hasBillingReturnMarker,
    isStripeBillingReferrer,
    planExternalBillingRepair,
    resetExternalBillingRepairForTests,
    runExternalBillingRepair,
    safeBillingReturnHref,
    type BillingHistoryStorage,
} from '../lib/billing/navigation';

function memory(): BillingHistoryStorage & { dump: () => string | null } {
    const values = new Map<string, string>();
    return {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => {
            values.set(key, value);
        },
        removeItem: (key) => {
            values.delete(key);
        },
        dump: () => values.get(BILLING_HISTORY_STORAGE_KEY) ?? null,
    };
}

test('billing return hrefs stay on the profile and account settings pages', () => {
    assert.equal(safeBillingReturnHref('/users/profile?tab=subscription'), '/users/profile?tab=subscription');
    assert.equal(safeBillingReturnHref('/users/profile?tab=subscription&billing=success'), '/users/profile?tab=subscription&billing=success');
    assert.equal(safeBillingReturnHref('/users/user-account-settings?tab=subscription'), '/users/user-account-settings?tab=subscription');
    assert.equal(safeBillingReturnHref('https://billing.stripe.com/p/session/test'), null);
    assert.equal(safeBillingReturnHref('//billing.stripe.com/p/session/test'), null);
    assert.equal(safeBillingReturnHref('/users/profile/../../admin'), null);
    assert.equal(safeBillingReturnHref('/loads'), null);
});

test('tab changes push a history entry and do not repeat the active tab', () => {
    assert.deepEqual(planAccountTabChange({ pathname: '/users/profile', search: '', activeTab: 'personal' }, 'subscription'), {
        method: 'push',
        href: '/users/profile?tab=subscription',
    });
    assert.deepEqual(planAccountTabChange({ pathname: '/users/profile', search: '?tab=personal', activeTab: 'personal' }, 'preferences'), {
        method: 'push',
        href: '/users/profile?tab=preferences',
    });
    assert.equal(planAccountTabChange({ pathname: '/users/profile', search: '?tab=subscription', activeTab: 'subscription' }, 'subscription'), null);
    assert.deepEqual(planAccountTabChange({ pathname: '/users/profile', search: '?tab=subscription&billing=success&edit=general', activeTab: 'subscription' }, 'preferences'), {
        method: 'push',
        href: '/users/profile?tab=preferences&edit=general',
    });

    const calls: Array<{ method: string; href: string; scroll?: boolean }> = [];
    const router = {
        push: (href: string, options?: { scroll?: boolean }) => calls.push({ method: 'push', href, scroll: options?.scroll }),
        replace: (href: string, options?: { scroll?: boolean }) => calls.push({ method: 'replace', href, scroll: options?.scroll }),
    };
    commitAccountHistory(router, planAccountTabChange({ pathname: '/users/profile', search: '?tab=personal', activeTab: 'personal' }, 'subscription'));
    commitAccountHistory(router, null);
    assert.deepEqual(calls, [{ method: 'push', href: '/users/profile?tab=subscription', scroll: false }]);
});

test('billing return params are removed with replace so Back does not restore them', () => {
    assert.deepEqual(planBillingQueryCleanup({ pathname: '/users/profile', search: '?tab=subscription&billing=success' }), {
        method: 'replace',
        href: '/users/profile?tab=subscription',
    });
    assert.deepEqual(planBillingQueryCleanup({ pathname: '/users/profile', search: '?checkout=canceled' }), {
        method: 'replace',
        href: '/users/profile?tab=subscription',
    });
    assert.equal(planBillingQueryCleanup({ pathname: '/users/profile', search: '?tab=subscription' }), null);

    const calls: Array<{ method: string; href: string }> = [];
    commitAccountHistory(
        {
            push: (href) => calls.push({ method: 'push', href }),
            replace: (href) => calls.push({ method: 'replace', href }),
        },
        planBillingQueryCleanup({ pathname: '/users/profile', search: '?tab=subscription&billing=success&checkout=canceled' }),
    );
    assert.deepEqual(calls, [{ method: 'replace', href: '/users/profile?tab=subscription' }]);
});

function repairInput(
    storage: { dump: () => string | null },
    patch: { historyLength: number; href?: string; referrer?: string; persisted?: boolean; navigationType?: 'navigate' | 'reload' | 'back_forward' | 'prerender' },
) {
    return {
        rawFlag: storage.dump(),
        navigationType: patch.navigationType ?? ('navigate' as const),
        historyLength: patch.historyLength,
        href: patch.href ?? '/users/profile?tab=subscription',
        referrer: patch.referrer ?? '',
        persisted: patch.persisted ?? false,
    };
}

test('a pushed portal return rewinds by the history.length delta and replaces the hosted entry', () => {
    resetExternalBillingRepairForTests();
    const storage = memory();
    const calls: unknown[] = [];
    assert.equal(
        beginExternalBillingNavigation('https://billing.stripe.com/p/session/test', {
            storage,
            assign: (url) => calls.push(['assign', url]),
            historyLength: 4,
            returnHref: '/users/profile?tab=subscription',
        }),
        true,
    );
    assert.deepEqual(calls, [['assign', 'https://billing.stripe.com/p/session/test']]);
    const pending = JSON.parse(storage.dump() || '{}') as { phase: string; historyLength: number; href: string };
    assert.equal(pending.phase, 'pending');
    assert.equal(pending.historyLength, 4);
    assert.equal(pending.href, '/users/profile?tab=subscription');

    // Chrome resets navigation.currentEntry.index to 0 after billing.stripe.com.
    // history.length still grew by 2 (leave, then return), so cleanup must run.
    const rewind = planExternalBillingRepair(repairInput(storage, { historyLength: 6, referrer: 'https://billing.stripe.com/p/session/test' }));
    assert.deepEqual(rewind, { type: 'rewind', href: '/users/profile?tab=subscription', delta: 2 });
    applyExternalBillingRepair(rewind, {
        storage,
        go: (delta) => calls.push(['go', delta]),
        replace: (href) => calls.push(['replace', href]),
    });
    assert.equal(externalBillingTraversalActive(), true);
    assert.deepEqual(calls[1], ['go', -2]);
    assert.equal(JSON.parse(storage.dump() || '{}').phase, 'restore');

    // The opener comes back from the back-forward cache. Its navigation type
    // is still "navigate"; the restore flag is what drops the hosted entry.
    const restored = planExternalBillingRepair(repairInput(storage, { historyLength: 6, persisted: true, referrer: 'https://billing.stripe.com/' }));
    assert.deepEqual(restored, { type: 'replace', href: '/users/profile?tab=subscription' });
    applyExternalBillingRepair(restored, {
        storage,
        go: (delta) => calls.push(['go', delta]),
        replace: (href) => calls.push(['replace', href]),
    });
    assert.equal(storage.dump(), null);
    assert.deepEqual(calls[2], ['replace', '/users/profile?tab=subscription']);
});

test('extra pages inside hosted billing are skipped with the full history.length delta', () => {
    const storage = memory();
    beginExternalBillingNavigation('https://billing.stripe.com/p/session/test', {
        storage,
        assign: () => undefined,
        historyLength: 4,
        returnHref: '/users/profile?tab=subscription',
    });
    const action = planExternalBillingRepair(repairInput(storage, { historyLength: 7, referrer: 'https://billing.stripe.com/p/session/test' }));
    assert.deepEqual(action, { type: 'rewind', href: '/users/profile?tab=subscription', delta: 3 });
    const calls: number[] = [];
    applyExternalBillingRepair(action, {
        storage,
        go: (delta) => calls.push(delta),
        replace: () => undefined,
    });
    assert.deepEqual(calls, [-3]);
});

test('a capped history length falls back two entries when the return is from Stripe', () => {
    assert.equal(isStripeBillingReferrer('https://billing.stripe.com/p/session/test'), true);
    assert.equal(isStripeBillingReferrer('https://checkout.stripe.com/c/pay/cs_test'), true);
    assert.equal(isStripeBillingReferrer('https://evilstripe.com/phish'), false);
    assert.equal(hasBillingReturnMarker('/users/profile?tab=subscription&billing=return'), true);
    assert.equal(hasBillingReturnMarker('/users/profile?tab=subscription&billing=success'), false);

    const storage = memory();
    beginExternalBillingNavigation('https://billing.stripe.com/p/session/test', {
        storage,
        assign: () => undefined,
        historyLength: 50,
        returnHref: '/users/profile?tab=subscription',
    });
    const fromReferrer = planExternalBillingRepair(repairInput(storage, { historyLength: 50, referrer: 'https://billing.stripe.com/' }));
    assert.deepEqual(fromReferrer, { type: 'rewind', href: '/users/profile?tab=subscription', delta: 2 });
    const shrunk = planExternalBillingRepair(repairInput(storage, { historyLength: 49, referrer: 'https://checkout.stripe.com/c/pay/cs_test' }));
    assert.deepEqual(shrunk, { type: 'rewind', href: '/users/profile?tab=subscription', delta: 2 });

    const marked = planExternalBillingRepair(repairInput(storage, { historyLength: 50, href: '/users/profile?tab=subscription&billing=return' }));
    assert.deepEqual(marked, { type: 'rewind', href: '/users/profile?tab=subscription', delta: 2 });

    const unmarked = planExternalBillingRepair(repairInput(storage, { historyLength: 50 }));
    assert.deepEqual(unmarked, { type: 'clear' });
});

test('checkout success keeps its notice url until the hosted entry is dropped', () => {
    const storage = memory();
    beginExternalBillingNavigation('https://checkout.stripe.com/c/pay/cs_test', {
        storage,
        assign: () => undefined,
        historyLength: 2,
        returnHref: '/users/profile?tab=subscription',
    });
    const action = planExternalBillingRepair(
        repairInput(storage, { historyLength: 4, href: '/users/profile?tab=subscription&billing=success', referrer: 'https://checkout.stripe.com/c/pay/cs_test' }),
    );
    assert.deepEqual(action, { type: 'rewind', href: '/users/profile?tab=subscription&billing=success', delta: 2 });
});

test('a return that replaced the hosted page does not skip the in-app page behind it', () => {
    const storage = memory();
    beginExternalBillingNavigation('https://billing.stripe.com/p/session/test', {
        storage,
        assign: () => undefined,
        historyLength: 3,
        returnHref: '/users/profile?tab=subscription',
    });
    const action = planExternalBillingRepair(repairInput(storage, { historyLength: 4, referrer: 'https://billing.stripe.com/' }));
    assert.deepEqual(action, { type: 'clear' });
});

test('Back from the hosted page restores the opener instead of rewinding again', () => {
    const storage = memory();
    beginExternalBillingNavigation('https://billing.stripe.com/p/session/test', {
        storage,
        assign: () => undefined,
        historyLength: 3,
        returnHref: '/users/profile?tab=subscription',
    });
    const fromCache = planExternalBillingRepair(repairInput(storage, { historyLength: 5, persisted: true, referrer: 'https://billing.stripe.com/' }));
    assert.deepEqual(fromCache, { type: 'clear' });
    const reloaded = planExternalBillingRepair(repairInput(storage, { historyLength: 5, navigationType: 'back_forward', referrer: 'https://billing.stripe.com/' }));
    assert.deepEqual(reloaded, { type: 'clear' });
});

test('a short history and a tampered return flag do not leave the app', () => {
    const storage = memory();
    beginExternalBillingNavigation('https://billing.stripe.com/p/session/test', {
        storage,
        assign: () => undefined,
        historyLength: 1,
        returnHref: '/users/profile?tab=subscription',
    });
    // Length grew by one and this is not the history cap, so do not guess.
    assert.deepEqual(planExternalBillingRepair(repairInput(storage, { historyLength: 2, referrer: 'https://billing.stripe.com/' })), { type: 'clear' });

    storage.setItem(BILLING_HISTORY_STORAGE_KEY, JSON.stringify({ phase: 'away', anchor: 3, kind: 'index' }));
    assert.deepEqual(planExternalBillingRepair(repairInput(storage, { historyLength: 0 })), { type: 'clear' });

    storage.setItem(BILLING_HISTORY_STORAGE_KEY, JSON.stringify({ phase: 'restore', href: 'https://billing.stripe.com/p/session/expired' }));
    const calls: string[] = [];
    applyExternalBillingRepair(planExternalBillingRepair(repairInput(storage, { historyLength: 3 })), {
        storage,
        go: () => calls.push('go'),
        replace: () => calls.push('replace'),
    });
    assert.deepEqual(calls, []);
    assert.equal(storage.dump(), null);
});

test('repair runs once so a strict-mode remount cannot rewind twice', () => {
    resetExternalBillingRepairForTests();
    const storage = memory();
    storage.setItem(BILLING_HISTORY_STORAGE_KEY, JSON.stringify({ phase: 'pending', historyLength: 3, href: '/users/profile?tab=subscription' }));
    const calls: unknown[] = [];
    const env = {
        rawFlag: storage.dump(),
        navigationType: 'navigate' as const,
        historyLength: 5,
        href: '/users/profile?tab=subscription',
        referrer: 'https://billing.stripe.com/',
        storage,
        go: (delta: number) => calls.push(['go', delta]),
        replace: (href: string) => calls.push(['replace', href]),
    };
    const state = { started: false };
    assert.deepEqual(runExternalBillingRepair(false, env, state), { type: 'rewind', href: '/users/profile?tab=subscription', delta: 2 });
    env.rawFlag = storage.dump();
    assert.equal(runExternalBillingRepair(false, env, state).type, 'none');
    assert.deepEqual(calls, [['go', -2]]);
});

test('hosted billing only opens https urls and refuses to navigate otherwise', () => {
    const storage = memory();
    const calls: string[] = [];
    assert.equal(beginExternalBillingNavigation('http://billing.stripe.com/p/session/test', { storage, assign: (url) => calls.push(url), historyLength: 1 }), false);
    assert.equal(beginExternalBillingNavigation('javascript:alert(1)', { storage, assign: (url) => calls.push(url) }), false);
    assert.deepEqual(calls, []);
    assert.equal(storage.dump(), null);
});

test('profile tabs stay in the app and do not open hosted billing', () => {
    const tabs = readFileSync(path.join(process.cwd(), 'components/users/account-settings/components-users-account-settings-tabs.tsx'), 'utf8');
    const panel = readFileSync(path.join(process.cwd(), 'components/users/account-settings/subscription-panel.tsx'), 'utf8');
    assert.match(tabs, /installExternalBillingReturnRepair/);
    assert.match(tabs, /planAccountTabChange/);
    assert.match(tabs, /planBillingQueryCleanup/);
    assert.match(tabs, /commitAccountHistory/);
    assert.match(tabs, /addEventListener\('popstate'/);
    assert.equal(tabs.includes('history.replaceState'), false);
    assert.equal(tabs.includes('history.pushState'), false);
    assert.equal(panel.includes('beginExternalBillingNavigation'), false);
    assert.equal(panel.includes('/api/stripe/portal'), false);
    assert.equal(panel.includes('/api/stripe/checkout'), false);
    assert.equal(panel.includes('location.assign'), false);
    assert.equal(panel.includes('location.replace'), false);
    assert.equal(panel.includes('location.href'), false);

    const navigation = readFileSync(path.join(process.cwd(), 'lib/billing/navigation.ts'), 'utf8');
    assert.match(navigation, /location\.assign/);
    assert.match(navigation, /location\.replace/);
    assert.match(navigation, /history\.length/);
    assert.match(navigation, /go\(-action\.delta\)/);
    assert.equal(navigation.includes('currentEntry'), false);
});
