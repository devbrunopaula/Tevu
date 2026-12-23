import {
    dieselFillColor,
    formatDieselDollars,
    formatSignedDiesel,
    metricForMode,
    tierBreaksForMode,
    vsNationalDelta,
    type DieselPriceMode,
} from '@/lib/fuel/diesel-price-math';
import { CONTIGUOUS_STATE_CODES } from '@/lib/fuel/ifta-diesel-tax-rates';
import type { DieselPriceSnapshot, StateDieselPriceRow } from '@/lib/fuel/state-diesel-types';
import { US_STATE_DISPLAY_NAMES } from '@/lib/maps/us-state-labels';

export type RankedDieselState = {
    rank: number;
    stateCode: string;
    name: string;
    price: number;
    vsNational: number;
};

export function contiguousRows(snapshot: DieselPriceSnapshot): StateDieselPriceRow[] {
    const allowed = new Set<string>(CONTIGUOUS_STATE_CODES);
    return snapshot.states.filter((row) => allowed.has(row.stateCode));
}

export function rankedStates(snapshot: DieselPriceSnapshot, mode: DieselPriceMode, direction: 'low' | 'high', limit = 5): RankedDieselState[] {
    const national = metricForMode(snapshot.national.pumpPrice, snapshot.national.netAfterIfta, mode);
    const rows = contiguousRows(snapshot)
        .map((row) => {
            const price = metricForMode(row.pumpPrice, row.netAfterIfta, mode);
            return {
                stateCode: row.stateCode,
                name: US_STATE_DISPLAY_NAMES[row.stateCode] ?? row.stateCode,
                price,
                vsNational: vsNationalDelta(price, national),
            };
        })
        .sort((left, right) => (direction === 'low' ? left.price - right.price : right.price - left.price) || left.stateCode.localeCompare(right.stateCode));
    return rows.slice(0, limit).map((row, index) => ({ ...row, rank: index + 1 }));
}

export function snapshotBreaks(snapshot: DieselPriceSnapshot, mode: DieselPriceMode) {
    return tierBreaksForMode(mode, snapshot.national.pumpPrice, snapshot.national.netAfterIfta);
}

export function fillForState(snapshot: DieselPriceSnapshot, stateCode: string, mode: DieselPriceMode): string {
    const row = snapshot.states.find((item) => item.stateCode === stateCode);
    if (!row) {
        return '#e0e6ed';
    }
    return dieselFillColor(metricForMode(row.pumpPrice, row.netAfterIfta, mode), snapshotBreaks(snapshot, mode));
}

export function legendItems(snapshot: DieselPriceSnapshot, mode: DieselPriceMode) {
    const breaks = snapshotBreaks(snapshot, mode);
    const national = metricForMode(snapshot.national.pumpPrice, snapshot.national.netAfterIfta, mode);
    return {
        cheap: `<$${breaks.cheapMax.toFixed(2)}`,
        below: `$${breaks.cheapMax.toFixed(2)}–$${(breaks.belowMax - 0.01).toFixed(2)}`,
        mid: `$${breaks.belowMax.toFixed(2)}–$${(breaks.midMax - 0.01).toFixed(2)}`,
        belowMobile: `$${breaks.cheapMax.toFixed(2)}–${(breaks.belowMax - 0.01).toFixed(2)}`,
        midMobile: `$${breaks.belowMax.toFixed(2)}–${(breaks.midMax - 0.01).toFixed(2)}`,
        high: `$${breaks.midMax.toFixed(2)}+`,
        national: `National Avg (${formatDieselDollars(national, 2)})`,
        nationalValue: national,
    };
}

export function formatLastSynced(iso: string, variant: 'desktop' | 'mobile'): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
        return 'Last synced: —';
    }
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        weekday: variant === 'desktop' ? 'short' : undefined,
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    }).formatToParts(date);
    const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const day = `${lookup.month} ${lookup.day}, ${lookup.year}`;
    const time = `${lookup.hour}:${lookup.minute} ${lookup.dayPeriod}`;
    if (variant === 'desktop') {
        return `Last synced: ${lookup.weekday}, ${day} — ${time}`;
    }
    return `Last synced: ${day} · ${time}`;
}

export function formatAsOfDate(isoDate: string): string {
    const date = new Date(`${isoDate}T12:00:00Z`);
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(date);
}

export { formatSignedDiesel };
