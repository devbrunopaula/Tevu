export function parseNumericInput(raw: string): number | null {
    const cleaned = raw.replace(/,/g, '').trim();
    if (!cleaned) {
        return null;
    }
    const value = Number(cleaned);
    return Number.isFinite(value) ? value : null;
}

export function formatCountInput(value: number): string {
    if (!Number.isFinite(value)) {
        return '';
    }
    return Math.round(value).toLocaleString('en-US');
}

export function formatDecimalInput(value: number, maxFractionDigits = 2): string {
    if (!Number.isFinite(value)) {
        return '';
    }
    return value.toFixed(maxFractionDigits);
}

export function formatMoneyInput(value: number): string {
    if (!Number.isFinite(value)) {
        return '';
    }
    if (Number.isInteger(value)) {
        return value.toLocaleString('en-US');
    }
    return value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}