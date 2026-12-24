import { DEFAULT_WEEK_DEFINITION, type WeekDefinition } from '@/lib/account/week-definition';
import type { FuelMpgSnapshot } from '@/lib/fuel/types';
import { buildComplianceMaintenanceSummary, type FleetComplianceMaintenanceRow } from '@/lib/fleet-overview/compliance-maintenance';
import { buildPendingSettlementSummary, type FleetPendingSettlementSummary } from '@/lib/fleet-overview/pending-settlement';
import { emptyFuelMpgSnapshot } from '@/lib/fuel/snapshot';
import { referenceSnapshotBenchmark } from '@/lib/fuel/national-diesel-snapshot';
import {
    compareNumericPeriods,
    dispatchKpis,
    isLoadStatus,
    loadAnchorInstant,
    loadsInPeriod,
    periodInstantRange,
    priorKpiPeriodBounds,
    rpmSparklineSeries,
    type DispatchLoad,
    type KpiPeriod,
    type LoadStatus,
    type PeriodMetricComparison,
} from '@/lib/loads/dispatch';

export const FLEET_KPI_PERIODS = ['week', '30_days', 'ytd'] as const;
export type FleetKpiPeriod = (typeof FLEET_KPI_PERIODS)[number];

export const FLEET_KPI_PERIOD_LABELS: Record<FleetKpiPeriod, string> = {
    week: 'This week',
    '30_days': '30 days',
    ytd: 'YTD',
};

export const FLEET_KPI_DEFAULT_PERIOD: Record<'trucks' | 'loads' | 'delivered', FleetKpiPeriod> = {
    trucks: '30_days',
    loads: '30_days',
    delivered: 'ytd',
};

export type FleetProfitPeriod = 'month' | 'week';

export type FleetComplianceAlert = {
    id: string;
    kind: 'dot_inspection' | 'dot_medical';
    title: string;
    subjectLabel: string;
    dueLabel: string;
    expiresInDays: number;
    tone: 'danger' | 'warning';
    avatarUrl?: string | null;
};

export type FleetDocumentRow = {
    id: string;
    fileName: string;
    subtitle: string;
    amountCents: number | null;
    href: string | null;
};

export type FleetLatestLoadRow = {
    id: string;
    loadNumber: string;
    route: string;
    status: LoadStatus;
    agent: string;
    deliveryLabel: string;
    loadedMiles: number | null;
    grossCents: number | null;
    rpm: number | null;
    truckLabel: string;
    driverName: string;
    driverUserId: string | null;
    driverAvatarUrl: string | null;
};

export type FleetWeeklyProfitDay = {
    key: string;
    label: string;
    revenueCents: number;
    fuelAndCostCents: number;
};

export type FleetStateProfit = {
    code: string;
    avgRpm: number | null;
    loadCount: number;
};

export type FleetStateProfitTone = 'strong' | 'average' | 'weak' | 'empty';

export type FleetKpiWindow = {
    trucksInRoute: { active: number; fleetSize: number; comparison: PeriodMetricComparison };
    revenue1099: { totalGrossCents: number | null; sparkline: number[] };
    ratePerMile: { avgRpm: number | null; series: { label: string; value: number }[] };
    fuelCost: { totalCostCents: number | null; series: { label: string; value: number }[] };
    costPerMile: { avgCpm: number | null; series: { label: string; value: number }[] };
    totalLoads: { count: number; comparison: PeriodMetricComparison; sparkline: number[] };
    deliveredLoads: { count: number; comparison: PeriodMetricComparison };
};

export type FleetOverviewMetrics = {
    trucksInRoute: FleetKpiWindow['trucksInRoute'];
    totalLoads: FleetKpiWindow['totalLoads'];
    deliveredLoads: FleetKpiWindow['deliveredLoads'];
    /** Precomputed This week / 30 days / This year windows so the KPI menus switch without another request. */
    kpiByPeriod: Record<FleetKpiPeriod, FleetKpiWindow>;
    profitability: {
        netProfitCents: number | null;
        totalGrossCents: number | null;
        fuelAndCostCents: number | null;
        weeklyDays: FleetWeeklyProfitDay[];
        last7DaysRevenue: { label: string; revenueCents: number }[];
    };
    /** Month average RPM and fuel series for the Statistics card. */
    pulse: {
        avgRpm: number | null;
        rpmSparkline: number[];
        fuelCostCents: number | null;
        fuelSparkline: number[];
    };
    /** Pickup-state profitability for the mini map. States with no loads are omitted. */
    stateProfits: FleetStateProfit[];
    latestLoads: FleetLatestLoadRow[];
    complianceAlerts: FleetComplianceAlert[];
    recentDocuments: FleetDocumentRow[];
    liveTracking: { inRouteCount: number; hasLivePositions: boolean };
    fuelMpgSnapshot: FuelMpgSnapshot;
    pendingSettlement: FleetPendingSettlementSummary;
    complianceMaintenance: FleetComplianceMaintenanceRow[];
    costBreakdown?: {
        fixedMonthlyDollars: number;
        variableMonthlyDollars: number;
        fuelMonthlyDollars: number;
        totalMonthlyDollars: number;
    };
};

function startOfLast30Days(now: Date): Date {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - 29);
    return start;
}

function priorLast30Days(now: Date): { start: Date; end: Date } {
    const end = new Date(now);
    end.setHours(0, 0, 0, 0);
    end.setMilliseconds(-1);
    const start = new Date(end);
    start.setDate(start.getDate() - 29);
    start.setHours(0, 0, 0, 0);
    const priorEnd = new Date(start);
    priorEnd.setMilliseconds(-1);
    const priorStart = new Date(priorEnd);
    priorStart.setDate(priorStart.getDate() - 29);
    priorStart.setHours(0, 0, 0, 0);
    return { start: priorStart, end: priorEnd };
}

function priorYtdInstantRange(now: Date): { start: Date; end: Date } {
    const year = now.getFullYear() - 1;
    const start = new Date(year, 0, 1, 0, 0, 0, 0);
    const end = new Date(year, now.getMonth(), now.getDate(), 23, 59, 59, 999);
    return { start, end };
}

function filterLoadsByInstantBounds(loads: readonly DispatchLoad[], bounds: { start: Date; end: Date }): DispatchLoad[] {
    const startMs = bounds.start.getTime();
    const endMs = bounds.end.getTime();
    return loads.filter((load) => {
        const anchor = loadAnchorInstant(load);
        return anchor != null && anchor.getTime() >= startMs && anchor.getTime() <= endMs;
    });
}

function countDeliveredOrSettled(loads: readonly DispatchLoad[]): number {
    return loads.filter((load) => load.status === 'delivered' || load.status === 'settled').length;
}

function countInRoute(loads: readonly DispatchLoad[]): number {
    return loads.filter((load) => load.status === 'in_route').length;
}

export function loadTotalGrossCents(load: Pick<DispatchLoad, 'linehaulCents' | 'fscCents' | 'accessorialsCents'>): number {
    return (load.linehaulCents ?? 0) + (load.fscCents ?? 0) + (load.accessorialsCents ?? 0);
}

export function sumNetProfitCents(loads: readonly DispatchLoad[]): number | null {
    if (loads.length === 0) {
        return null;
    }
    let total = 0;
    let any = false;
    for (const load of loads) {
        if (load.bcoGrossCents != null) {
            total += load.bcoGrossCents;
            any = true;
        }
    }
    return any ? total : null;
}

export function sumTotalGrossCents(loads: readonly DispatchLoad[]): number | null {
    if (loads.length === 0) {
        return null;
    }
    let total = 0;
    let any = false;
    for (const load of loads) {
        const gross = loadTotalGrossCents(load);
        if (gross > 0) {
            total += gross;
            any = true;
        }
    }
    return any ? total : null;
}

export function deriveFuelAndCostCents(totalGrossCents: number | null, netProfitCents: number | null): number | null {
    if (totalGrossCents == null || netProfitCents == null) {
        return null;
    }
    return Math.max(0, totalGrossCents - netProfitCents);
}

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export function weeklyProfitDays(
    loads: readonly DispatchLoad[],
    now: Date,
    weekDef: WeekDefinition = DEFAULT_WEEK_DEFINITION,
): FleetWeeklyProfitDay[] {
    const bounds = periodInstantRange('week', now, weekDef);
    if (!bounds) {
        return WEEKDAY_LABELS.map((label, index) => ({ key: `d-${index}`, label, revenueCents: 0, fuelAndCostCents: 0 }));
    }
    const weekLoads = filterLoadsByInstantBounds(loads, bounds);
    const buckets = new Map<number, DispatchLoad[]>();
    for (let index = 0; index < 7; index += 1) {
        buckets.set(index, []);
    }
    for (const load of weekLoads) {
        const anchor = loadAnchorInstant(load);
        if (!anchor) {
            continue;
        }
        const dayIndex = (anchor.getDay() + 6) % 7;
        buckets.get(dayIndex)?.push(load);
    }
    return WEEKDAY_LABELS.map((label, index) => {
        const dayLoads = buckets.get(index) ?? [];
        const revenueCents = sumNetProfitCents(dayLoads) ?? 0;
        const grossCents = sumTotalGrossCents(dayLoads) ?? 0;
        const fuelAndCostCents = Math.max(0, grossCents - revenueCents);
        return { key: `d-${index}`, label, revenueCents, fuelAndCostCents };
    });
}

const STATE_NAME_TO_CODE: Record<string, string> = {
    alabama: 'AL',
    alaska: 'AK',
    arizona: 'AZ',
    arkansas: 'AR',
    california: 'CA',
    colorado: 'CO',
    connecticut: 'CT',
    delaware: 'DE',
    'district of columbia': 'DC',
    florida: 'FL',
    georgia: 'GA',
    hawaii: 'HI',
    idaho: 'ID',
    illinois: 'IL',
    indiana: 'IN',
    iowa: 'IA',
    kansas: 'KS',
    kentucky: 'KY',
    louisiana: 'LA',
    maine: 'ME',
    maryland: 'MD',
    massachusetts: 'MA',
    michigan: 'MI',
    minnesota: 'MN',
    mississippi: 'MS',
    missouri: 'MO',
    montana: 'MT',
    nebraska: 'NE',
    nevada: 'NV',
    'new hampshire': 'NH',
    'new jersey': 'NJ',
    'new mexico': 'NM',
    'new york': 'NY',
    'north carolina': 'NC',
    'north dakota': 'ND',
    ohio: 'OH',
    oklahoma: 'OK',
    oregon: 'OR',
    pennsylvania: 'PA',
    'rhode island': 'RI',
    'south carolina': 'SC',
    'south dakota': 'SD',
    tennessee: 'TN',
    texas: 'TX',
    utah: 'UT',
    vermont: 'VT',
    virginia: 'VA',
    washington: 'WA',
    'west virginia': 'WV',
    wisconsin: 'WI',
    wyoming: 'WY',
};

export function stateCodeFromLabel(value: string | null | undefined): string | null {
    if (!value) {
        return null;
    }
    const trimmed = value.trim();
    if (/^[A-Za-z]{2}$/.test(trimmed)) {
        return trimmed.toUpperCase();
    }
    return STATE_NAME_TO_CODE[trimmed.toLowerCase()] ?? null;
}

/** Profit-map bands: strong ≥ $3.25/mi, average $2.50–$3.24, weak below $2.50. */
export function stateProfitTone(avgRpm: number | null): FleetStateProfitTone {
    if (avgRpm == null || !Number.isFinite(avgRpm)) {
        return 'empty';
    }
    if (avgRpm >= 3.25) {
        return 'strong';
    }
    if (avgRpm >= 2.5) {
        return 'average';
    }
    return 'weak';
}

export function buildStateProfits(loads: readonly DispatchLoad[]): FleetStateProfit[] {
    const buckets = new Map<string, DispatchLoad[]>();
    for (const load of loads) {
        const code = stateCodeFromLabel(load.originState);
        if (!code) {
            continue;
        }
        const list = buckets.get(code) ?? [];
        list.push(load);
        buckets.set(code, list);
    }
    return Array.from(buckets.entries())
        .map(([code, stateLoads]) => ({
            code,
            loadCount: stateLoads.length,
            avgRpm: dispatchKpis(stateLoads).avgRpm,
        }))
        .sort((left, right) => left.code.localeCompare(right.code));
}

export function formatCompactMoney(cents: number | null): string {
    if (cents == null || !Number.isFinite(cents)) {
        return '—';
    }
    const dollars = cents / 100;
    if (Math.abs(dollars) >= 1000) {
        const compact = dollars / 1000;
        const rounded = Math.round(compact * 10) / 10;
        return `$${rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(1)}K`;
    }
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(dollars);
}

export function formatExpiresInDays(days: number): string {
    if (days <= 0) {
        return 'Expired';
    }
    if (days === 1) {
        return 'Expires in 1 day';
    }
    return `Expires in ${days} days`;
}

function daysUntil(dateIso: string, now: Date): number {
    const due = new Date(`${dateIso}T12:00:00`);
    const today = new Date(now);
    today.setHours(12, 0, 0, 0);
    return Math.ceil((due.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
}

function formatDueDate(dateIso: string): string {
    const due = new Date(`${dateIso}T12:00:00`);
    return due.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export type ComplianceSource = {
    truckUnitLabel: string | null;
    dotInspectionDueOn: string | null;
    pmServiceDueOn: string | null;
    pmServiceLabel: string | null;
    operators: Array<{
        id: string;
        userId: string;
        displayName: string;
        medicalExpiresOn: string | null;
        avatarUrl: string | null;
    }>;
};

export function buildComplianceAlerts(source: ComplianceSource, now: Date): FleetComplianceAlert[] {
    const alerts: FleetComplianceAlert[] = [];
    const horizonDays = 45;

    if (source.dotInspectionDueOn) {
        const expiresInDays = daysUntil(source.dotInspectionDueOn, now);
        if (expiresInDays <= horizonDays) {
            alerts.push({
                id: `dot-inspection-${source.dotInspectionDueOn}`,
                kind: 'dot_inspection',
                title: 'DOT Annual Inspection',
                subjectLabel: source.truckUnitLabel ? `Truck #${source.truckUnitLabel}` : 'Fleet truck',
                dueLabel: `Annual DOT inspection due ${formatDueDate(source.dotInspectionDueOn)}`,
                expiresInDays,
                tone: expiresInDays <= 10 ? 'danger' : 'warning',
            });
        }
    }

    for (const operator of source.operators) {
        if (!operator.medicalExpiresOn) {
            continue;
        }
        const expiresInDays = daysUntil(operator.medicalExpiresOn, now);
        if (expiresInDays > horizonDays) {
            continue;
        }
        alerts.push({
            id: `dot-medical-${operator.id}`,
            kind: 'dot_medical',
            title: 'DOT Medical Card',
            subjectLabel: operator.displayName,
            dueLabel: `Medical examiner certificate due ${formatDueDate(operator.medicalExpiresOn)}`,
            expiresInDays,
            tone: expiresInDays <= 10 ? 'danger' : 'warning',
            avatarUrl: operator.avatarUrl,
        });
    }

    alerts.sort((left, right) => left.expiresInDays - right.expiresInDays);
    return alerts.slice(0, 4);
}

export type FleetMemberLookup = Map<string, { userId: string; name: string; avatarUrl: string | null }>;

function resolveDriver(
    driverName: string | null,
    members: FleetMemberLookup,
): { name: string; userId: string | null; avatarUrl: string | null } {
    const trimmed = driverName?.trim() ?? '';
    if (!trimmed) {
        return { name: 'Unassigned', userId: null, avatarUrl: null };
    }
    const lower = trimmed.toLowerCase();
    for (const member of Array.from(members.values())) {
        if (member.name.toLowerCase() === lower) {
            return { name: member.name, userId: member.userId, avatarUrl: member.avatarUrl };
        }
    }
    return { name: trimmed, userId: null, avatarUrl: null };
}

export function buildLatestLoadRows(loads: readonly DispatchLoad[], members: FleetMemberLookup, truckLabel: string | null, limit = 5): FleetLatestLoadRow[] {
    const sorted = [...loads].sort((left, right) => {
        const leftMs = loadAnchorInstant(left)?.getTime() ?? 0;
        const rightMs = loadAnchorInstant(right)?.getTime() ?? 0;
        return rightMs - leftMs;
    });
    const rows: FleetLatestLoadRow[] = [];
    for (const load of sorted) {
        if (!isLoadStatus(load.status)) {
            continue;
        }
        const driver = resolveDriver(load.driverName, members);
        const grossCents =
            load.linehaulCents != null || load.fscCents != null || load.accessorialsCents != null
                ? (load.linehaulCents ?? 0) + (load.fscCents ?? 0) + (load.accessorialsCents ?? 0)
                : null;
        const miles = typeof load.loadedMiles === 'number' && load.loadedMiles > 0 ? load.loadedMiles : null;
        const rpm = grossCents != null && miles != null ? grossCents / 100 / miles : null;
        rows.push({
            id: load.id,
            loadNumber: (load.loadNumber ?? load.id.slice(0, 8)).replace(/^#/, ''),
            route: `${load.originCity ?? '—'}, ${load.originState ?? '—'} → ${load.destinationCity ?? '—'}, ${load.destinationState ?? '—'}`,
            status: load.status,
            agent: load.agentCode && /^[A-Z]{3}$/.test(load.agentCode) ? load.agentCode : '—',
            deliveryLabel: formatDeliveryLabel(load),
            loadedMiles: miles,
            grossCents,
            rpm,
            truckLabel: truckLabel ? `T-${truckLabel.replace(/^T-?/i, '')}` : '—',
            driverName: driver.name,
            driverUserId: driver.userId,
            driverAvatarUrl: driver.avatarUrl,
        });
        if (rows.length >= limit) {
            break;
        }
    }
    return rows;
}

function formatDeliveryLabel(load: Pick<DispatchLoad, 'deliveryAt' | 'deliveryDate'>): string {
    const timestamp = load.deliveryAt ?? load.deliveryDate;
    if (!timestamp) {
        return '—';
    }
    const day = timestamp.slice(0, 10);
    const timeMatch = /(?:T|\s)(\d{2}:\d{2})/.exec(timestamp);
    const parsed = new Date(`${day}T12:00:00`);
    const dateLabel = parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    if (timeMatch) {
        const [hour, minute] = timeMatch[1].split(':').map(Number);
        const clock = new Date(2000, 0, 1, hour, minute);
        const timeLabel = clock.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
        return `${dateLabel} · ${timeLabel}`;
    }
    return dateLabel;
}

export function buildRecentDocuments(loads: readonly DispatchLoad[], limit = 3): FleetDocumentRow[] {
    const items: Array<{ sortMs: number; row: FleetDocumentRow }> = [];
    for (const load of loads) {
        for (const document of load.documents) {
            if (document.docType !== 'rate_confirmation' && document.docType !== 'pod') {
                continue;
            }
            const anchor = loadAnchorInstant(load)?.getTime() ?? 0;
            const loadNumber = (load.loadNumber ?? load.id.slice(0, 8)).replace(/^#/, '');
            const amountCents = document.docType === 'rate_confirmation' ? load.linehaulCents : load.bcoGrossCents;
            const prefix = document.docType === 'rate_confirmation' ? 'RC' : 'POD';
            const fileName = document.fileName || `${prefix}-${loadNumber}.pdf`;
            const subtitleType = document.docType === 'rate_confirmation' ? 'Rate Confirmation' : 'Proof of Delivery';
            const subtitleDate = formatDeliveryLabel(load);
            items.push({
                sortMs: anchor,
                row: {
                    id: document.id,
                    fileName,
                    subtitle: `${subtitleType} · ${subtitleDate}`,
                    amountCents,
                    href: `/loads/${load.id}`,
                },
            });
        }
    }
    items.sort((left, right) => right.sortMs - left.sortMs);
    return items.slice(0, limit).map((entry) => entry.row);
}

function fleetKpiBounds(period: FleetKpiPeriod, now: Date, weekDef: WeekDefinition): { start: Date; end: Date } {
    if (period === '30_days') {
        const end = new Date(now);
        end.setHours(23, 59, 59, 999);
        return { start: startOfLast30Days(now), end };
    }
    const bounds = periodInstantRange(period === 'week' ? 'week' : 'ytd', now, weekDef);
    if (!bounds) {
        const end = new Date(now);
        end.setHours(23, 59, 59, 999);
        return { start: startOfLast30Days(now), end };
    }
    return bounds;
}

function fleetKpiPriorBounds(period: FleetKpiPeriod, now: Date, weekDef: WeekDefinition): { start: Date; end: Date } {
    if (period === 'week') {
        return priorKpiPeriodBounds('week', now, weekDef);
    }
    if (period === '30_days') {
        return priorLast30Days(now);
    }
    return priorYtdInstantRange(now);
}

/** Counts for one Fleet Overview KPI window. Trucks are in-route loads, delivered loads are delivered or settled, and total loads are every load anchored in the window. */
export function fleetKpiSnapshot(
    loads: readonly DispatchLoad[],
    period: FleetKpiPeriod,
    now: Date,
    fleetTruckCount: number,
    weekDef: WeekDefinition = DEFAULT_WEEK_DEFINITION,
): FleetKpiWindow {
    const current = filterLoadsByInstantBounds(loads, fleetKpiBounds(period, now, weekDef));
    const prior = filterLoadsByInstantBounds(loads, fleetKpiPriorBounds(period, now, weekDef));
    const active = countInRoute(current);
    const delivered = countDeliveredOrSettled(current);
    const bounds = fleetKpiBounds(period, now, weekDef);
    const bucketCount = 7;
    const revenueBuckets = new Array<number>(bucketCount).fill(0);
    const spanMs = Math.max(bounds.end.getTime() - bounds.start.getTime(), 1);
    for (const load of current) {
        const instant = loadAnchorInstant(load);
        if (!instant) continue;
        const ratio = (instant.getTime() - bounds.start.getTime()) / spanMs;
        const idx = Math.max(0, Math.min(bucketCount - 1, Math.floor(ratio * bucketCount)));
        revenueBuckets[idx] += Math.round(loadTotalGrossCents(load) / 100);
    }
    return {
        trucksInRoute: {
            active,
            fleetSize: fleetTruckCount,
            comparison: compareNumericPeriods(active, countInRoute(prior)),
        },
        revenue1099: {
            totalGrossCents: sumTotalGrossCents(current),
            sparkline: revenueBuckets,
        },
        ratePerMile: computeRatePerMileWindow(current, period),
        fuelCost: computeFuelCostWindow(current, period),
        costPerMile: computeCostPerMileWindow(current, period),
        totalLoads: {
            count: current.length,
            comparison: compareNumericPeriods(current.length, prior.length),
            sparkline: fleetSparklineFromLoads(current),
        },
        deliveredLoads: {
            count: delivered,
            comparison: compareNumericPeriods(delivered, countDeliveredOrSettled(prior)),
        },
    };
}

export function buildFleetOverviewMetrics(input: {
    loads: readonly DispatchLoad[];
    fleetTruckCount: number;
    truckUnitLabel: string | null;
    members: FleetMemberLookup;
    compliance: ComplianceSource;
    now: Date;
    weekDefinition?: WeekDefinition;
}): FleetOverviewMetrics {
    const weekDef = input.weekDefinition ?? DEFAULT_WEEK_DEFINITION;
    const { loads, now, fleetTruckCount } = input;
    const kpiByPeriod = {
        week: fleetKpiSnapshot(loads, 'week', now, fleetTruckCount, weekDef),
        '30_days': fleetKpiSnapshot(loads, '30_days', now, fleetTruckCount, weekDef),
        ytd: fleetKpiSnapshot(loads, 'ytd', now, fleetTruckCount, weekDef),
    };

    const monthLoads = loadsInPeriod(loads, 'month', now, weekDef);
    const netProfitCents = sumNetProfitCents(monthLoads);
    const totalGrossCents = sumTotalGrossCents(monthLoads);
    const fuelAndCostCents = deriveFuelAndCostCents(totalGrossCents, netProfitCents);
    const weeklyDays = weeklyProfitDays(loads, now, weekDef);
    const monthKpis = dispatchKpis(monthLoads);

    return {
        trucksInRoute: kpiByPeriod.week.trucksInRoute,
        totalLoads: kpiByPeriod['30_days'].totalLoads,
        deliveredLoads: kpiByPeriod.ytd.deliveredLoads,
        kpiByPeriod,
        profitability: {
            netProfitCents,
            totalGrossCents,
            fuelAndCostCents,
            weeklyDays,
            last7DaysRevenue: buildLast7DaysRevenueSeries(loads, now),
        },
        pulse: {
            avgRpm: monthKpis.avgRpm,
            rpmSparkline: rpmSparklineSeries(monthLoads),
            fuelCostCents: fuelAndCostCents,
            fuelSparkline: weeklyDays.map((day) => Math.round(day.fuelAndCostCents / 100)),
        },
        stateProfits: buildStateProfits(loads),
        latestLoads: buildLatestLoadRows(loads, input.members, input.truckUnitLabel),
        complianceAlerts: buildComplianceAlerts(input.compliance, now),
        recentDocuments: buildRecentDocuments(loads),
        liveTracking: {
            inRouteCount: countInRoute(loads),
            hasLivePositions: false,
        },
        fuelMpgSnapshot: emptyFuelMpgSnapshot(referenceSnapshotBenchmark(), now, weekDef),
        pendingSettlement: buildPendingSettlementSummary(loads, now),
        complianceMaintenance: buildComplianceMaintenanceSummary(input.compliance, now),
    };
}

export function fleetSparklineFromLoads(loads: readonly DispatchLoad[]): number[] {
    const counts = new Array<number>(4).fill(0);
    const sorted = [...loads].sort((left, right) => {
        const leftMs = loadAnchorInstant(left)?.getTime() ?? 0;
        const rightMs = loadAnchorInstant(right)?.getTime() ?? 0;
        return leftMs - rightMs;
    });
    if (sorted.length === 0) {
        return counts;
    }
    sorted.forEach((load, index) => {
        const bucket = Math.min(counts.length - 1, Math.round((index * (counts.length - 1)) / Math.max(sorted.length - 1, 1)));
        counts[bucket] += 1;
    });
    return counts;
}

export function trucksRadialPercent(active: number, fleetSize: number): number {
    if (fleetSize <= 0) {
        return 0;
    }
    return Math.round((active / fleetSize) * 100);
}

export function deliveredRadialPercent(deliveredCount: number, totalLoads: number): number {
    if (totalLoads <= 0) {
        return 0;
    }
    return Math.min(100, Math.round((deliveredCount / totalLoads) * 100));
}

export function formatDeltaBadge(comparison: PeriodMetricComparison): string | null {
    if (comparison.trend === 'new' && comparison.current > 0) {
        return `+${comparison.current}`;
    }
    if (comparison.changePercent == null) {
        return null;
    }
    const rounded = Math.round(comparison.changePercent);
    if (rounded === 0) {
        return null;
    }
    return `${rounded > 0 ? '+' : ''}${rounded}%`;
}

export function activeLoadStatusesForKpi(): LoadStatus[] {
    return ['booked', 'picked_up', 'in_route'];
}

export function dispatchKpiLoads(loads: readonly DispatchLoad[]): ReturnType<typeof dispatchKpis> {
    return dispatchKpis(loads);
}

export type { PeriodMetricComparison, KpiPeriod };

const SHORT_DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function buildLast7DaysRevenueSeries(loads: readonly DispatchLoad[], now: Date): { label: string; revenueCents: number }[] {
    const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const dayMs = 24 * 60 * 60 * 1000;
    const days = Array.from({ length: 7 }, (_, i) => {
        const start = new Date(todayStart.getTime() - (6 - i) * dayMs);
        return {
            startMs: start.getTime(),
            endMs: start.getTime() + dayMs,
            label: SHORT_DAY_LABELS[start.getUTCDay()],
            revenueCents: 0,
        };
    });
    for (const load of loads) {
        const instant = loadAnchorInstant(load);
        if (!instant) continue;
        const ms = instant.getTime();
        for (const bucket of days) {
            if (ms >= bucket.startMs && ms < bucket.endMs) {
                bucket.revenueCents += loadTotalGrossCents(load);
                break;
            }
        }
    }
    return days.map(({ label, revenueCents }) => ({ label, revenueCents }));
}


const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;

function periodBucketKeyAndLabel(load: DispatchLoad, period: FleetKpiPeriod): { key: string; label: string; sortMs: number } | null {
    const instant = loadAnchorInstant(load);
    if (!instant) return null;
    const y = instant.getUTCFullYear();
    const m = instant.getUTCMonth();
    const d = instant.getUTCDate();
    if (period === 'ytd') {
        return {
            key: `${y}-${String(m + 1).padStart(2, '0')}`,
            label: SHORT_MONTHS[m],
            sortMs: Date.UTC(y, m, 1),
        };
    }
    const dayKey = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (period === 'week') {
        return {
            key: dayKey,
            label: SHORT_DAY_LABELS[instant.getUTCDay()],
            sortMs: Date.UTC(y, m, d),
        };
    }
    // 30_days: group by Week 1-4 of each calendar month ("Week 1 of November", etc.)
    const weekOfMonth = Math.min(4, Math.ceil(d / 7));
    return {
        key: `${y}-${String(m + 1).padStart(2, '0')}-W${weekOfMonth}`,
        label: `Week ${weekOfMonth} of ${FULL_MONTHS[m]}`,
        sortMs: Date.UTC(y, m, (weekOfMonth - 1) * 7 + 1),
    };
}

function computeRatePerMileWindow(
    loads: readonly DispatchLoad[],
    period: FleetKpiPeriod,
): { avgRpm: number | null; series: { label: string; value: number }[] } {
    let grossCents = 0;
    let totalMiles = 0;
    const buckets = new Map<string, { label: string; sortMs: number; grossCents: number; miles: number }>();
    for (const load of loads) {
        const miles = load.loadedMiles ?? 0;
        const gross = loadTotalGrossCents(load);
        if (miles <= 0 || gross <= 0) continue;
        grossCents += gross;
        totalMiles += miles;
        const info = periodBucketKeyAndLabel(load, period);
        if (!info) continue;
        const existing = buckets.get(info.key);
        if (existing) {
            existing.grossCents += gross;
            existing.miles += miles;
        } else {
            buckets.set(info.key, { label: info.label, sortMs: info.sortMs, grossCents: gross, miles });
        }
    }
    const series = Array.from(buckets.values())
        .sort((a, b) => a.sortMs - b.sortMs)
        .map((b) => ({ label: b.label, value: Number((b.grossCents / 100 / b.miles).toFixed(2)) }));
    const avgRpm = totalMiles > 0 ? grossCents / 100 / totalMiles : null;
    return { avgRpm, series };
}

function computeFuelCostWindow(
    loads: readonly DispatchLoad[],
    period: FleetKpiPeriod,
): { totalCostCents: number | null; series: { label: string; value: number }[] } {
    const buckets = new Map<string, { label: string; sortMs: number; costCents: number }>();
    for (const load of loads) {
        const gross = loadTotalGrossCents(load);
        const cost = deriveFuelAndCostCents(gross > 0 ? gross : null, load.bcoGrossCents ?? null);
        if (cost == null || cost <= 0) continue;
        const info = periodBucketKeyAndLabel(load, period);
        if (!info) continue;
        const existing = buckets.get(info.key);
        if (existing) {
            existing.costCents += cost;
        } else {
            buckets.set(info.key, { label: info.label, sortMs: info.sortMs, costCents: cost });
        }
    }
    const series = Array.from(buckets.values())
        .sort((a, b) => a.sortMs - b.sortMs)
        .map((b) => ({ label: b.label, value: Math.round(b.costCents / 100) }));
    const totalGross = sumTotalGrossCents(loads);
    const totalNet = sumNetProfitCents(loads);
    const totalCostCents = deriveFuelAndCostCents(totalGross, totalNet);
    return { totalCostCents, series };
}

function computeCostPerMileWindow(
    loads: readonly DispatchLoad[],
    period: FleetKpiPeriod,
): { avgCpm: number | null; series: { label: string; value: number }[] } {
    let costCents = 0;
    let totalMiles = 0;
    const buckets = new Map<string, { label: string; sortMs: number; costCents: number; miles: number }>();
    for (const load of loads) {
        const miles = load.loadedMiles ?? 0;
        const gross = loadTotalGrossCents(load);
        const cost = deriveFuelAndCostCents(gross > 0 ? gross : null, load.bcoGrossCents ?? null);
        if (miles <= 0 || cost == null || cost <= 0) continue;
        costCents += cost;
        totalMiles += miles;
        const info = periodBucketKeyAndLabel(load, period);
        if (!info) continue;
        const existing = buckets.get(info.key);
        if (existing) {
            existing.costCents += cost;
            existing.miles += miles;
        } else {
            buckets.set(info.key, { label: info.label, sortMs: info.sortMs, costCents: cost, miles });
        }
    }
    const series = Array.from(buckets.values())
        .sort((a, b) => a.sortMs - b.sortMs)
        .map((b) => ({ label: b.label, value: Number((b.costCents / 100 / b.miles).toFixed(2)) }));
    const avgCpm = totalMiles > 0 ? costCents / 100 / totalMiles : null;
    return { avgCpm, series };
}
