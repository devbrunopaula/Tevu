export const FREIGHT_EQUIPMENT = ['Dry Van', 'Reefer', 'Flatbed', 'Step Deck'] as const;

export type FreightEquipment = (typeof FREIGHT_EQUIPMENT)[number];

export type LoadVerdict = 'good' | 'borderline' | 'pass';

export type HosPlan = {
    milesPerShift: 650;
    shifts: number;
    driveHours: number;
    resets10h: number;
    minDaysSolo: number;
    feasibleSolo: boolean;
};

export type CalculatorInput = {
    pickup: string;
    dropoff: string;
    offer: number;
    loadedMiles: number;
    deadheadMiles: number;
    tripDays: number;
};

export type CostRates = {
    cpm: number;
    fuelPerMile: number;
    iftaPerMile: number;
    mpg: number;
    dieselPrice: number;
    targetRatePerMile: number;
};

export type CalculatorResult = {
    pickup: string;
    dropoff: string;
    pickupState: string | null;
    dropoffState: string | null;
    offer: number;
    loadedMiles: number;
    deadheadMiles: number;
    tripDays: number;
    totalMiles: number;
    boardRpm: number;
    trueRpm: number;
    fuelCost: number;
    truckCost: number;
    iftaCost: number;
    totalCost: number;
    netProfit: number;
    profitPerDay: number;
    marginPercent: number;
    cpm: number;
    destExitPercent: number;
    destExitDeadhead: number;
    destExitLabel: string;
    hos: HosPlan;
    verdict: LoadVerdict;
    badge: string;
    whyTitle: string;
    whyBody: string;
};

export type FreightIntelLoad = {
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
    deadheadMiles: number | null;
    linehaulCents: number | null;
    fscCents: number | null;
    accessorialsCents: number | null;
    bcoGrossCents: number | null;
    rpm: number | null;
    equipmentType: string | null;
    brokerOrAgent: string | null;
    agentCode: string | null;
    driverName: string | null;
    createdAt: string | null;
};

export type InOutStateRow = {
    code: string;
    name: string;
    inboundRpm: number | null;
    outboundRpm: number | null;
    paperInboundRpm: number | null;
    trueInboundRpm: number | null;
    exitDeadheadMiles: number;
    avgExitDeadhead: number;
    bailOutRate: number;
    inboundLoads: number;
    outboundLoads: number;
    dropCount: number;
    tone: 'worth' | 'trap' | 'avoid' | 'empty';
    trapLabel: string;
};

export type InOutSnapshot = {
    companyName: string;
    loadCount: number;
    empty: boolean;
    emptyMessage: string | null;
    kpis: {
        bestInbound: { code: string; name: string; rpm: number } | null;
        highestBailOut: { code: string; name: string; rate: number; exitDh: number } | null;
        fleetAvgExitDh: number;
        trapStates: string[];
    };
    states: InOutStateRow[];
    selected: InOutStateRow | null;
    minInboundRateNeeded: number | null;
};

export type MarketStateRow = {
    code: string;
    name: string;
    score: number;
    heat: 'hot' | 'tight' | 'balanced' | 'loose';
    heatLabel: string;
    avgRpm: number | null;
    freightBalance: number | null;
    avgDiesel: number | null;
    tenantRpm: number | null;
    publicRpm: number | null;
    source: 'tenant' | 'public' | 'blended';
};

export type MarketLane = {
    origin: string;
    destination: string;
    rpm: number;
    heatLabel: string;
};

export type MarketSnapshot = {
    equipment: FreightEquipment;
    asOf: string;
    freshnessLabel: string;
    publicFeeds: boolean;
    footnote: string;
    kpis: {
        hottest: { code: string; name: string; score: number } | null;
        tightestRegion: { name: string; wow: number } | null;
        loosest: { code: string; name: string; score: number } | null;
        usAvgSpotRate: number | null;
        wow: number | null;
    };
    states: MarketStateRow[];
    selected: MarketStateRow | null;
    lanes: MarketLane[];
    trend: Array<{ week: string; rpm: number }>;
};
