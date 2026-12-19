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
    planExternalBillingRepair,
    readBillingHistoryAnchor,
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
    assert.deepEqual(planAccountTabChange({ pathname: '/users/profile', search: '', activeTab: 'home' }, 'subscription'), {
        method: 'push',
        href: '/users/profile?tab=subscription',
    });
    assert.deepEqual(planAccountTabChange({ pathname: '/users/profile', search: '?tab=home', activeTab: 'home' }, 'preferences'), {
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
    commitAccountHistory(router, planAccountTabChange({ pathname: '/users/profile', search: '?tab=home', activeTab: 'home' }, 'subscription'));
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

test('a pushed portal return rewinds onto the opener and replaces the hosted entry', () => {
    resetExternalBillingRepairForTests();
    const storage = memory();
    const calls: unknown[] = [];
    const anchor = readBillingHistoryAnchor({ historyLength: 10, historyIndex: 4 });
    assert.deepEqual(anchor, { anchor: 4, kind: 'index' });
    assert.equal(
        beginExternalBillingNavigation('https://billing.stripe.com/p/session/test', {
            storage,
            assign: (url) => calls.push(['assign', url]),
            anchor,
        }),
        true,
    );
    assert.deepEqual(calls, [['assign', 'https://billing.stripe.com/p/session/test']]);
    assert.equal(JSON.parse(storage.dump() || '{}').phase, 'away');

    const rewind = planExternalBillingRepair({
        rawFlag: storage.dump(),
        navigationType: 'navigate',
        historyLength: 6,
        historyIndex: 6,
        href: '/users/profile?tab=subscription',
        persisted: false,
    });
    assert.deepEqual(rewind, { type: 'rewind', href: '/users/profile?tab=subscription' });
    applyExternalBillingRepair(rewind, {
        storage,
        go: (delta) => calls.push(['go', delta]),
        replace: (href) => calls.push(['replace', href]),
    });
    assert.equal(externalBillingTraversalActive(), true);
    assert.deepEqual(calls[1], ['go', -2]);
    assert.equal(JSON.parse(storage.dump() || '{}').phase, 'rewind');

    // The opener comes back from the back-forward cache. Its navigation type
    // is still "navigate"; the flag is what says the hosted entry must go.
    const restored = planExternalBillingRepair({
        rawFlag: storage.dump(),
        navigationType: 'navigate',
        historyLength: 6,
        historyIndex: 4,
        href: '/users/profile?tab=subscription',
        persisted: true,
    });
    assert.deepEqual(restored, { type: 'replace', href: '/users/profile?tab=subscription' });
    applyExternalBillingRepair(restored, {
        storage,
        go: (delta) => calls.push(['go', delta]),
        replace: (href) => calls.push(['replace', href]),
    });
    assert.equal(storage.dump(), null);
    assert.deepEqual(calls[2], ['replace', '/users/profile?tab=subscription']);
});

test('checkout success keeps its notice url until the hosted entry is dropped', () => {
    const storage = memory();
    beginExternalBillingNavigation('https://checkout.stripe.com/c/pay/cs_test', {
        storage,
        assign: () => undefined,
        anchor: { anchor: 2, kind: 'length' },
    });
    const action = planExternalBillingRepair({
        rawFlag: storage.dump(),
        navigationType: 'navigate',
        historyLength: 4,
        historyIndex: null,
        href: '/users/profile?tab=subscription&billing=success',
        persisted: false,
    });
    assert.deepEqual(action, { type: 'rewind', href: '/users/profile?tab=subscription&billing=success' });
});

test('a return that replaced the hosted page does not skip the in-app page behind it', () => {
    const storage = memory();
    beginExternalBillingNavigation('https://billing.stripe.com/p/session/test', {
        storage,
        assign: () => undefined,
        anchor: { anchor: 3, kind: 'index' },
    });
    const action = planExternalBillingRepair({
        rawFlag: storage.dump(),
        navigationType: 'navigate',
        historyLength: 4,
        historyIndex: 4,
        href: '/users/profile?tab=subscription',
        persisted: false,
    });
    assert.deepEqual(action, { type: 'clear' });
});

test('Back from the hosted page restores the opener instead of rewinding again', () => {
    const storage = memory();
    beginExternalBillingNavigation('https://billing.stripe.com/p/session/test', {
        storage,
        assign: () => undefined,
        anchor: { anchor: 1, kind: 'index' },
    });
    const fromCache = planExternalBillingRepair({
        rawFlag: storage.dump(),
        navigationType: 'navigate',
        historyLength: 3,
        historyIndex: 3,
        href: '/users/profile?tab=subscription',
        persisted: true,
    });
    assert.deepEqual(fromCache, { type: 'clear' });
    const reloaded = planExternalBillingRepair({
        rawFlag: storage.dump(),
        navigationType: 'back_forward',
        historyLength: 3,
        historyIndex: 1,
        href: '/users/profile?tab=subscription',
        persisted: false,
    });
    assert.deepEqual(reloaded, { type: 'clear' });
});

test('length is only compared when the browser has no history index', () => {
    assert.deepEqual(readBillingHistoryAnchor({ historyLength: 8, historyIndex: null }), { anchor: 8, kind: 'length' });
    const storage = memory();
    beginExternalBillingNavigation('https://billing.stripe.com/p/session/test', {
        storage,
        assign: () => undefined,
        anchor: { anchor: 8, kind: 'length' },
    });
    // Forward entries were discarded, so length shrank. Do not guess.
    assert.deepEqual(
        planExternalBillingRepair({
            rawFlag: storage.dump(),
            navigationType: 'navigate',
            historyLength: 6,
            historyIndex: 5,
            href: '/users/profile?tab=subscription',
            persisted: false,
        }),
        { type: 'clear' },
    );
    assert.deepEqual(
        planExternalBillingRepair({
            rawFlag: storage.dump(),
            navigationType: 'navigate',
            historyLength: 10,
            historyIndex: null,
            href: '/users/profile?tab=subscription',
            persisted: false,
        }),
        { type: 'rewind', href: '/users/profile?tab=subscription' },
    );
});

test('a short history and a tampered return flag do not leave the app', () => {
    const storage = memory();
    beginExternalBillingNavigation('https://billing.stripe.com/p/session/test', {
        storage,
        assign: () => undefined,
        anchor: { anchor: 0, kind: 'index' },
    });
    assert.deepEqual(
        planExternalBillingRepair({
            rawFlag: storage.dump(),
            navigationType: 'navigate',
            historyLength: 1,
            historyIndex: 1,
            href: '/users/profile?tab=subscription',
            persisted: false,
        }),
        { type: 'clear' },
    );

    storage.setItem(BILLING_HISTORY_STORAGE_KEY, JSON.stringify({ phase: 'rewind', href: 'https://billing.stripe.com/p/session/expired' }));
    const calls: string[] = [];
    applyExternalBillingRepair(
        planExternalBillingRepair({
            rawFlag: storage.dump(),
            navigationType: 'navigate',
            historyLength: 3,
            historyIndex: 2,
            href: '/users/profile?tab=subscription',
            persisted: false,
        }),
        {
            storage,
            go: () => calls.push('go'),
            replace: () => calls.push('replace'),
        },
    );
    assert.deepEqual(calls, []);
    assert.equal(storage.dump(), null);
});

test('repair runs once so a strict-mode remount cannot rewind twice', () => {
    resetExternalBillingRepairForTests();
    const storage = memory();
    storage.setItem(BILLING_HISTORY_STORAGE_KEY, JSON.stringify({ phase: 'away', anchor: 2, kind: 'index' }));
    const calls: unknown[] = [];
    const env = {
        rawFlag: storage.dump(),
        navigationType: 'navigate' as const,
        historyLength: 5,
        historyIndex: 4,
        href: '/users/profile?tab=subscription',
        storage,
        go: (delta: number) => calls.push(['go', delta]),
        replace: (href: string) => calls.push(['replace', href]),
    };
    const state = { started: false };
    assert.equal(runExternalBillingRepair(false, env, state).type, 'rewind');
    env.rawFlag = storage.dump();
    assert.equal(runExternalBillingRepair(false, env, state).type, 'none');
    assert.deepEqual(calls, [['go', -2]]);
});

test('hosted billing only opens https urls and refuses to navigate otherwise', () => {
    const storage = memory();
    const calls: string[] = [];
    assert.equal(beginExternalBillingNavigation('http://billing.stripe.com/p/session/test', { storage, assign: (url) => calls.push(url), anchor: { anchor: 1, kind: 'index' } }), false);
    assert.equal(beginExternalBillingNavigation('javascript:alert(1)', { storage, assign: (url) => calls.push(url) }), false);
    assert.deepEqual(calls, []);
    assert.equal(storage.dump(), null);
});

test('profile tabs and the portal button use the history helpers', () => {
    const tabs = readFileSync(path.join(process.cwd(), 'components/users/account-settings/components-users-account-settings-tabs.tsx'), 'utf8');
    const panel = readFileSync(path.join(process.cwd(), 'components/users/account-settings/subscription-panel.tsx'), 'utf8');
    assert.match(tabs, /installExternalBillingReturnRepair/);
    assert.match(tabs, /planAccountTabChange/);
    assert.match(tabs, /planBillingQueryCleanup/);
    assert.match(tabs, /commitAccountHistory/);
    assert.match(tabs, /addEventListener\('popstate'/);
    assert.equal(tabs.includes('history.replaceState'), false);
    assert.equal(tabs.includes('history.pushState'), false);
    assert.match(panel, /beginExternalBillingNavigation/);
    assert.equal(panel.includes('location.assign'), false);
    assert.equal(panel.includes('location.replace'), false);
    assert.equal(panel.includes('location.href'), false);

    const navigation = readFileSync(path.join(process.cwd(), 'lib/billing/navigation.ts'), 'utf8');
    assert.match(navigation, /location\.assign/);
    assert.match(navigation, /location\.replace/);
    assert.match(navigation, /go\(-2\)/);
});
