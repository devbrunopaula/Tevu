import { stateCodeFromLabel } from '@/lib/fleet-overview/metrics';
import { US_STATE_DISPLAY_NAMES } from '@/lib/maps/us-state-labels';
import { collectAgents, matchesAgent, resolveAgentIdentity } from '@/lib/profit-map/agents';
import { cityStateLabel } from '@/lib/profit-map/format';
import { marketStatusLabel, toneForRpm } from '@/lib/profit-map/tiers';
import {
    PROFIT_MAP_RANGE_LABELS,
    type ProfitMapAgentLoadRow,
    type ProfitMapAgentRank,
    type ProfitMapContact,
    type ProfitMapInspector,
    type ProfitMapKpis,
    type ProfitMapLaneRow,
    type ProfitMapLoad,
    type ProfitMapMetric,
    type ProfitMapMode,
    type ProfitMapQuery,
    type ProfitMapRange,
    type ProfitMapSnapshot,
    type ProfitMapStateRow,
    type ProfitMapTiers,
    type ProfitMapTrendPoint,
} from '@/lib/profit-map/types';

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export type DateWindow = {
    from: Date | null;
    to: Date;
};

function startOfDay(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addMonths(date: Date, months: number): Date {
    return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

function parseDay(value: string | null | undefined): Date | null {
    if (!value) return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (!match) return null;
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return Number.isNaN(date.getTime()) ? null : date;
}

export function loadAnchorDate(load: ProfitMapLoad, mode: ProfitMapMode): Date | null {
    const primary = mode === 'delivery' ? load.deliveryDate : load.pickupDate;
    const fallback = mode === 'delivery' ? load.pickupDate : load.deliveryDate;
    return parseDay(primary) ?? parseDay(fallback) ?? parseDay(load.createdAt);
}

export function rangeWindow(range: ProfitMapRange, now: Date): DateWindow {
    const to = startOfDay(now);
    if (range === 'all') {
        return { from: null, to };
    }
    if (range === 'ytd') {
        return { from: new Date(now.getFullYear(), 0, 1), to };
    }
    const months = range === '3m' ? 3 : range === '12m' ? 12 : 6;
    return { from: addMonths(new Date(now.getFullYear(), now.getMonth(), 1), -(months - 1)), to };
}

export function priorRangeWindow(range: ProfitMapRange, now: Date): DateWindow | null {
    const current = rangeWindow(range, now);
    if (!current.from) {
        return null;
    }
    const durationMs = current.to.getTime() - current.from.getTime();
    const priorTo = new Date(current.from.getTime() - 24 * 60 * 60 * 1000);
    const priorFrom = new Date(priorTo.getTime() - durationMs);
    return { from: startOfDay(priorFrom), to: startOfDay(priorTo) };
}

export function rangeCaption(range: ProfitMapRange, now: Date): string {
    const window = rangeWindow(range, now);
    if (!window.from) {
        return PROFIT_MAP_RANGE_LABELS[range];
    }
    const start = `${MONTH_SHORT[window.from.getMonth()]}`;
    const end = `${MONTH_SHORT[window.to.getMonth()]} ${window.to.getFullYear()}`;
    if (range === 'ytd') {
        return `${PROFIT_MAP_RANGE_LABELS[range]} (${start}–${end})`;
    }
    return `${PROFIT_MAP_RANGE_LABELS[range]} (${start}–${end})`;
}

function inWindow(date: Date | null, window: DateWindow): boolean {
    if (!date) return window.from == null;
    if (date.getTime() > window.to.getTime() + 24 * 60 * 60 * 1000 - 1) return false;
    if (window.from && date.getTime() < window.from.getTime()) return false;
    return true;
}

export function loadRevenueCents(load: ProfitMapLoad): number | null {
    if (load.bcoGrossCents != null && Number.isFinite(load.bcoGrossCents)) {
        return load.bcoGrossCents;
    }
    const parts = [load.linehaulCents, load.fscCents, load.accessorialsCents];
    if (parts.every((value) => value == null)) {
        return null;
    }
    return parts.reduce<number>((sum, value) => sum + (value ?? 0), 0);
}

export function loadRpm(load: ProfitMapLoad): number | null {
    if (load.rpm != null && Number.isFinite(load.rpm) && load.rpm > 0) {
        return load.rpm;
    }
    const revenue = loadRevenueCents(load);
    if (revenue == null || load.loadedMiles == null || load.loadedMiles <= 0) {
        return null;
    }
    return Math.round((revenue / 100 / load.loadedMiles) * 100) / 100;
}

export function loadNetProfitCents(load: ProfitMapLoad, breakEvenPerMile: number): number | null {
    const revenue = loadRevenueCents(load);
    if (revenue == null) {
        return null;
    }
    const miles = load.loadedMiles != null && load.loadedMiles > 0 ? load.loadedMiles : 0;
    const cost = Math.round(miles * breakEvenPerMile * 100);
    return revenue - cost;
}

export function loadMarginPercent(load: ProfitMapLoad, breakEvenPerMile: number): number | null {
    const revenue = loadRevenueCents(load);
    const profit = loadNetProfitCents(load, breakEvenPerMile);
    if (revenue == null || revenue === 0 || profit == null) {
        return null;
    }
    return Math.round((profit / revenue) * 1000) / 10;
}

function stateForMode(load: ProfitMapLoad, mode: ProfitMapMode): string | null {
    return stateCodeFromLabel(mode === 'delivery' ? load.destinationState : load.originState);
}

function matchesEquipment(load: ProfitMapLoad, equipment: string | null): boolean {
    if (!equipment) return true;
    return (load.equipmentType ?? '').trim().toLowerCase() === equipment.trim().toLowerCase();
}

export function filterProfitMapLoads(
    loads: readonly ProfitMapLoad[],
    query: Pick<ProfitMapQuery, 'mode' | 'equipment' | 'range'> & Partial<Pick<ProfitMapQuery, 'agent'>>,
    now: Date,
    window = rangeWindow(query.range, now),
    contacts: readonly ProfitMapContact[] = [],
): ProfitMapLoad[] {
    return loads.filter((load) => {
        if (load.status === 'draft') return false;
        if (!matchesEquipment(load, query.equipment)) return false;
        if (!matchesAgent(load, query.agent ?? null, contacts)) return false;
        if (!stateForMode(load, query.mode)) return false;
        return inWindow(loadAnchorDate(load, query.mode), window);
    });
}

function average(values: number[]): number | null {
    if (values.length === 0) return null;
    return Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 100) / 100;
}

function metricValue(row: { avgRpm: number | null; netProfitCents: number; loadCount: number }, metric: ProfitMapMetric): number | null {
    if (metric === 'load_count') return row.loadCount;
    if (metric === 'net_profit') return row.netProfitCents;
    return row.avgRpm;
}

function percentChange(current: number | null, prior: number | null): number | null {
    if (current == null || prior == null || prior === 0) return null;
    return Math.round(((current - prior) / Math.abs(prior)) * 1000) / 10;
}

function fleetAvgRpm(loads: readonly ProfitMapLoad[]): number | null {
    let revenue = 0;
    let miles = 0;
    for (const load of loads) {
        const rpm = loadRpm(load);
        if (rpm == null || load.loadedMiles == null || load.loadedMiles <= 0) continue;
        const loadRevenue = loadRevenueCents(load);
        if (loadRevenue == null) continue;
        revenue += loadRevenue;
        miles += load.loadedMiles;
    }
    if (miles <= 0) return average(loads.map(loadRpm).filter((value): value is number => value != null));
    return Math.round((revenue / 100 / miles) * 100) / 100;
}

export function buildStateRows(
    loads: readonly ProfitMapLoad[],
    query: Pick<ProfitMapQuery, 'mode' | 'metric'>,
    tiers: ProfitMapTiers,
): ProfitMapStateRow[] {
    const buckets = new Map<string, ProfitMapLoad[]>();
    for (const load of loads) {
        const code = stateForMode(load, query.mode);
        if (!code) continue;
        const list = buckets.get(code) ?? [];
        list.push(load);
        buckets.set(code, list);
    }
    return Array.from(buckets.entries())
        .map(([code, stateLoads]) => {
            const rpms = stateLoads.map(loadRpm).filter((value): value is number => value != null);
            const profits = stateLoads.map((load) => loadNetProfitCents(load, tiers.breakEvenPerMile)).filter((value): value is number => value != null);
            const revenues = stateLoads.map(loadRevenueCents).filter((value): value is number => value != null);
            const netProfitCents = profits.reduce((sum, value) => sum + value, 0);
            const revenueCents = revenues.reduce((sum, value) => sum + value, 0);
            const avgRpm = fleetAvgRpm(stateLoads) ?? average(rpms);
            const avgMarginPercent = revenueCents === 0 ? null : Math.round((netProfitCents / revenueCents) * 1000) / 10;
            const row = {
                code,
                name: US_STATE_DISPLAY_NAMES[code] ?? code,
                loadCount: stateLoads.length,
                avgRpm,
                netProfitCents,
                revenueCents,
                avgMarginPercent,
                tone: toneForRpm(avgRpm, stateLoads.length, tiers),
                metricValue: 0,
            };
            return { ...row, metricValue: metricValue(row, query.metric) };
        })
        .sort((left, right) => left.code.localeCompare(right.code));
}

export function buildKpis(states: readonly ProfitMapStateRow[], loads: readonly ProfitMapLoad[], priorLoads: readonly ProfitMapLoad[]): ProfitMapKpis {
    const ranked = [...states].filter((state) => state.loadCount > 0 && state.avgRpm != null);
    ranked.sort((left, right) => (right.avgRpm ?? 0) - (left.avgRpm ?? 0) || left.code.localeCompare(right.code));
    const top = ranked[0] ?? null;
    const lowest = ranked.length > 0 ? ranked[ranked.length - 1] : null;
    const currentRpm = fleetAvgRpm(loads);
    const priorRpm = fleetAvgRpm(priorLoads);
    return {
        topEarningState: top ? { code: top.code, name: top.name, avgRpm: top.avgRpm } : null,
        statesRun: states.filter((state) => state.loadCount > 0).length,
        loadsTotal: loads.length,
        fleetAvgRpm: currentRpm,
        fleetAvgRpmChangePercent: percentChange(currentRpm, priorRpm),
        lowestMarginState: lowest ? { code: lowest.code, name: lowest.name, avgRpm: lowest.avgRpm } : null,
    };
}

function monthKey(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function sixMonthTrend(loads: readonly ProfitMapLoad[], mode: ProfitMapMode, breakEvenPerMile: number, now: Date): ProfitMapTrendPoint[] {
    const points: ProfitMapTrendPoint[] = [];
    for (let offset = 5; offset >= 0; offset -= 1) {
        const month = new Date(now.getFullYear(), now.getMonth() - offset, 1);
        const key = monthKey(month);
        const netProfitCents = loads
            .filter((load) => {
                const date = loadAnchorDate(load, mode);
                return date != null && monthKey(date) === key;
            })
            .reduce((sum, load) => sum + (loadNetProfitCents(load, breakEvenPerMile) ?? 0), 0);
        points.push({ key, label: MONTH_SHORT[month.getMonth()], netProfitCents });
    }
    return points;
}

export function trendSummary(points: readonly ProfitMapTrendPoint[]): { changePercent: number | null; label: string } {
    if (points.length < 2) {
        return { changePercent: null, label: 'Steady' };
    }
    const first = points[0]?.netProfitCents ?? 0;
    const last = points[points.length - 1]?.netProfitCents ?? 0;
    const changePercent = first === 0 ? (last === 0 ? 0 : 100) : Math.round(((last - first) / Math.abs(first)) * 1000) / 10;
    if (changePercent > 1) return { changePercent, label: 'Heating Up' };
    if (changePercent < -1) return { changePercent, label: 'Cooling Off' };
    return { changePercent, label: 'Steady' };
}

function formatLoadDay(value: string | null | undefined): string {
    if (!value) return '—';
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (!match) return value;
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
}

export function rankAgents(
    loads: readonly ProfitMapLoad[],
    breakEvenPerMile: number,
    contacts: readonly ProfitMapContact[] = [],
    limit?: number,
): ProfitMapAgentRank[] {
    const buckets = new Map<string, { identity: ReturnType<typeof resolveAgentIdentity>; loads: ProfitMapLoad[] }>();
    for (const load of loads) {
        const identity = resolveAgentIdentity(load, contacts);
        const current = buckets.get(identity.key) ?? { identity, loads: [] };
        current.loads.push(load);
        buckets.set(identity.key, current);
    }
    const ranked = Array.from(buckets.values())
        .map(({ identity, loads: agentLoads }) => {
            const profits = agentLoads.map((load) => loadNetProfitCents(load, breakEvenPerMile) ?? 0);
            const revenues = agentLoads.map((load) => loadRevenueCents(load) ?? 0);
            const netProfitCents = profits.reduce((sum, value) => sum + value, 0);
            const revenueCents = revenues.reduce((sum, value) => sum + value, 0);
            return {
                rank: 0,
                key: identity.key,
                label: identity.label,
                shortLabel: identity.shortLabel,
                loadCount: agentLoads.length,
                avgRpm: fleetAvgRpm(agentLoads),
                netProfitCents,
                revenueCents,
                avgMarginPercent: revenueCents === 0 ? null : Math.round((netProfitCents / revenueCents) * 1000) / 10,
            };
        })
        .sort((left, right) => right.netProfitCents - left.netProfitCents || (right.avgRpm ?? 0) - (left.avgRpm ?? 0) || left.label.localeCompare(right.label));
    const sliced = typeof limit === 'number' ? ranked.slice(0, limit) : ranked;
    return sliced.map((row, index) => ({ ...row, rank: index + 1 }));
}

export function agentLoadRows(loads: readonly ProfitMapLoad[], mode: ProfitMapMode, breakEvenPerMile: number): ProfitMapAgentLoadRow[] {
    return [...loads]
        .map((load) => {
            const originCity = load.originCity?.trim() || 'Unknown';
            const originState = stateCodeFromLabel(load.originState) ?? (load.originState?.trim().toUpperCase() || '');
            const destinationCity = load.destinationCity?.trim() || 'Unknown';
            const destinationState = stateCodeFromLabel(load.destinationState) ?? (load.destinationState?.trim().toUpperCase() || '');
            const date = mode === 'delivery' ? load.deliveryDate : load.pickupDate;
            return {
                id: load.id,
                loadNumber: load.loadNumber?.trim() || load.id.slice(0, 8),
                label: `${cityStateLabel(originCity, originState)} → ${cityStateLabel(destinationCity, destinationState)}`,
                dateLabel: formatLoadDay(date ?? load.createdAt),
                miles: load.loadedMiles,
                avgRpm: loadRpm(load),
                netProfitCents: loadNetProfitCents(load, breakEvenPerMile) ?? 0,
            };
        })
        .sort((left, right) => (right.avgRpm ?? 0) - (left.avgRpm ?? 0) || right.netProfitCents - left.netProfitCents);
}

export function topLanes(loads: readonly ProfitMapLoad[], breakEvenPerMile: number, limit = 4): ProfitMapLaneRow[] {
    const buckets = new Map<string, ProfitMapLoad[]>();
    for (const load of loads) {
        const originCity = load.originCity?.trim() || 'Unknown';
        const originState = stateCodeFromLabel(load.originState) ?? (load.originState?.trim().toUpperCase() || '');
        const destinationCity = load.destinationCity?.trim() || 'Unknown';
        const destinationState = stateCodeFromLabel(load.destinationState) ?? (load.destinationState?.trim().toUpperCase() || '');
        const key = `${originCity}|${originState}|${destinationCity}|${destinationState}`;
        const list = buckets.get(key) ?? [];
        list.push(load);
        buckets.set(key, list);
    }
    return Array.from(buckets.values())
        .map((laneLoads) => {
            const first = laneLoads[0]!;
            const originCity = first.originCity?.trim() || 'Unknown';
            const originState = stateCodeFromLabel(first.originState) ?? (first.originState?.trim().toUpperCase() || '');
            const destinationCity = first.destinationCity?.trim() || 'Unknown';
            const destinationState = stateCodeFromLabel(first.destinationState) ?? (first.destinationState?.trim().toUpperCase() || '');
            const miles = laneLoads.map((load) => load.loadedMiles).filter((value): value is number => value != null && value > 0);
            return {
                rank: 0,
                originCity,
                originState,
                destinationCity,
                destinationState,
                label: `${cityStateLabel(originCity, originState)} → ${cityStateLabel(destinationCity, destinationState)}`,
                loadCount: laneLoads.length,
                avgMiles: miles.length ? Math.round(miles.reduce((sum, value) => sum + value, 0) / miles.length) : null,
                avgRpm: fleetAvgRpm(laneLoads),
                netProfitCents: laneLoads.reduce((sum, load) => sum + (loadNetProfitCents(load, breakEvenPerMile) ?? 0), 0),
            };
        })
        .sort((left, right) => (right.avgRpm ?? 0) - (left.avgRpm ?? 0) || right.netProfitCents - left.netProfitCents)
        .slice(0, limit)
        .map((row, index) => ({ ...row, rank: index + 1 }));
}

export function buildInspector(
    code: string,
    loads: readonly ProfitMapLoad[],
    allLoadsForTrend: readonly ProfitMapLoad[],
    query: Pick<ProfitMapQuery, 'mode' | 'equipment'> & Partial<Pick<ProfitMapQuery, 'agent'>>,
    tiers: ProfitMapTiers,
    now: Date,
    contacts: readonly ProfitMapContact[] = [],
): ProfitMapInspector {
    const stateLoads = loads.filter((load) => stateForMode(load, query.mode) === code);
    const trendLoads = allLoadsForTrend.filter((load) => {
        if (load.status === 'draft') return false;
        if (!matchesEquipment(load, query.equipment)) return false;
        if (!matchesAgent(load, query.agent ?? null, contacts)) return false;
        return stateForMode(load, query.mode) === code;
    });
    const profits = stateLoads.map((load) => loadNetProfitCents(load, tiers.breakEvenPerMile) ?? 0);
    const revenues = stateLoads.map((load) => loadRevenueCents(load) ?? 0);
    const totalProfitCents = profits.reduce((sum, value) => sum + value, 0);
    const revenueCents = revenues.reduce((sum, value) => sum + value, 0);
    const avgRpm = fleetAvgRpm(stateLoads);
    const tone = toneForRpm(avgRpm, stateLoads.length, tiers);
    const trend = sixMonthTrend(trendLoads, query.mode, tiers.breakEvenPerMile, now);
    const trendInfo = trendSummary(trend);
    return {
        code,
        name: US_STATE_DISPLAY_NAMES[code] ?? code,
        tone,
        statusLabel: marketStatusLabel(tone),
        loadCount: stateLoads.length,
        avgMarginPercent: revenueCents === 0 ? null : Math.round((totalProfitCents / revenueCents) * 1000) / 10,
        totalProfitCents,
        avgRpm,
        trend,
        trendChangePercent: trendInfo.changePercent,
        trendLabel: trendInfo.label,
        lanes: topLanes(stateLoads, tiers.breakEvenPerMile),
        agents: rankAgents(stateLoads, tiers.breakEvenPerMile, contacts),
        agentLoads: agentLoadRows(stateLoads, query.mode, tiers.breakEvenPerMile),
    };
}

export function collectEquipmentTypes(loads: readonly ProfitMapLoad[], extra: readonly (string | null | undefined)[] = []): string[] {
    const set = new Set<string>();
    for (const load of loads) {
        const value = load.equipmentType?.trim();
        if (value) set.add(value);
    }
    for (const value of extra) {
        const trimmed = value?.trim();
        if (trimmed) set.add(trimmed);
    }
    return Array.from(set).sort((left, right) => left.localeCompare(right));
}

export function buildProfitMapSnapshot(input: {
    companyName: string;
    loads: readonly ProfitMapLoad[];
    query: ProfitMapQuery;
    tiers: ProfitMapTiers;
    equipmentTypes: string[];
    contacts?: readonly ProfitMapContact[];
    now?: Date;
}): ProfitMapSnapshot {
    const now = input.now ?? new Date();
    const contacts = input.contacts ?? [];
    const query: ProfitMapQuery = {
        ...input.query,
        agent: input.query.agent ?? null,
        view: input.query.view ?? 'loads',
    };
    const unscoped = filterProfitMapLoads(input.loads, { ...query, agent: null }, now, rangeWindow(query.range, now), contacts);
    const agents = collectAgents(unscoped, contacts);
    const selectedAgent = query.agent ? agents.find((agent) => agent.key === query.agent) ?? null : null;
    const current = filterProfitMapLoads(input.loads, query, now, rangeWindow(query.range, now), contacts);
    const priorWindow = priorRangeWindow(query.range, now);
    const prior = priorWindow ? filterProfitMapLoads(input.loads, query, now, priorWindow, contacts) : [];
    const states = buildStateRows(current, query, input.tiers);
    const kpis = buildKpis(states, current, prior);
    const selectedState = query.state ?? kpis.topEarningState?.code ?? states[0]?.code ?? null;
    const inspector = selectedState ? buildInspector(selectedState, current, input.loads, query, input.tiers, now, contacts) : null;
    return {
        companyName: input.companyName,
        query: { ...query, state: selectedState },
        rangeLabel: PROFIT_MAP_RANGE_LABELS[query.range],
        rangeCaption: rangeCaption(query.range, now),
        equipmentTypes: input.equipmentTypes,
        tiers: input.tiers,
        kpis,
        states,
        inspector,
        selectedState,
        agents,
        selectedAgent,
    };
}

export function loadsForStateHref(code: string, mode: ProfitMapMode): string {
    const params = new URLSearchParams();
    params.set('state', code);
    params.set('mode', mode);
    return `/loads?${params.toString()}`;
}
