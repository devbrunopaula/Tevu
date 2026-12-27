export function formatRpm(value: number | null | undefined): string {
    if (value == null || !Number.isFinite(value)) {
        return '—';
    }
    return `$${value.toFixed(2)}/mi`;
}

export function formatMoneyCents(cents: number | null | undefined, signed = false): string {
    if (cents == null || !Number.isFinite(cents)) {
        return '—';
    }
    const dollars = cents / 100;
    const formatted = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(Math.abs(dollars));
    if (!signed) {
        return dollars < 0 ? `-${formatted}` : formatted;
    }
    if (dollars > 0) return `+${formatted}`;
    if (dollars < 0) return `-${formatted}`;
    return formatted;
}

export function formatMarginPercent(value: number | null | undefined): string {
    if (value == null || !Number.isFinite(value)) {
        return '—';
    }
    return `${value.toFixed(1)}%`;
}

export function formatSignedPercent(value: number | null | undefined): string {
    if (value == null || !Number.isFinite(value)) {
        return '—';
    }
    const rounded = Math.round(value * 10) / 10;
    const sign = rounded > 0 ? '+' : '';
    return `${sign}${rounded.toFixed(1)}%`;
}

export function cityStateLabel(city: string | null | undefined, state: string | null | undefined): string {
    const cleanCity = city?.trim() || '';
    const cleanState = state?.trim().toUpperCase() || '';
    if (cleanCity && cleanState) return `${cleanCity}, ${cleanState}`;
    return cleanCity || cleanState || 'Unknown';
}
