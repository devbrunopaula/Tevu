export function formatUsd(cents: number, digits = 0): string {
    const negative = cents < 0;
    const absolute = Math.abs(cents) / 100;
    const text = absolute.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
    return `${negative ? '-' : ''}$${text}`;
}

export function formatUsdExact(cents: number): string {
    return formatUsd(cents, 2);
}

export function formatDeduction(cents: number): string {
    return `−${formatUsdExact(Math.abs(cents))}`;
}

export function formatMiles(miles: number): string {
    return Math.round(miles).toLocaleString('en-US');
}

export function formatRpm(value: number | null): string {
    if (value == null || !Number.isFinite(value)) {
        return '—';
    }
    return `$${value.toFixed(2)}`;
}

export function formatDelta(deltaPercent: number | null): string {
    if (deltaPercent == null || !Number.isFinite(deltaPercent)) {
        return '—';
    }
    const rounded = Math.abs(deltaPercent).toFixed(1);
    if (deltaPercent > 0) {
        return `▲ ${rounded}%`;
    }
    if (deltaPercent < 0) {
        return `▼ ${rounded}%`;
    }
    return `${rounded}%`;
}

export function formatReportDay(iso: string | null | undefined): string {
    if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) {
        return iso?.trim() || '—';
    }
    const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function formatReportDayYear(iso: string | null | undefined): string {
    if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) {
        return iso?.trim() || '—';
    }
    const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

export function cityState(city: string | null | undefined, state: string | null | undefined): string {
    const line = [city, state].filter(Boolean).join(', ');
    return line || '—';
}

export function laneLabel(originCity: string | null, originState: string | null, destCity: string | null, destState: string | null): string {
    return `${cityState(originCity, originState)} → ${cityState(destCity, destState)}`;
}
