export const PROFIT_MAP_MODES = ['pickup', 'delivery'] as const;
export type ProfitMapMode = (typeof PROFIT_MAP_MODES)[number];

export const PROFIT_MAP_METRICS = ['rpm', 'net_profit', 'load_count'] as const;
export type ProfitMapMetric = (typeof PROFIT_MAP_METRICS)[number];

export const PROFIT_MAP_RANGES = ['6m', '3m', '12m', 'ytd', 'all'] as const;
export type ProfitMapRange = (typeof PROFIT_MAP_RANGES)[number];

export const PROFIT_MAP_RANGE_LABELS: Record<ProfitMapRange, string> = {
    '6m': 'Last 6 Months',
    '3m': 'Last 3 Months',
    '12m': 'Last 12 Months',
    ytd: 'YTD',
    all: 'All Time',
};

export const PROFIT_MAP_RANGE_SHORT: Record<ProfitMapRange, string> = {
    '6m': '6M',
    '3m': '3M',
    '12m': '12M',
    ytd: 'YTD',
    all: 'All',
};

export const PROFIT_MAP_METRIC_LABELS: Record<ProfitMapMetric, string> = {
    rpm: 'Avg RPM',
    net_profit: 'Net Profit',
    load_count: 'Load Count',
};

export type ProfitMapTone = 'strong' | 'average' | 'weak' | 'empty';

export type ProfitMapTiers = {
    strongMinPerMile: number;
    averageMinPerMile: number;
    averageMaxPerMile: number;
    weakMaxPerMile: number;
    breakEvenPerMile: number;
    source: 'cost_profile' | 'defaults';
};

export type ProfitMapLoad = {
    id: string;
    tenantId: string;
    status: string;
    originCity: string | null;
    originState: string | null;
    destinationCity: string | null;
    destinationState: string | null;
    pickupDate: string | null;
    deliveryDate: string | null;
    loadedMiles: number | null;
    linehaulCents: number | null;
    fscCents: number | null;
    accessorialsCents: number | null;
    bcoGrossCents: number | null;
    rpm: number | null;
    equipmentType: string | null;
    createdAt: string | null;
    loadNumber?: string | null;
    brokerOrAgent?: string | null;
    agentCode?: string | null;
};

export type ProfitMapContact = {
    id: string;
    fullName: string;
    company: string | null;
    contactType: string | null;
};

export type ProfitMapQuery = {
    mode: ProfitMapMode;
    metric: ProfitMapMetric;
    equipment: string | null;
    range: ProfitMapRange;
    state: string | null;
    agent: string | null;
    view: 'loads' | 'agents';
};

export type ProfitMapStateRow = {
    code: string;
    name: string;
    loadCount: number;
    avgRpm: number | null;
    netProfitCents: number;
    revenueCents: number;
    avgMarginPercent: number | null;
    tone: ProfitMapTone;
    metricValue: number | null;
};

export type ProfitMapLaneRow = {
    rank: number;
    originCity: string;
    originState: string;
    destinationCity: string;
    destinationState: string;
    label: string;
    loadCount: number;
    avgMiles: number | null;
    avgRpm: number | null;
    netProfitCents: number;
};

export type ProfitMapAgentRank = {
    rank: number;
    key: string;
    label: string;
    shortLabel: string;
    loadCount: number;
    avgRpm: number | null;
    netProfitCents: number;
    revenueCents: number;
    avgMarginPercent: number | null;
};

export type ProfitMapAgentLoadRow = {
    id: string;
    loadNumber: string;
    label: string;
    dateLabel: string;
    miles: number | null;
    avgRpm: number | null;
    netProfitCents: number;
};

export type ProfitMapTrendPoint = {
    key: string;
    label: string;
    netProfitCents: number;
};

export type ProfitMapInspector = {
    code: string;
    name: string;
    tone: ProfitMapTone;
    statusLabel: string;
    loadCount: number;
    avgMarginPercent: number | null;
    totalProfitCents: number;
    avgRpm: number | null;
    trend: ProfitMapTrendPoint[];
    trendChangePercent: number | null;
    trendLabel: string;
    lanes: ProfitMapLaneRow[];
    agents: ProfitMapAgentRank[];
    agentLoads: ProfitMapAgentLoadRow[];
};

export type ProfitMapKpis = {
    topEarningState: { code: string; name: string; avgRpm: number | null } | null;
    statesRun: number;
    loadsTotal: number;
    fleetAvgRpm: number | null;
    fleetAvgRpmChangePercent: number | null;
    lowestMarginState: { code: string; name: string; avgRpm: number | null } | null;
};

export type ProfitMapSnapshot = {
    companyName: string;
    query: ProfitMapQuery;
    rangeLabel: string;
    rangeCaption: string;
    equipmentTypes: string[];
    tiers: ProfitMapTiers;
    kpis: ProfitMapKpis;
    states: ProfitMapStateRow[];
    inspector: ProfitMapInspector | null;
    selectedState: string | null;
    agents: Array<{ key: string; label: string; shortLabel: string }>;
    selectedAgent: { key: string; label: string; shortLabel: string } | null;
};
