import { parseProfitMapAgent, parseProfitMapView } from '@/lib/profit-map/agents';
import {
    PROFIT_MAP_METRICS,
    PROFIT_MAP_MODES,
    PROFIT_MAP_RANGES,
    type ProfitMapMetric,
    type ProfitMapMode,
    type ProfitMapQuery,
    type ProfitMapRange,
} from '@/lib/profit-map/types';

const RANGE_ALIASES: Record<string, ProfitMapRange> = {
    '6m': '6m',
    last_6_months: '6m',
    'last-6-months': '6m',
    '3m': '3m',
    last_3_months: '3m',
    'last-3-months': '3m',
    '12m': '12m',
    last_12_months: '12m',
    'last-12-months': '12m',
    ytd: 'ytd',
    all: 'all',
    all_time: 'all',
    'all-time': 'all',
};

const METRIC_ALIASES: Record<string, ProfitMapMetric> = {
    rpm: 'rpm',
    avg_rpm: 'rpm',
    net_profit: 'net_profit',
    profit: 'net_profit',
    load_count: 'load_count',
    loads: 'load_count',
};

export function parseProfitMapMode(value: string | null | undefined): ProfitMapMode {
    const normalized = (value ?? '').trim().toLowerCase();
    return (PROFIT_MAP_MODES as readonly string[]).includes(normalized) ? (normalized as ProfitMapMode) : 'pickup';
}

export function parseProfitMapMetric(value: string | null | undefined): ProfitMapMetric {
    const normalized = (value ?? '').trim().toLowerCase();
    return METRIC_ALIASES[normalized] ?? 'rpm';
}

export function parseProfitMapRange(value: string | null | undefined): ProfitMapRange {
    const normalized = (value ?? '').trim().toLowerCase();
    return RANGE_ALIASES[normalized] ?? '6m';
}

export function parseProfitMapState(value: string | null | undefined): string | null {
    const trimmed = (value ?? '').trim().toUpperCase();
    return /^[A-Z]{2}$/.test(trimmed) ? trimmed : null;
}

export function parseProfitMapEquipment(value: string | null | undefined): string | null {
    const trimmed = (value ?? '').trim();
    if (!trimmed || /^all$/i.test(trimmed) || /^all equipment/i.test(trimmed)) {
        return null;
    }
    return trimmed.slice(0, 80);
}

export function parseProfitMapQuery(input: {
    mode?: string | null;
    metric?: string | null;
    equipment?: string | null;
    range?: string | null;
    state?: string | null;
    agent?: string | null;
    view?: string | null;
}): ProfitMapQuery {
    return {
        mode: parseProfitMapMode(input.mode),
        metric: parseProfitMapMetric(input.metric),
        equipment: parseProfitMapEquipment(input.equipment),
        range: parseProfitMapRange(input.range),
        state: parseProfitMapState(input.state),
        agent: parseProfitMapAgent(input.agent),
        view: parseProfitMapView(input.view),
    };
}

export function isProfitMapMetric(value: string): value is ProfitMapMetric {
    return (PROFIT_MAP_METRICS as readonly string[]).includes(value);
}

export function isProfitMapRange(value: string): value is ProfitMapRange {
    return (PROFIT_MAP_RANGES as readonly string[]).includes(value);
}
