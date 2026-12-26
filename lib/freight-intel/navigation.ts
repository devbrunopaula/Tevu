export const FREIGHT_INTEL_PATHS = {
    calculator: '/freight-intel/calculator',
    states: '/freight-intel/states',
    agents: '/freight-intel/agents',
    inOut: '/freight-intel/in-out',
    market: '/freight-intel/market',
} as const;

export const FREIGHT_INTEL_SIDEBAR_ITEMS = [
    { href: FREIGHT_INTEL_PATHS.calculator, label: 'Load Calculator' },
    { href: FREIGHT_INTEL_PATHS.states, label: 'State Profit' },
    { href: FREIGHT_INTEL_PATHS.agents, label: 'Agent Profit' },
    { href: FREIGHT_INTEL_PATHS.inOut, label: 'In & Out States' },
    { href: FREIGHT_INTEL_PATHS.market, label: 'Market Heat Map' },
] as const;

export function isFreightIntelPath(pathname: string): boolean {
    return pathname === '/freight-intel' || pathname.startsWith('/freight-intel/') || pathname === '/profit-map' || pathname.startsWith('/profit-map/');
}

export function freightIntelInOutHref(state?: string | null): string {
    const code = state?.trim().toUpperCase();
    if (code && /^[A-Z]{2}$/.test(code)) {
        return `${FREIGHT_INTEL_PATHS.inOut}?state=${code}`;
    }
    return FREIGHT_INTEL_PATHS.inOut;
}
