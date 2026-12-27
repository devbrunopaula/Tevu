import { calculateCostProfileMetrics } from '@/lib/cost-profile/calculations';
import { COST_PROFILE_DEFAULTS } from '@/lib/cost-profile/defaults';
import type { CostProfileRecord } from '@/lib/cost-profile/types';
import type { FuelPurchaseRecord } from '@/lib/fuel/types';
import { filterLoadsInInstantRange, type DispatchLoad } from '@/lib/loads/dispatch';

export const REPORTS_TABLE_ID = 'loads-reports';

export const REPORTS_DATE_PRESETS = ['last_7', 'last_30', 'last_90', 'ytd', 'last_12'] as const;
export type ReportsDatePreset = (typeof REPORTS_DATE_PRESETS)[number] | 'custom';

export const REPORTS_DATE_PRESET_LABELS: Record<Exclude<ReportsDatePreset, 'custom'>, string> = {
    last_7: 'Last 7 Days',
    last_30: 'Last 30 Days',
    last_90: 'Last 90 Days',
    ytd: 'Year to Date',
    last_12: 'Last 12 Months',
};

export const DEFAULT_REPORTS_DATE_PRESET: Exclude<ReportsDatePreset, 'custom'> = 'last_30';

export const REPORTS_COLUMNS = ['truck', 'loads', 'miles', 'revenue', 'driver', 'fuel', 'truckCost', 'netEarnings', 'netPerMile'] as const;
export type ReportsColumnId = (typeof REPORTS_COLUMNS)[number];

export const REPORTS_COLUMN_LABELS: Record<ReportsColumnId, string> = {
    truck: 'Truck',
    loads: 'Loads',
    miles: 'Miles',
    revenue: 'Revenue',
    driver: 'Driver',
    fuel: 'Fuel',
    truckCost: 'Truck Cost',
    netEarnings: 'Net Earnings',
    netPerMile: 'Net / Mile',
};

export const REPORTS_ANCHOR_COLUMN: ReportsColumnId = 'truck';
export const REPORTS_TOGGLEABLE_COLUMNS = REPORTS_COLUMNS.filter((id) => id !== REPORTS_ANCHOR_COLUMN);

const EXCLUDED_STATUSES = new Set(['draft', 'canceled', 'cancelled']);
const UNASSIGNED_TRUCK_KEY = '__none__';
const UNASSIGNED_TRUCK_LABEL = 'No truck';

export type ReportsDateRange = {
    start: Date;
    end: Date;
    startIso: string;
    endIso: string;
};

export type ReportsKpis = {
    grossCents: number;
    loadCount: number;
    loadedMiles: number;
    deadheadMiles: number;
    totalMiles: number;
    loadedPercent: number;
    deadheadPercent: number;
    ratePerMile: number | null;
    rangeLabel: string;
};

export type ReportsTruckRow = {
    id: string;
    truckKey: string;
    truckLabel: string;
    loadCount: number;
    loadedMiles: number;
    deadheadMiles: number;
    miles: number;
    revenueCents: number;
    driverCents: number;
    fuelCents: number;
    truckCostCents: number;
    netEarningsCents: number;
    netPerMile: number | null;
};

export type ReportsTotals = Omit<ReportsTruckRow, 'id' | 'truckKey' | 'truckLabel'> & {
    truckCount: number;
};

export type ReportsSnapshot = {
    kpis: ReportsKpis;
    rows: ReportsTruckRow[];
    totals: ReportsTotals;
};

/** Draft and canceled loads stay off Reports so cards and rows stay accurate. */
export function isReportableLoad(load: Pick<DispatchLoad, 'status'>): boolean {
    const status = load.status.trim().toLowerCase();
    return status.length > 0 && !EXCLUDED_STATUSES.has(status);
}

export function localIsoDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function startOfLocalDay(date: Date): Date {
    const copy = new Date(date);
    copy.setHours(0, 0, 0, 0);
    return copy;
}

function endOfLocalDay(date: Date): Date {
    const copy = new Date(date);
    copy.setHours(23, 59, 59, 999);
    return copy;
}

function addLocalDays(date: Date, days: number): Date {
    const copy = startOfLocalDay(date);
    copy.setDate(copy.getDate() + days);
    return copy;
}

function rangeFromIso(startIso: string, endIso: string): ReportsDateRange {
    const [sy, sm, sd] = startIso.split('-').map(Number);
    const [ey, em, ed] = endIso.split('-').map(Number);
    const start = new Date(sy, sm - 1, sd, 0, 0, 0, 0);
    const end = new Date(ey, em - 1, ed, 23, 59, 59, 999);
    return { start, end, startIso, endIso };
}

/** Last N days matches the approved frame: today minus N through today (Last 30 Days = Nov 21–Dec 21). */
export function reportsPresetRange(preset: Exclude<ReportsDatePreset, 'custom'>, now: Date): ReportsDateRange {
    const end = endOfLocalDay(now);
    const endIso = localIsoDate(now);
    if (preset === 'ytd') {
        const start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
        return { start, end, startIso: localIsoDate(start), endIso };
    }
    if (preset === 'last_12') {
        const start = startOfLocalDay(now);
        start.setFullYear(start.getFullYear() - 1);
        return { start, end, startIso: localIsoDate(start), endIso };
    }
    const days = preset === 'last_7' ? 7 : preset === 'last_90' ? 90 : 30;
    const start = addLocalDays(now, -days);
    return { start: startOfLocalDay(start), end, startIso: localIsoDate(start), endIso };
}

export function reportsCustomRange(fromIso: string | null, toIso: string | null, now: Date): ReportsDateRange | null {
    const fallback = reportsPresetRange('last_30', now);
    const startIso = fromIso && /^\d{4}-\d{2}-\d{2}$/.test(fromIso) ? fromIso : null;
    const endIso = toIso && /^\d{4}-\d{2}-\d{2}$/.test(toIso) ? toIso : null;
    if (!startIso && !endIso) {
        return null;
    }
    const resolvedStart = startIso ?? fallback.startIso;
    const resolvedEnd = endIso ?? fallback.endIso;
    if (resolvedStart > resolvedEnd) {
        return rangeFromIso(resolvedEnd, resolvedStart);
    }
    return rangeFromIso(resolvedStart, resolvedEnd);
}

export function reportsRangeForSelection(
    preset: ReportsDatePreset,
    fromIso: string | null,
    toIso: string | null,
    now: Date,
): ReportsDateRange {
    if (preset === 'custom') {
        return reportsCustomRange(fromIso, toIso, now) ?? reportsPresetRange('last_30', now);
    }
    return reportsPresetRange(preset, now);
}

export function matchingReportsPreset(startIso: string, endIso: string, now: Date): ReportsDatePreset {
    for (const preset of REPORTS_DATE_PRESETS) {
        const range = reportsPresetRange(preset, now);
        if (range.startIso === startIso && range.endIso === endIso) {
            return preset;
        }
    }
    return 'custom';
}

export function reportsRangeLabel(preset: ReportsDatePreset): string {
    return preset === 'custom' ? 'Custom range' : REPORTS_DATE_PRESET_LABELS[preset];
}

export function formatReportsPickerDate(iso: string | null): string {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
        return '';
    }
    const [year, month, day] = iso.split('-').map(Number);
    return new Date(year, month - 1, day).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    });
}

function payloadObject(payload: unknown): Record<string, unknown> | null {
    if (!payload || typeof payload !== 'object') {
        return null;
    }
    const root = payload as Record<string, unknown>;
    const fields = root.fields && typeof root.fields === 'object' ? (root.fields as Record<string, unknown>) : null;
    const submitted = root.submitted && typeof root.submitted === 'object' ? (root.submitted as Record<string, unknown>) : null;
    return { ...fields, ...submitted, ...root };
}

function readPayloadNumber(source: Record<string, unknown> | null, keys: readonly string[]): number | null {
    if (!source) {
        return null;
    }
    for (const key of keys) {
        const raw = source[key];
        const value = raw && typeof raw === 'object' && 'value' in raw ? (raw as { value?: unknown }).value : raw;
        if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
            return value;
        }
        if (typeof value === 'string' && value.trim()) {
            const parsed = Number(value.replace(/,/g, ''));
            if (Number.isFinite(parsed) && parsed >= 0) {
                return parsed;
            }
        }
    }
    return null;
}

/** Deadhead miles from the saved load payload, or total miles minus loaded miles. */
export function deadheadMilesFromPayload(payload: unknown, loadedMiles: number | null): number | null {
    const source = payloadObject(payload);
    const explicit = readPayloadNumber(source, ['deadheadMiles', 'emptyMiles', 'deadhead', 'empty_miles', 'deadhead_miles']);
    if (explicit != null) {
        return explicit;
    }
    const total = readPayloadNumber(source, ['totalMiles', 'total_miles', 'miles']);
    if (total != null && loadedMiles != null && total >= loadedMiles) {
        return Math.round((total - loadedMiles) * 100) / 100;
    }
    return null;
}

export function loadRevenueCents(load: Pick<DispatchLoad, 'bcoGrossCents' | 'linehaulCents' | 'fscCents' | 'accessorialsCents'>): number {
    if (load.bcoGrossCents != null && Number.isFinite(load.bcoGrossCents)) {
        return Math.max(0, Math.round(load.bcoGrossCents));
    }
    const total = (load.linehaulCents ?? 0) + (load.fscCents ?? 0) + (load.accessorialsCents ?? 0);
    return total > 0 ? Math.round(total) : 0;
}

export function loadLoadedMiles(load: Pick<DispatchLoad, 'loadedMiles'>): number {
    return load.loadedMiles != null && Number.isFinite(load.loadedMiles) && load.loadedMiles > 0 ? load.loadedMiles : 0;
}

export function loadDeadheadMiles(load: Pick<DispatchLoad, 'deadheadMiles' | 'loadedMiles'>): number {
    if (load.deadheadMiles != null && Number.isFinite(load.deadheadMiles) && load.deadheadMiles > 0) {
        return load.deadheadMiles;
    }
    return 0;
}

export function normalizeTruckKey(value: string): string {
    return value
        .trim()
        .toUpperCase()
        .replace(/^(TRK|TRUCK|UNIT|T)[-#\s]*/i, '')
        .replace(/[^A-Z0-9]/g, '');
}

export function displayTruckLabel(raw: string | null | undefined, fallbackUnit: string | null | undefined): string {
    const label = raw?.trim() || fallbackUnit?.trim() || '';
    return label || UNASSIGNED_TRUCK_LABEL;
}

function truckIdentity(load: Pick<DispatchLoad, 'truckNumber'>, fallbackUnit: string | null): { key: string; label: string } {
    const raw = load.truckNumber?.trim() || fallbackUnit?.trim() || '';
    if (!raw) {
        return { key: UNASSIGNED_TRUCK_KEY, label: UNASSIGNED_TRUCK_LABEL };
    }
    return { key: normalizeTruckKey(raw) || UNASSIGNED_TRUCK_KEY, label: raw };
}

export function dollarsPerMileToCents(rate: number, miles: number): number {
    if (!Number.isFinite(rate) || !Number.isFinite(miles) || miles <= 0 || rate <= 0) {
        return 0;
    }
    return Math.round(rate * miles * 100);
}

export function truckOperatingCostPerMile(profile: CostProfileRecord): number {
    const metrics = calculateCostProfileMetrics(profile);
    return Math.round((metrics.fixedPerMile + profile.maintenancePerMile + profile.tiresPerMile) * 100) / 100;
}

function percentOf(part: number, whole: number): number {
    if (!Number.isFinite(whole) || whole <= 0 || !Number.isFinite(part) || part <= 0) {
        return 0;
    }
    return Math.round((part / whole) * 100);
}

function netPerMile(netCents: number, miles: number): number | null {
    if (!Number.isFinite(miles) || miles <= 0) {
        return null;
    }
    return Math.round((netCents / 100 / miles) * 100) / 100;
}

function emptyTotals(): ReportsTotals {
    return {
        truckCount: 0,
        loadCount: 0,
        loadedMiles: 0,
        deadheadMiles: 0,
        miles: 0,
        revenueCents: 0,
        driverCents: 0,
        fuelCents: 0,
        truckCostCents: 0,
        netEarningsCents: 0,
        netPerMile: null,
    };
}

function finishRow(row: Omit<ReportsTruckRow, 'netEarningsCents' | 'netPerMile'>): ReportsTruckRow {
    const netEarningsCents = row.revenueCents - row.driverCents - row.fuelCents - row.truckCostCents;
    return {
        ...row,
        netEarningsCents,
        netPerMile: netPerMile(netEarningsCents, row.miles),
    };
}

function fuelKey(value: string | null | undefined): string | null {
    if (!value?.trim()) {
        return null;
    }
    const key = normalizeTruckKey(value);
    return key || null;
}

function allocateFuelCents(
    purchases: readonly FuelPurchaseRecord[],
    range: ReportsDateRange,
    truckKeys: readonly string[],
    milesByKey: ReadonlyMap<string, number>,
): Map<string, number> {
    const assigned = new Map<string, number>();
    const startMs = range.start.getTime();
    const endMs = range.end.getTime();
    const keySet = new Set(truckKeys);
    let unmatched = 0;

    for (const purchase of purchases) {
        const at = purchase.purchasedAt.getTime();
        if (at < startMs || at > endMs) {
            continue;
        }
        const cents = Math.max(0, Math.round(purchase.totalCents));
        if (cents <= 0) {
            continue;
        }
        const key = fuelKey(purchase.vehicleExternalId);
        if (key && keySet.has(key)) {
            assigned.set(key, (assigned.get(key) ?? 0) + cents);
        } else {
            unmatched += cents;
        }
    }

    if (unmatched <= 0) {
        return assigned;
    }

    const totalMiles = truckKeys.reduce((sum, key) => sum + (milesByKey.get(key) ?? 0), 0);
    if (totalMiles <= 0 || truckKeys.length === 0) {
        const fallback = truckKeys[0];
        if (fallback) {
            assigned.set(fallback, (assigned.get(fallback) ?? 0) + unmatched);
        }
        return assigned;
    }

    let remaining = unmatched;
    truckKeys.forEach((key, index) => {
        const miles = milesByKey.get(key) ?? 0;
        const share = index === truckKeys.length - 1 ? remaining : Math.round(unmatched * (miles / totalMiles));
        remaining -= share;
        if (share > 0) {
            assigned.set(key, (assigned.get(key) ?? 0) + share);
        }
    });
    return assigned;
}

export function buildReportsSnapshot(input: {
    loads: readonly DispatchLoad[];
    purchases?: readonly FuelPurchaseRecord[];
    costProfile?: CostProfileRecord | null;
    fallbackTruckUnit?: string | null;
    range: ReportsDateRange;
    rangeLabel: string;
}): ReportsSnapshot {
    const profile = input.costProfile ?? COST_PROFILE_DEFAULTS;
    const reportable = input.loads.filter(isReportableLoad);
    const inRange = filterLoadsInInstantRange(reportable, input.range);
    const driverRate = profile.driverPayPerMile;
    const fuelRate = calculateCostProfileMetrics(profile).fuelPerMile;
    const truckRate = truckOperatingCostPerMile(profile);

    type Acc = {
        label: string;
        loadCount: number;
        loadedMiles: number;
        deadheadMiles: number;
        revenueCents: number;
    };
    const byTruck = new Map<string, Acc>();
    for (const load of inRange) {
        const identity = truckIdentity(load, input.fallbackTruckUnit ?? null);
        const current = byTruck.get(identity.key) ?? {
            label: identity.label,
            loadCount: 0,
            loadedMiles: 0,
            deadheadMiles: 0,
            revenueCents: 0,
        };
        current.loadCount += 1;
        current.loadedMiles += loadLoadedMiles(load);
        current.deadheadMiles += loadDeadheadMiles(load);
        current.revenueCents += loadRevenueCents(load);
        if (current.label === UNASSIGNED_TRUCK_LABEL && identity.label !== UNASSIGNED_TRUCK_LABEL) {
            current.label = identity.label;
        }
        byTruck.set(identity.key, current);
    }

    const milesByKey = new Map<string, number>();
    const truckEntries = Array.from(byTruck.entries());
    for (const [key, acc] of truckEntries) {
        milesByKey.set(key, acc.loadedMiles + acc.deadheadMiles);
    }

    const purchaseFuel = allocateFuelCents(input.purchases ?? [], input.range, truckEntries.map(([key]) => key), milesByKey);
    const usedActualFuel = (input.purchases ?? []).some((row) => {
        const at = row.purchasedAt.getTime();
        return at >= input.range.start.getTime() && at <= input.range.end.getTime() && row.totalCents > 0;
    });

    const rows = truckEntries
        .map(([key, acc]) => {
            const miles = acc.loadedMiles + acc.deadheadMiles;
            const driverCents = dollarsPerMileToCents(driverRate, miles);
            const truckCostCents = dollarsPerMileToCents(truckRate, miles);
            const fuelCents = usedActualFuel ? (purchaseFuel.get(key) ?? 0) : dollarsPerMileToCents(fuelRate, miles);
            return finishRow({
                id: key,
                truckKey: key,
                truckLabel: acc.label,
                loadCount: acc.loadCount,
                loadedMiles: acc.loadedMiles,
                deadheadMiles: acc.deadheadMiles,
                miles,
                revenueCents: acc.revenueCents,
                driverCents,
                fuelCents,
                truckCostCents,
            });
        })
        .sort((left, right) => left.truckLabel.localeCompare(right.truckLabel, 'en', { numeric: true }));

    const totals = rows.reduce<ReportsTotals>((sum, row) => {
        sum.truckCount += 1;
        sum.loadCount += row.loadCount;
        sum.loadedMiles += row.loadedMiles;
        sum.deadheadMiles += row.deadheadMiles;
        sum.miles += row.miles;
        sum.revenueCents += row.revenueCents;
        sum.driverCents += row.driverCents;
        sum.fuelCents += row.fuelCents;
        sum.truckCostCents += row.truckCostCents;
        sum.netEarningsCents += row.netEarningsCents;
        return sum;
    }, emptyTotals());
    totals.netPerMile = netPerMile(totals.netEarningsCents, totals.miles);

    const loadedMiles = totals.loadedMiles;
    const deadheadMiles = totals.deadheadMiles;
    const totalMiles = totals.miles;
    const ratePerMile = loadedMiles > 0 ? Math.round((totals.revenueCents / 100 / loadedMiles) * 100) / 100 : null;

    return {
        kpis: {
            grossCents: totals.revenueCents,
            loadCount: totals.loadCount,
            loadedMiles,
            deadheadMiles,
            totalMiles,
            loadedPercent: percentOf(loadedMiles, totalMiles),
            deadheadPercent: percentOf(deadheadMiles, totalMiles),
            ratePerMile,
            rangeLabel: input.rangeLabel,
        },
        rows,
        totals,
    };
}

export function formatReportDollars(cents: number): string {
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 0,
    }).format(cents / 100);
}

export function formatReportMiles(miles: number, suffix = false): string {
    const body = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(miles));
    return suffix ? `${body} mi` : body;
}

export function formatReportRate(rate: number | null): string {
    if (rate == null || !Number.isFinite(rate)) {
        return '—';
    }
    return `$${rate.toFixed(2)} / mi`;
}

export function formatReportNetPerMile(rate: number | null): string {
    if (rate == null || !Number.isFinite(rate)) {
        return '—';
    }
    return `$${rate.toFixed(2)}/mi`;
}

export function reportsCsv(rows: readonly ReportsTruckRow[], totals: ReportsTotals, columns: readonly ReportsColumnId[]): string {
    const ids = columns.length > 0 ? columns : REPORTS_COLUMNS;
    const header = ids.map((id) => REPORTS_COLUMN_LABELS[id]).join(',');
    const cell = (row: Pick<ReportsTruckRow, 'truckLabel' | 'loadCount' | 'miles' | 'revenueCents' | 'driverCents' | 'fuelCents' | 'truckCostCents' | 'netEarningsCents' | 'netPerMile'>, id: ReportsColumnId): string => {
        switch (id) {
            case 'truck':
                return csvEscape(row.truckLabel);
            case 'loads':
                return String(row.loadCount);
            case 'miles':
                return String(Math.round(row.miles));
            case 'revenue':
                return (row.revenueCents / 100).toFixed(2);
            case 'driver':
                return (row.driverCents / 100).toFixed(2);
            case 'fuel':
                return (row.fuelCents / 100).toFixed(2);
            case 'truckCost':
                return (row.truckCostCents / 100).toFixed(2);
            case 'netEarnings':
                return (row.netEarningsCents / 100).toFixed(2);
            case 'netPerMile':
                return row.netPerMile == null ? '' : row.netPerMile.toFixed(2);
            default: {
                const exhaustive: never = id;
                return exhaustive;
            }
        }
    };
    const body = rows.map((row) => ids.map((id) => cell(row, id)).join(','));
    const totalRow: Pick<ReportsTruckRow, 'truckLabel' | 'loadCount' | 'miles' | 'revenueCents' | 'driverCents' | 'fuelCents' | 'truckCostCents' | 'netEarningsCents' | 'netPerMile'> = {
        truckLabel: `Total · ${totals.truckCount} truck${totals.truckCount === 1 ? '' : 's'}`,
        loadCount: totals.loadCount,
        miles: totals.miles,
        revenueCents: totals.revenueCents,
        driverCents: totals.driverCents,
        fuelCents: totals.fuelCents,
        truckCostCents: totals.truckCostCents,
        netEarningsCents: totals.netEarningsCents,
        netPerMile: totals.netPerMile,
    };
    return [header, ...body, ids.map((id) => cell(totalRow, id)).join(',')].join('\n');
}

function csvEscape(value: string): string {
    if (/[",\n]/.test(value)) {
        return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
}

export function reportsCsvFilename(range: ReportsDateRange): string {
    return `load-reports-${range.startIso}-to-${range.endIso}.csv`;
}
