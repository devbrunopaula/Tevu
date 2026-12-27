import { exitBaseline } from '@/lib/freight-intel/baselines';
import { roundRpm } from '@/lib/freight-intel/format';
import type { FreightIntelLoad, InOutSnapshot, InOutStateRow } from '@/lib/freight-intel/types';
import { US_STATE_DISPLAY_NAMES } from '@/lib/maps/us-state-labels';

const BAIL_OUT_DEADHEAD = 75;

function revenueCents(load: FreightIntelLoad): number | null {
    if (load.bcoGrossCents != null && Number.isFinite(load.bcoGrossCents)) return load.bcoGrossCents;
    const parts = [load.linehaulCents, load.fscCents, load.accessorialsCents];
    if (parts.every((value) => value == null)) return null;
    return parts.reduce<number>((sum, value) => sum + (value ?? 0), 0);
}

function rpmOf(load: FreightIntelLoad): number | null {
    if (load.rpm != null && load.rpm > 0) return load.rpm;
    const revenue = revenueCents(load);
    if (revenue == null || load.loadedMiles == null || load.loadedMiles <= 0) return null;
    return roundRpm(revenue / 100 / load.loadedMiles);
}

function stateCode(value: string | null | undefined): string | null {
    const code = value?.trim().toUpperCase();
    return code && /^[A-Z]{2}$/.test(code) ? code : null;
}

function sortKey(load: FreightIntelLoad): string {
    return `${load.driverName ?? ''}::${load.deliveryDate ?? load.pickupDate ?? load.createdAt ?? ''}::${load.id}`;
}

export type ExitAttribution = {
    dropState: string;
    pickupState: string;
    deadheadMiles: number;
    bailOut: boolean;
    loadId: string;
    nextLoadId: string;
};

/**
 * Attribute empty miles after a drop to the drop state, even when the next
 * pickup is in a neighboring state. Florida stays charged for a deadhead into Georgia.
 */
export function attributeExitDeadhead(loads: FreightIntelLoad[]): ExitAttribution[] {
    const grouped = new Map<string, FreightIntelLoad[]>();
    for (const load of loads) {
        const key = load.driverName?.trim() || '_fleet';
        const list = grouped.get(key) ?? [];
        list.push(load);
        grouped.set(key, list);
    }

    const rows: ExitAttribution[] = [];
    for (const list of Array.from(grouped.values())) {
        const ordered = [...list].sort((left, right) => sortKey(left).localeCompare(sortKey(right)));
        for (let index = 0; index < ordered.length - 1; index += 1) {
            const current = ordered[index]!;
            const next = ordered[index + 1]!;
            const dropState = stateCode(current.destinationState);
            const pickupState = stateCode(next.originState);
            if (!dropState || !pickupState) continue;
            const deadheadMiles = Math.max(0, next.deadheadMiles ?? 0);
            const crossState = dropState !== pickupState;
            const bailOut = crossState || deadheadMiles >= BAIL_OUT_DEADHEAD;
            if (deadheadMiles <= 0 && !crossState) continue;
            rows.push({
                dropState,
                pickupState,
                deadheadMiles,
                bailOut,
                loadId: current.id,
                nextLoadId: next.id,
            });
        }
    }
    return rows;
}

function toneFor(row: Pick<InOutStateRow, 'bailOutRate' | 'trueInboundRpm' | 'dropCount'>): InOutStateRow['tone'] {
    if (row.dropCount <= 0 && row.trueInboundRpm == null) return 'empty';
    if (row.bailOutRate >= 55 || (row.trueInboundRpm != null && row.trueInboundRpm < 2.2)) return 'avoid';
    if (row.bailOutRate >= 30 || (row.trueInboundRpm != null && row.trueInboundRpm < 2.6)) return 'trap';
    return 'worth';
}

function trapLabel(tone: InOutStateRow['tone']): string {
    if (tone === 'avoid') return 'Avoid / Dead Zone';
    if (tone === 'trap') return 'Trap Risk · High Bail-Out';
    if (tone === 'worth') return 'Worth Entering';
    return 'No Data';
}

export function buildInOutSnapshot(input: {
    companyName: string;
    loads: FreightIntelLoad[];
    selectedState?: string | null;
    cpm?: number;
    targetRpm?: number;
}): InOutSnapshot {
    const loads = input.loads.filter((load) => load.tenantId);
    const attributions = attributeExitDeadhead(loads);
    const byState = new Map<string, InOutStateRow>();

    const ensure = (code: string): InOutStateRow => {
        const existing = byState.get(code);
        if (existing) return existing;
        const created: InOutStateRow = {
            code,
            name: US_STATE_DISPLAY_NAMES[code] ?? code,
            inboundRpm: null,
            outboundRpm: null,
            paperInboundRpm: null,
            trueInboundRpm: null,
            exitDeadheadMiles: 0,
            avgExitDeadhead: 0,
            bailOutRate: 0,
            inboundLoads: 0,
            outboundLoads: 0,
            dropCount: 0,
            tone: 'empty',
            trapLabel: 'No Data',
        };
        byState.set(code, created);
        return created;
    };

    const inboundAcc = new Map<string, { revenue: number; miles: number; count: number }>();
    const outboundAcc = new Map<string, { revenue: number; miles: number; count: number }>();

    for (const load of loads) {
        const origin = stateCode(load.originState);
        const dest = stateCode(load.destinationState);
        const revenue = revenueCents(load);
        const miles = load.loadedMiles ?? 0;
        if (dest) {
            const row = ensure(dest);
            row.dropCount += 1;
            row.inboundLoads += 1;
            if (revenue != null && miles > 0) {
                const acc = inboundAcc.get(dest) ?? { revenue: 0, miles: 0, count: 0 };
                acc.revenue += revenue;
                acc.miles += miles;
                acc.count += 1;
                inboundAcc.set(dest, acc);
            }
        }
        if (origin) {
            const row = ensure(origin);
            row.outboundLoads += 1;
            if (revenue != null && miles > 0) {
                const acc = outboundAcc.get(origin) ?? { revenue: 0, miles: 0, count: 0 };
                acc.revenue += revenue;
                acc.miles += miles;
                acc.count += 1;
                outboundAcc.set(origin, acc);
            }
        }
    }

    const exitByState = new Map<string, { miles: number; events: number; bailOuts: number }>();
    for (const row of attributions) {
        const acc = exitByState.get(row.dropState) ?? { miles: 0, events: 0, bailOuts: 0 };
        acc.miles += row.deadheadMiles;
        acc.events += 1;
        if (row.bailOut) acc.bailOuts += 1;
        exitByState.set(row.dropState, acc);
        ensure(row.dropState);
    }

    const states: InOutStateRow[] = [];
    for (const row of Array.from(byState.values())) {
        const inbound = inboundAcc.get(row.code);
        const outbound = outboundAcc.get(row.code);
        const exit = exitByState.get(row.code);
        row.paperInboundRpm = inbound && inbound.miles > 0 ? roundRpm(inbound.revenue / 100 / inbound.miles) : null;
        row.inboundRpm = row.paperInboundRpm;
        row.outboundRpm = outbound && outbound.miles > 0 ? roundRpm(outbound.revenue / 100 / outbound.miles) : null;
        row.exitDeadheadMiles = exit?.miles ?? 0;
        row.avgExitDeadhead = exit && exit.events > 0 ? Math.round(exit.miles / exit.events) : 0;
        row.bailOutRate = exit && exit.events > 0 ? Math.round((exit.bailOuts / exit.events) * 100) : row.dropCount > 0 ? exitBaseline(row.code).bailOut : 0;
        if (row.paperInboundRpm != null && inbound && inbound.miles > 0) {
            const extra = row.exitDeadheadMiles;
            row.trueInboundRpm = roundRpm(inbound.revenue / 100 / (inbound.miles + extra));
        } else {
            row.trueInboundRpm = row.paperInboundRpm;
        }
        row.tone = toneFor(row);
        row.trapLabel = trapLabel(row.tone);
        states.push(row);
    }

    states.sort((left, right) => left.code.localeCompare(right.code));

    const withInbound = states.filter((row) => row.trueInboundRpm != null);
    const best = [...withInbound].sort((left, right) => (right.trueInboundRpm ?? 0) - (left.trueInboundRpm ?? 0))[0] ?? null;
    const worstExit = [...states].filter((row) => row.dropCount > 0).sort((left, right) => right.bailOutRate - left.bailOutRate)[0] ?? null;
    const exitMiles = states.reduce((sum, row) => sum + row.exitDeadheadMiles, 0);
    const exitEvents = attributions.length;
    const trapStates = states.filter((row) => row.tone === 'avoid' || row.tone === 'trap').map((row) => row.code);
    const selectedCode = input.selectedState?.trim().toUpperCase() ?? worstExit?.code ?? best?.code ?? null;
    if (selectedCode && /^[A-Z]{2}$/.test(selectedCode) && !states.some((row) => row.code === selectedCode)) {
        const baseline = exitBaseline(selectedCode);
        states.push({
            code: selectedCode,
            name: US_STATE_DISPLAY_NAMES[selectedCode] ?? selectedCode,
            inboundRpm: null,
            outboundRpm: baseline.outboundRpm,
            paperInboundRpm: null,
            trueInboundRpm: null,
            exitDeadheadMiles: 0,
            avgExitDeadhead: baseline.exitDh,
            bailOutRate: baseline.bailOut,
            inboundLoads: 0,
            outboundLoads: 0,
            dropCount: 0,
            tone: 'empty',
            trapLabel: 'No Data',
        });
        states.sort((left, right) => left.code.localeCompare(right.code));
    }
    const selected = selectedCode ? states.find((row) => row.code === selectedCode) ?? null : null;
    const target = input.targetRpm ?? 2.4;
    const cpm = input.cpm ?? 1.85;
    const minInboundRateNeeded =
        selected && selected.avgExitDeadhead > 0
            ? roundRpm(Math.max(target, cpm) * (1 + selected.avgExitDeadhead / 285))
            : selected
              ? target
              : null;

    const empty = loads.length < 3;
    return {
        companyName: input.companyName,
        loadCount: loads.length,
        empty,
        emptyMessage: empty
            ? 'Add a few delivered loads with pickup, drop, and deadhead miles. In & Out then scores each state from your own history, including empty miles after a drop.'
            : null,
        kpis: {
            bestInbound: best && best.trueInboundRpm != null ? { code: best.code, name: best.name, rpm: best.trueInboundRpm } : null,
            highestBailOut: worstExit ? { code: worstExit.code, name: worstExit.name, rate: worstExit.bailOutRate, exitDh: worstExit.avgExitDeadhead } : null,
            fleetAvgExitDh: exitEvents > 0 ? Math.round(exitMiles / exitEvents) : 0,
            trapStates,
        },
        states,
        selected,
        minInboundRateNeeded,
    };
}

export function inOutFill(tone: InOutStateRow['tone'], dark: boolean): string {
    if (tone === 'worth') return '#00ab55';
    if (tone === 'trap') return '#e2a03f';
    if (tone === 'avoid') return '#e7515a';
    return dark ? '#253554' : '#e0e6ed';
}
