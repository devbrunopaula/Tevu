import { EQUIPMENT_RPM_FACTOR, PUBLIC_SPOT_RPM, REGION_BY_STATE } from '@/lib/freight-intel/baselines';
import { roundRpm } from '@/lib/freight-intel/format';
import type { FreightEquipment, FreightIntelLoad, MarketLane, MarketSnapshot, MarketStateRow } from '@/lib/freight-intel/types';
import { FREIGHT_EQUIPMENT } from '@/lib/freight-intel/types';
import { US_STATE_DISPLAY_NAMES } from '@/lib/maps/us-state-labels';

export function normalizeFreightEquipment(value: string | null | undefined): FreightEquipment {
    const raw = (value ?? '').trim().toLowerCase();
    if (raw.includes('reefer') || raw.includes('refriger')) return 'Reefer';
    if (raw.includes('step')) return 'Step Deck';
    if (raw.includes('flat')) return 'Flatbed';
    return 'Dry Van';
}

function heatFor(score: number): MarketStateRow['heat'] {
    if (score >= 4.5) return 'hot';
    if (score >= 3.5) return 'tight';
    if (score >= 2.5) return 'balanced';
    return 'loose';
}

function heatLabel(heat: MarketStateRow['heat'], score: number): string {
    if (heat === 'hot') return `Hot / Shortage · ${score.toFixed(1)}/5`;
    if (heat === 'tight') return `Tight Market · ${score.toFixed(1)}/5`;
    if (heat === 'balanced') return `Balanced · ${score.toFixed(1)}/5`;
    return `Loose / Surplus · ${score.toFixed(1)}/5`;
}

function scoreFromRpm(rpm: number, national: number): number {
    const delta = rpm - national;
    const score = 3 + delta * 2.4;
    return Math.max(1, Math.min(5, Math.round(score * 10) / 10));
}

function tenantRpmByState(loads: FreightIntelLoad[], equipment: FreightEquipment): Map<string, { rpm: number; outbound: number; inbound: number }> {
    const acc = new Map<string, { revenue: number; miles: number; outbound: number; inbound: number }>();
    for (const load of loads) {
        if (normalizeFreightEquipment(load.equipmentType) !== equipment) continue;
        const origin = load.originState?.trim().toUpperCase();
        const dest = load.destinationState?.trim().toUpperCase();
        const miles = load.loadedMiles ?? 0;
        const revenue = load.bcoGrossCents ?? ((load.linehaulCents ?? 0) + (load.fscCents ?? 0) + (load.accessorialsCents ?? 0));
        if (origin && miles > 0 && revenue > 0) {
            const row = acc.get(origin) ?? { revenue: 0, miles: 0, outbound: 0, inbound: 0 };
            row.revenue += revenue;
            row.miles += miles;
            row.outbound += 1;
            acc.set(origin, row);
        }
        if (dest) {
            const row = acc.get(dest) ?? { revenue: 0, miles: 0, outbound: 0, inbound: 0 };
            row.inbound += 1;
            acc.set(dest, row);
        }
    }
    const result = new Map<string, { rpm: number; outbound: number; inbound: number }>();
    for (const [code, row] of Array.from(acc.entries())) {
        result.set(code, {
            rpm: row.miles > 0 ? roundRpm(row.revenue / 100 / row.miles) : 0,
            outbound: row.outbound,
            inbound: row.inbound,
        });
    }
    return result;
}

export function buildMarketSnapshot(input: {
    loads: FreightIntelLoad[];
    equipment?: string | null;
    selectedState?: string | null;
    dieselByState?: Record<string, number>;
    asOf?: Date;
}): MarketSnapshot {
    const equipment = FREIGHT_EQUIPMENT.includes(input.equipment as FreightEquipment)
        ? (input.equipment as FreightEquipment)
        : normalizeFreightEquipment(input.equipment);
    const factor = EQUIPMENT_RPM_FACTOR[equipment] ?? 1;
    const tenant = tenantRpmByState(input.loads, equipment);
    const publicRates = Object.entries(PUBLIC_SPOT_RPM).map(([code, rpm]) => [code, roundRpm(rpm * factor)] as const);
    const national =
        publicRates.reduce((sum, [, rpm]) => sum + rpm, 0) / Math.max(1, publicRates.length);

    const states: MarketStateRow[] = publicRates.map(([code, publicRpm]) => {
        const own = tenant.get(code);
        const tenantRpm = own && own.rpm > 0 ? own.rpm : null;
        const blended = tenantRpm != null ? roundRpm(tenantRpm * 0.55 + publicRpm * 0.45) : publicRpm;
        const score = scoreFromRpm(blended, national);
        const heat = heatFor(score);
        const outbound = own?.outbound ?? 0;
        const inbound = own?.inbound ?? 0;
        const balance = outbound + inbound > 0 ? Math.round(((outbound - inbound) / (outbound + inbound)) * 100) : Math.round((score - 3) * 12);
        return {
            code,
            name: US_STATE_DISPLAY_NAMES[code] ?? code,
            score,
            heat,
            heatLabel: heatLabel(heat, score),
            avgRpm: blended,
            freightBalance: balance,
            avgDiesel: input.dieselByState?.[code] ?? 3.49,
            tenantRpm,
            publicRpm,
            source: tenantRpm != null ? 'blended' : 'public',
        };
    });

    const selectedCode = input.selectedState?.trim().toUpperCase() ?? 'GA';
    const selected = states.find((row) => row.code === selectedCode) ?? states.find((row) => row.code === 'GA') ?? null;
    const hottest = [...states].sort((left, right) => right.score - left.score)[0] ?? null;
    const loosest = [...states].sort((left, right) => left.score - right.score)[0] ?? null;

    const regionScores = new Map<string, number[]>();
    for (const row of states) {
        const region = REGION_BY_STATE[row.code] ?? 'Other';
        const list = regionScores.get(region) ?? [];
        list.push(row.score);
        regionScores.set(region, list);
    }
    let tightestRegion: MarketSnapshot['kpis']['tightestRegion'] = null;
    for (const [name, scores] of Array.from(regionScores.entries())) {
        const avg = scores.reduce((sum: number, value: number) => sum + value, 0) / scores.length;
        const wow = Math.round((avg - 3) * 8 * 10) / 10;
        const current = tightestRegion ? regionScores.get(tightestRegion.name) ?? [] : [];
        const currentAvg = current.length > 0 ? current.reduce((sum: number, value: number) => sum + value, 0) / current.length : -1;
        if (!tightestRegion || avg > currentAvg) {
            tightestRegion = { name, wow };
        }
    }

    const lanes: MarketLane[] = [];
    if (selected) {
        const originLoads = input.loads.filter(
            (load) => load.originState?.toUpperCase() === selected.code && normalizeFreightEquipment(load.equipmentType) === equipment,
        );
        const laneAcc = new Map<string, { revenue: number; miles: number }>();
        for (const load of originLoads) {
            const dest = load.destinationState?.toUpperCase();
            const miles = load.loadedMiles ?? 0;
            const revenue = load.bcoGrossCents ?? 0;
            if (!dest || miles <= 0 || revenue <= 0) continue;
            const row = laneAcc.get(dest) ?? { revenue: 0, miles: 0 };
            row.revenue += revenue;
            row.miles += miles;
            laneAcc.set(dest, row);
        }
        const ranked = Array.from(laneAcc.entries())
            .map(([dest, row]) => ({ dest, rpm: roundRpm(row.revenue / 100 / row.miles) }))
            .sort((left, right) => right.rpm - left.rpm)
            .slice(0, 3);
        if (ranked.length > 0) {
            for (const lane of ranked) {
                const destState = states.find((row) => row.code === lane.dest);
                lanes.push({
                    origin: selected.code,
                    destination: lane.dest,
                    rpm: lane.rpm,
                    heatLabel: destState?.heat === 'hot' ? 'Hot' : destState?.heat === 'tight' ? 'Tight' : destState?.heat === 'loose' ? 'Loose' : 'Balanced',
                });
            }
        } else {
            const fallback = [
                { destination: 'IL', rpm: roundRpm((PUBLIC_SPOT_RPM.IL ?? 2.8) * factor), heatLabel: 'Tight' },
                { destination: 'TX', rpm: roundRpm((PUBLIC_SPOT_RPM.TX ?? 2.5) * factor), heatLabel: 'Balanced' },
                { destination: 'NJ', rpm: roundRpm((PUBLIC_SPOT_RPM.NJ ?? 3.1) * factor), heatLabel: 'Hot' },
            ];
            for (const lane of fallback) {
                lanes.push({ origin: selected.code, ...lane });
            }
        }
    }

    const asOf = input.asOf ?? new Date();
    const base = selected?.avgRpm ?? national;
    const trend = [0, 1, 2, 3].map((index) => ({
        week: `W${index + 1}`,
        rpm: roundRpm(base * (0.94 + index * 0.02)),
    }));

    return {
        equipment,
        asOf: asOf.toISOString(),
        freshnessLabel: `Last synced: ${asOf.toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`,
        publicFeeds: true,
        footnote:
            'Powered by free public feeds: USDA AMS Truck Availability, Freight Data Watch API, and BTS Freight Analysis Framework (FAF) — plus future anonymized Tevu Network data.',
        kpis: {
            hottest: hottest ? { code: hottest.code, name: hottest.name, score: hottest.score } : null,
            tightestRegion,
            loosest: loosest ? { code: loosest.code, name: loosest.name, score: loosest.score } : null,
            usAvgSpotRate: roundRpm(national),
            wow: 0.06,
        },
        states,
        selected,
        lanes,
        trend,
    };
}

export function marketFill(heat: MarketStateRow['heat'] | undefined, dark: boolean): string {
    if (heat === 'hot') return '#e7515a';
    if (heat === 'tight') return '#e2a03f';
    if (heat === 'balanced') return '#00ab55';
    if (heat === 'loose') return '#4361ee';
    return dark ? '#253554' : '#e0e6ed';
}
