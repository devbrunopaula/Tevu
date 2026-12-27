export function roundMoney(value: number): number {
    return Math.round(value);
}

export function roundRpm(value: number): number {
    return Math.round(value * 100) / 100;
}

export function formatMoney(value: number, signed = false): string {
    const rounded = Math.round(value);
    const abs = Math.abs(rounded).toLocaleString('en-US');
    if (!signed) {
        return rounded < 0 ? `-$${abs}` : `$${abs}`;
    }
    if (rounded > 0) return `+$${abs}`;
    if (rounded < 0) return `-$${abs}`;
    return '$0';
}

export function formatRpm(value: number | null | undefined): string {
    if (value == null || !Number.isFinite(value)) return '—';
    return `$${value.toFixed(2)}/mi`;
}

export function formatMiles(value: number): string {
    return Math.round(value).toLocaleString('en-US');
}

export function parseCityState(value: string): { city: string; state: string | null } {
    const trimmed = value.trim();
    const match = trimmed.match(/^(.*?)[,\s]+([A-Za-z]{2})$/);
    if (!match) {
        return { city: trimmed, state: null };
    }
    return { city: match[1]!.trim(), state: match[2]!.toUpperCase() };
}

/** Prefer a resolved ZIP/city lookup, then parse `City, ST` from the raw field. */
export function stateFromLocationLabel(label: string, resolved: { state: string } | null | undefined): string | null {
    if (resolved?.state) return resolved.state.toUpperCase();
    return parseCityState(label).state;
}

export function cityStateLabel(city: string | null | undefined, state: string | null | undefined): string {
    const left = city?.trim();
    const right = state?.trim().toUpperCase();
    if (left && right) return `${left}, ${right}`;
    return left || right || '—';
}
