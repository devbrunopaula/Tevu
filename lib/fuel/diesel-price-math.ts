import { iftaDieselTaxRate } from '@/lib/fuel/ifta-diesel-tax-rates';

export type DieselPriceMode = 'pump' | 'net';

export type DieselPriceTier = 'cheap' | 'below' | 'mid' | 'high';

export const DIESEL_TIER_COLORS: Record<DieselPriceTier, string> = {
    cheap: '#00ab55',
    below: '#a3d977',
    mid: '#e2a03f',
    high: '#e7515a',
};

export const PUMP_TIER_BREAKS = {
    cheapMax: 4.4,
    belowMax: 4.8,
    midMax: 5.2,
} as const;

export function roundDieselPrice(value: number, digits = 3): number {
    const factor = 10 ** digits;
    return Math.round(value * factor) / factor;
}

export function netAfterIfta(pumpPrice: number, stateCode: string, taxRate = iftaDieselTaxRate(stateCode)): number {
    return roundDieselPrice(Math.max(0, pumpPrice - taxRate));
}

export function metricForMode(pumpPrice: number, netPrice: number, mode: DieselPriceMode): number {
    return mode === 'net' ? netPrice : pumpPrice;
}

export function vsNationalDelta(statePrice: number, nationalPrice: number): number {
    return roundDieselPrice(statePrice - nationalPrice);
}

export type DieselTierBreaks = {
    cheapMax: number;
    belowMax: number;
    midMax: number;
};

export function dieselPriceTier(price: number, breaks: DieselTierBreaks = PUMP_TIER_BREAKS): DieselPriceTier {
    if (price < breaks.cheapMax) {
        return 'cheap';
    }
    if (price < breaks.belowMax) {
        return 'below';
    }
    if (price < breaks.midMax) {
        return 'mid';
    }
    return 'high';
}

export function dieselFillColor(price: number | null | undefined, breaks: DieselTierBreaks = PUMP_TIER_BREAKS): string {
    if (price == null || !Number.isFinite(price)) {
        return '#e0e6ed';
    }
    return DIESEL_TIER_COLORS[dieselPriceTier(price, breaks)];
}

export function tierBreaksForMode(mode: DieselPriceMode, nationalPump: number, nationalNet: number) {
    if (mode === 'pump') {
        return PUMP_TIER_BREAKS;
    }
    const shift = Math.max(0, nationalPump - nationalNet);
    return {
        cheapMax: roundDieselPrice(PUMP_TIER_BREAKS.cheapMax - shift, 2),
        belowMax: roundDieselPrice(PUMP_TIER_BREAKS.belowMax - shift, 2),
        midMax: roundDieselPrice(PUMP_TIER_BREAKS.midMax - shift, 2),
    };
}

export function formatDieselDollars(value: number, digits = 3): string {
    return `$${value.toFixed(digits)}`;
}

export function formatSignedDiesel(value: number, digits = 3): string {
    const abs = Math.abs(value).toFixed(digits);
    if (value > 0) {
        return `+$${abs}`;
    }
    if (value < 0) {
        return `−$${abs}`;
    }
    return `$${abs}`;
}

export function formatDieselPerGal(value: number, digits = 3): string {
    return `${formatDieselDollars(value, digits)} / gal`;
}

export function labelInkForFill(fill: string): string {
    return fill === '#00ab55' || fill === '#e7515a' ? '#ffffff' : '#1e293b';
}

export const MANUAL_REFRESH_COOLDOWN_MS = 15 * 60 * 1000;

export function refreshCooldownRemainingMs(lastManualSyncAt: string | null | undefined, now = new Date()): number {
    if (!lastManualSyncAt) {
        return 0;
    }
    const elapsed = now.getTime() - new Date(lastManualSyncAt).getTime();
    return Math.max(0, MANUAL_REFRESH_COOLDOWN_MS - elapsed);
}
