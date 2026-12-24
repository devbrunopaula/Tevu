export const SETTLEMENTS_TABS = [
    { href: '/settlements', label: 'Statements', match: (path: string) => path === '/settlements' || path === '/settlements/new' || /^\/settlements\/[0-9a-f-]{36}$/i.test(path) },
    { href: '/settlements/deductions', label: 'Deductions & Escrow', match: (path: string) => path.startsWith('/settlements/deductions') },
    { href: '/settlements/fuel-deductions', label: 'Fuel Deductions', match: (path: string) => path.startsWith('/settlements/fuel-deductions') },
    { href: '/settlements/pay-plans', label: 'Pay Plans', match: (path: string) => path.startsWith('/settlements/pay-plans') },
    { href: '/settlements/reports', label: 'Year-End Reports', match: (path: string) => path.startsWith('/settlements/reports') },
] as const;

export function isSettlementsSubpage(pathname: string): boolean {
    return pathname.startsWith('/settlements/') && pathname !== '/settlements';
}

export function settlementsTabHref(pathname: string): string {
    return SETTLEMENTS_TABS.find((tab) => tab.match(pathname))?.href ?? '/settlements';
}
