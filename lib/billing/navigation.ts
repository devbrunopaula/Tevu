import type { AccountSettingsTabId } from '@/lib/billing/subscription';

/**
 * History around hosted billing and the profile tabs.
 *
 * Opening Checkout or the customer portal uses location.assign, so the
 * in-app page stays in history and the hosted page is pushed after it.
 * The provider's return link pushes /users/profile again. Back would open
 * the expired hosted session.
 *
 * Chrome's Navigation API history index is origin-scoped. After a trip to
 * billing.stripe.com it comes back as 0, so it cannot tell how far the
 * hosted session sits behind the return page. window.history.length still
 * counts those entries. Before leaving we store that length with a pending
 * return flag. On the way back, delta is the growth in history.length.
 * history.go(-delta) lands on the in-app page that opened billing (hosted
 * entries are not loaded). location.replace then loads the subscription tab
 * over that entry and drops the hosted session from the forward stack, so
 * Back stays inside the app.
 *
 * When history.length is already at the browser cap, delta does not grow.
 * A return from Stripe (billing=return, or a stripe.com referrer) then
 * steps back two entries, which is the hosted page plus this return.
 *
 * If the return replaced the hosted entry instead (length grew by one),
 * Back already points at the app and this repair does nothing.
 *
 * Tab changes go through the App Router. history.replaceState(null) writes
 * an entry Next.js cannot restore: its popstate handler ignores a null
 * history state, and Back then sticks on /users/profile. One-time billing
 * query params are removed with replace so Back does not bring them back.
 */

export const BILLING_HISTORY_STORAGE_KEY = 'tevu.billing-history';

const SETTINGS_PATHS = new Set(['/users/profile', '/users/user-account-settings', '/settings/account']);

export type BillingHistoryStorage = {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
    removeItem: (key: string) => void;
};

export type ExternalBillingNavigationType = 'navigate' | 'reload' | 'back_forward' | 'prerender';

export type ExternalBillingRepair = { type: 'none' } | { type: 'clear' } | { type: 'rewind'; href: string; delta: number } | { type: 'replace'; href: string };

export type AccountHistoryUpdate = {
    method: 'push' | 'replace';
    href: string;
};

type PendingFlag = {
    phase: 'pending';
    historyLength: number;
    href: string;
};

type RestoreFlag = {
    phase: 'restore';
    href: string;
};

type RepairState = {
    started: boolean;
};

const repairState: RepairState = { started: false };
let suppressQueryCleanup = false;

export function resetExternalBillingRepairForTests(): void {
    repairState.started = false;
    suppressQueryCleanup = false;
}

export function externalBillingTraversalActive(): boolean {
    return suppressQueryCleanup;
}

export function safeBillingReturnHref(href: string): string | null {
    if (!href.startsWith('/') || href.startsWith('//') || href.includes('\\') || href.includes('\n') || href.includes('\r')) {
        return null;
    }
    let url: URL;
    try {
        url = new URL(href, 'https://tevu.local');
    } catch {
        return null;
    }
    if (url.origin !== 'https://tevu.local' || url.username || url.password) {
        return null;
    }
    if (!SETTINGS_PATHS.has(url.pathname)) {
        return null;
    }
    return `${url.pathname}${url.search}`;
}

function isHistoryLength(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/** A stripe.com referrer means this document was opened from hosted billing. */
export function isStripeBillingReferrer(referrer: string): boolean {
    try {
        const host = new URL(referrer).hostname;
        return host === 'stripe.com' || host.endsWith('.stripe.com');
    } catch {
        return false;
    }
}

export function hasBillingReturnMarker(href: string): boolean {
    try {
        return new URL(href, 'https://tevu.local').searchParams.get('billing') === 'return';
    } catch {
        return false;
    }
}

/**
 * Drop the one-time return marker. Checkout success and cancel hints stay so
 * the subscription tab can still show them.
 */
export function billingLandingHref(href: string): string | null {
    const safe = safeBillingReturnHref(href);
    if (!safe) {
        return null;
    }
    const url = new URL(safe, 'https://tevu.local');
    if (url.searchParams.get('billing') === 'return') {
        url.searchParams.delete('billing');
        if (!url.searchParams.get('tab')) {
            url.searchParams.set('tab', 'subscription');
        }
    }
    const query = url.searchParams.toString();
    return query ? `${url.pathname}?${query}` : url.pathname;
}

function readFlag(raw: string | null): PendingFlag | RestoreFlag | 'invalid' | null {
    if (!raw) {
        return null;
    }
    try {
        const parsed = JSON.parse(raw) as { phase?: unknown; historyLength?: unknown; href?: unknown };
        if (parsed.phase === 'pending' && isHistoryLength(parsed.historyLength) && typeof parsed.href === 'string') {
            const href = billingLandingHref(parsed.href);
            if (!href) {
                return 'invalid';
            }
            return { phase: 'pending', historyLength: parsed.historyLength, href };
        }
        if (parsed.phase === 'restore' && typeof parsed.href === 'string') {
            const href = billingLandingHref(parsed.href);
            if (!href) {
                return 'invalid';
            }
            return { phase: 'restore', href };
        }
    } catch {
        return 'invalid';
    }
    return 'invalid';
}

export function planExternalBillingRepair(input: {
    rawFlag: string | null;
    navigationType: ExternalBillingNavigationType;
    historyLength: number;
    href: string;
    referrer: string;
    persisted: boolean;
}): ExternalBillingRepair {
    const flag = readFlag(input.rawFlag);
    if (flag === null) {
        return { type: 'none' };
    }
    if (flag === 'invalid') {
        return { type: 'clear' };
    }
    if (flag.phase === 'restore') {
        return { type: 'replace', href: flag.href };
    }
    // Browser Back restores the page that opened billing. Its navigation type
    // stays "navigate" when the document comes from the back-forward cache.
    if (input.persisted || input.navigationType === 'back_forward') {
        return { type: 'clear' };
    }
    if (input.navigationType !== 'navigate' && input.navigationType !== 'reload') {
        return { type: 'clear' };
    }
    const href = billingLandingHref(input.href) ?? flag.href;
    const delta = input.historyLength - flag.historyLength;
    if (delta >= 2) {
        return { type: 'rewind', href, delta };
    }
    // history.length stops growing at the browser cap, so a real Stripe
    // return can report a zero or negative delta. Step over the hosted page
    // and this return. The Navigation API history index is not used here:
    // Chrome resets it to 0 after the cross-origin trip.
    const returnedFromStripe = hasBillingReturnMarker(input.href) || isStripeBillingReferrer(input.referrer);
    if (delta <= 0 && returnedFromStripe) {
        return { type: 'rewind', href, delta: 2 };
    }
    return { type: 'clear' };
}

export function applyExternalBillingRepair(
    action: ExternalBillingRepair,
    io: {
        storage: BillingHistoryStorage;
        go: (delta: number) => void;
        replace: (href: string) => void;
    },
): void {
    if (action.type === 'none') {
        return;
    }
    if (action.type === 'clear') {
        try {
            io.storage.removeItem(BILLING_HISTORY_STORAGE_KEY);
        } catch {
            // The hosted page is already behind us. Leaving the flag is harmless.
        }
        return;
    }
    suppressQueryCleanup = true;
    if (action.type === 'rewind') {
        const href = billingLandingHref(action.href);
        if (!href) {
            return;
        }
        try {
            io.storage.setItem(BILLING_HISTORY_STORAGE_KEY, JSON.stringify({ phase: 'restore', href }));
        } catch {
            return;
        }
        io.go(-action.delta);
        return;
    }
    const href = billingLandingHref(action.href);
    try {
        io.storage.removeItem(BILLING_HISTORY_STORAGE_KEY);
    } catch {
        // Still replace. A leftover flag only retries this same in-app URL.
    }
    if (!href) {
        return;
    }
    io.replace(href);
}

export function beginExternalBillingNavigation(
    url: string,
    io?: {
        storage?: BillingHistoryStorage;
        assign?: (url: string) => void;
        historyLength?: number;
        returnHref?: string;
    },
): boolean {
    let target: URL;
    try {
        target = new URL(url);
    } catch {
        return false;
    }
    if (target.protocol !== 'https:') {
        return false;
    }
    const assign = io?.assign ?? (typeof window !== 'undefined' ? (next: string) => window.location.assign(next) : null);
    if (!assign) {
        return false;
    }
    const storage = io?.storage ?? (typeof window !== 'undefined' ? window.sessionStorage : null);
    const historyLength = io?.historyLength ?? (typeof window !== 'undefined' ? window.history.length : null);
    const returnHref = io?.returnHref ?? (typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : '/users/profile?tab=subscription');
    const href = billingLandingHref(returnHref) ?? '/users/profile?tab=subscription';
    if (storage && historyLength !== null && isHistoryLength(historyLength)) {
        try {
            storage.setItem(BILLING_HISTORY_STORAGE_KEY, JSON.stringify({ phase: 'pending', historyLength, href }));
        } catch {
            // Repair is best-effort. Billing should still open.
        }
    }
    assign(target.toString());
    return true;
}

type RepairEnv = {
    rawFlag: string | null;
    navigationType: ExternalBillingNavigationType;
    historyLength: number;
    href: string;
    referrer: string;
    storage: BillingHistoryStorage;
    go: (delta: number) => void;
    replace: (href: string) => void;
};

export function runExternalBillingRepair(persisted: boolean, env: RepairEnv, state: RepairState = repairState): ExternalBillingRepair {
    if (state.started) {
        return { type: 'none' };
    }
    const action = planExternalBillingRepair({
        rawFlag: env.rawFlag,
        navigationType: env.navigationType,
        historyLength: env.historyLength,
        href: env.href,
        referrer: env.referrer,
        persisted,
    });
    if (action.type === 'rewind' || action.type === 'replace') {
        state.started = true;
    }
    applyExternalBillingRepair(action, env);
    return action;
}

function navigationTypeOf(type: string | undefined): ExternalBillingNavigationType {
    if (type === 'reload' || type === 'back_forward' || type === 'prerender' || type === 'navigate') {
        return type;
    }
    return 'navigate';
}

export function repairExternalBillingReturn(persisted: boolean): void {
    if (typeof window === 'undefined') {
        return;
    }
    let rawFlag: string | null = null;
    try {
        rawFlag = window.sessionStorage.getItem(BILLING_HISTORY_STORAGE_KEY);
    } catch {
        rawFlag = null;
    }
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    runExternalBillingRepair(persisted, {
        rawFlag,
        navigationType: navigationTypeOf(nav?.type),
        historyLength: window.history.length,
        href: `${window.location.pathname}${window.location.search}`,
        referrer: document.referrer,
        storage: window.sessionStorage,
        go: (delta) => window.history.go(delta),
        replace: (href) => window.location.replace(href),
    });
}

export function installExternalBillingReturnRepair(): () => void {
    if (typeof window === 'undefined') {
        return () => {};
    }
    repairExternalBillingReturn(false);
    const onPageShow = (event: PageTransitionEvent) => {
        repairExternalBillingReturn(event.persisted);
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
}

function searchParamsOf(search: string): URLSearchParams {
    const query = search.startsWith('?') ? search.slice(1) : search;
    return new URLSearchParams(query);
}

function accountSettingsHref(pathname: string, search: string, mutate: (params: URLSearchParams) => void): string {
    const params = searchParamsOf(search);
    mutate(params);
    const query = params.toString();
    return query ? `${pathname}?${query}` : pathname;
}

export function planAccountTabChange(current: { pathname: string; search: string; activeTab: AccountSettingsTabId }, nextTab: AccountSettingsTabId): AccountHistoryUpdate | null {
    if (current.activeTab === nextTab) {
        return null;
    }
    return {
        method: 'push',
        href: accountSettingsHref(current.pathname, current.search, (params) => {
            params.set('tab', nextTab);
            params.delete('billing');
            params.delete('checkout');
        }),
    };
}

export function planBillingQueryCleanup(current: { pathname: string; search: string }): AccountHistoryUpdate | null {
    const params = searchParamsOf(current.search);
    if (!params.has('billing') && !params.has('checkout')) {
        return null;
    }
    return {
        method: 'replace',
        href: accountSettingsHref(current.pathname, current.search, (next) => {
            next.delete('billing');
            next.delete('checkout');
            if (!next.get('tab')) {
                next.set('tab', 'subscription');
            }
        }),
    };
}

export function commitAccountHistory(
    router: {
        push: (href: string, options?: { scroll?: boolean }) => void;
        replace: (href: string, options?: { scroll?: boolean }) => void;
    },
    update: AccountHistoryUpdate | null,
): void {
    if (!update) {
        return;
    }
    const options = { scroll: false };
    if (update.method === 'push') {
        router.push(update.href, options);
        return;
    }
    router.replace(update.href, options);
}
