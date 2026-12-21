import type { AppRole } from '@/lib/auth/access';

export const LOADS_SECTION_TABS = ['loads', 'billing', 'reports', 'history'] as const;
export type LoadsSectionTab = (typeof LOADS_SECTION_TABS)[number];

export const LOADS_SECTION_PATHS: Record<LoadsSectionTab, string> = {
    loads: '/loads',
    billing: '/loads/billing',
    reports: '/loads/reports',
    history: '/loads/history',
};

export const LOADS_SECTION_LABELS: Record<LoadsSectionTab, string> = {
    loads: 'Loads',
    billing: 'Billing',
    reports: 'Reports',
    history: 'History',
};

export const LOADS_SIDEBAR_ITEMS: Array<{ tab: LoadsSectionTab; label: string }> = [
    { tab: 'loads', label: 'Loads' },
    { tab: 'billing', label: 'Billing' },
    { tab: 'reports', label: 'Reports' },
    { tab: 'history', label: 'History' },
];

/** Billing tab and sidebar link are hidden from drivers, with layout placeholders kept for pixel-locked tabs. */
export function canSeeLoadsBilling(role: AppRole | null | undefined): boolean {
    return role != null && role !== 'driver';
}

/** Financial table fields (e.g. RPM) stay hidden from drivers regardless of column picker. */
export function canSeeLoadsFinancialColumns(role: AppRole | null | undefined): boolean {
    return role != null && role !== 'driver';
}

export function visibleLoadsSectionTabs(role: AppRole | null | undefined): LoadsSectionTab[] {
    return LOADS_SECTION_TABS.filter((tab) => tab !== 'billing' || canSeeLoadsBilling(role));
}

export function loadsSectionFromPath(pathname: string): LoadsSectionTab {
    if (pathname === '/loads/import' || pathname.startsWith('/loads/import/') || pathname === '/loads/create' || pathname.startsWith('/loads/create/')) {
        return 'loads';
    }
    if (pathname.startsWith('/loads/billing')) {
        return 'billing';
    }
    if (pathname.startsWith('/loads/reports')) {
        return 'reports';
    }
    if (pathname.startsWith('/loads/history')) {
        return 'history';
    }
    return 'loads';
}

export function isLoadsAreaPath(pathname: string): boolean {
    return pathname === '/loads' || pathname.startsWith('/loads/');
}

export function initialLoadsSidebarMenu(pathname: string): string {
    return isLoadsAreaPath(pathname) ? 'loads' : '';
}