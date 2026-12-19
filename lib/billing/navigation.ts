import type { AccountSettingsTabId } from '@/lib/billing/subscription';

/**
 * History around hosted billing and the profile tabs.
 *
 * Opening Checkout or the customer portal uses location.assign, so the
 * in-app page stays in history and the hosted page is pushed after it.
 * The provider's return link pushes /users/profile again. Back would open
 * the expired hosted session.
 *
 * On that return, the history position has moved forward by exactly two
 * entries. history.go(-2) lands on the page that opened billing (the hosted
 * entry is not loaded). location.replace then loads the return URL over
 * that entry and drops the hosted page from the forward stack, so Back
 * stays inside the app.
 *
 * If the return replaced the hosted entry instead (the position moved by
 * one), Back already points at the app and this repair does nothing.
 *
 * Tab changes go through the App Router. history.replaceState(null) writes
 * an entry Next.js cannot restore: its popstate handler ignores a null
 * history state, and Back then sticks on /users/profile. One-time billing
 * query params are removed with replace so Back does not bring them back.
 */

export const BILLING_HISTORY_STORAGE_KEY = 'tevu.billing-history';

const SETTINGS_PATHS = new Set(['/users/profile', '/users/user-account-settings']);

export type BillingHistoryStorage = {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
    removeItem: (key: string) => void;
};

export type BillingHistoryAnchor = {
    anchor: number;
    kind: 'index' | 'length';
};

export type ExternalBillingNavigationType = 'navigate' | 'reload' | 'back_forward' | 'prerender';

export type ExternalBillingRepair = { type: 'none' } | { type: 'clear' } | { type: 'rewind'; href: string } | { type: 'replace'; href: string };

export type AccountHistoryUpdate = {
    method: 'push' | 'replace';
    href: string;
};

type AwayFlag = {
    phase: 'away';
    anchor: number;
    kind: 'index' | 'length';
};

type RewindFlag = {
    phase: 'rewind';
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

export function readBillingHistoryAnchor(env: { historyLength: number; historyIndex: number | null }): BillingHistoryAnchor {
    if (env.historyIndex !== null) {
        return { anchor: env.historyIndex, kind: 'index' };
    }
    return { anchor: env.historyLength, kind: 'length' };
}

function isAnchor(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function readFlag(raw: string | null): AwayFlag | RewindFlag | 'invalid' | null {
    if (!raw) {
        return null;
    }
    try {
        const parsed = JSON.parse(raw) as { phase?: unknown; anchor?: unknown; kind?: unknown; href?: unknown };
        if (parsed.phase === 'away' && isAnchor(parsed.anchor) && (parsed.kind === 'index' || parsed.kind === 'length')) {
            return { phase: 'away', anchor: parsed.anchor, kind: parsed.kind };
        }
        if (parsed.phase === 'rewind' && typeof parsed.href === 'string') {
            const href = safeBillingReturnHref(parsed.href);
            if (!href) {
                return 'invalid';
            }
            return { phase: 'rewind', href };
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
    historyIndex: number | null;
    href: string;
    persisted: boolean;
}): ExternalBillingRepair {
    const flag = readFlag(input.rawFlag);
    if (flag === null) {
        return { type: 'none' };
    }
    if (flag === 'invalid') {
        return { type: 'clear' };
    }
    if (flag.phase === 'rewind') {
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
    const current = flag.kind === 'index' ? input.historyIndex : input.historyLength;
    if (current === null || current - flag.anchor !== 2) {
        return { type: 'clear' };
    }
    const href = safeBillingReturnHref(input.href);
    if (!href) {
        return { type: 'clear' };
    }
    return { type: 'rewind', href };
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
        const href = safeBillingReturnHref(action.href);
        if (!href) {
            return;
        }
        try {
            io.storage.setItem(BILLING_HISTORY_STORAGE_KEY, JSON.stringify({ phase: 'rewind', href }));
        } catch {
            return;
        }
        io.go(-2);
        return;
    }
    const href = safeBillingReturnHref(action.href);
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
        anchor?: BillingHistoryAnchor;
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
    const anchor = io?.anchor ?? (typeof window !== 'undefined' ? readBillingHistoryAnchor({ historyLength: window.history.length, historyIndex: historyIndex(window) }) : null);
    if (storage && anchor) {
        try {
            storage.setItem(BILLING_HISTORY_STORAGE_KEY, JSON.stringify({ phase: 'away', anchor: anchor.anchor, kind: anchor.kind }));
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
    historyIndex: number | null;
    href: string;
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
        historyIndex: env.historyIndex,
        href: env.href,
        persisted,
    });
    if (action.type === 'rewind' || action.type === 'replace') {
        state.started = true;
    }
    applyExternalBillingRepair(action, env);
    return action;
}

function historyIndex(target: Window): number | null {
    const navigation = (target as Window & { navigation?: { currentEntry?: { index?: number } | null } }).navigation;
    const index = navigation?.currentEntry?.index;
    return isAnchor(index) ? index : null;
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
        historyIndex: historyIndex(window),
        href: `${window.location.pathname}${window.location.search}`,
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
