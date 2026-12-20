import { createHash } from 'node:crypto';

export type LoadFinancialCents = {
    linehaul_cents: number | null;
    fsc_cents: number | null;
    accessorials_cents: number | null;
};

export function pdfSha256Hex(bytes: Uint8Array): string {
    return createHash('sha256').update(bytes).digest('hex');
}

/** Dollar amounts rounded to cents for stable comparison across null / zero formatting. */
export function normalizedFinancialDollars(cents: number | null | undefined, mode: 'linehaul' | 'optional'): number {
    if (mode === 'linehaul') {
        if (cents == null) {
            return 0;
        }
        return Math.round(cents) / 100;
    }
    if (cents == null || cents === 0) {
        return 0;
    }
    return Math.round(cents) / 100;
}

export function financialFieldsUnchanged(existing: LoadFinancialCents, incoming: LoadFinancialCents): boolean {
    return (
        normalizedFinancialDollars(existing.linehaul_cents, 'linehaul') === normalizedFinancialDollars(incoming.linehaul_cents, 'linehaul') &&
        normalizedFinancialDollars(existing.fsc_cents, 'optional') === normalizedFinancialDollars(incoming.fsc_cents, 'optional') &&
        normalizedFinancialDollars(existing.accessorials_cents, 'optional') === normalizedFinancialDollars(incoming.accessorials_cents, 'optional')
    );
}

function formatDollars(cents: number | null | undefined): string {
    const dollars = normalizedFinancialDollars(cents, 'optional');
    return dollars.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

export function summarizeFinancialChanges(existing: LoadFinancialCents, incoming: LoadFinancialCents): string[] {
    const lines: string[] = [];
    if (normalizedFinancialDollars(existing.linehaul_cents, 'linehaul') !== normalizedFinancialDollars(incoming.linehaul_cents, 'linehaul')) {
        lines.push(`Linehaul changed from ${formatDollars(existing.linehaul_cents)} to ${formatDollars(incoming.linehaul_cents)}.`);
    }
    if (normalizedFinancialDollars(existing.fsc_cents, 'optional') !== normalizedFinancialDollars(incoming.fsc_cents, 'optional')) {
        lines.push(`Fuel surcharge changed from ${formatDollars(existing.fsc_cents)} to ${formatDollars(incoming.fsc_cents)}.`);
    }
    if (normalizedFinancialDollars(existing.accessorials_cents, 'optional') !== normalizedFinancialDollars(incoming.accessorials_cents, 'optional')) {
        lines.push(`Accessorials changed from ${formatDollars(existing.accessorials_cents)} to ${formatDollars(incoming.accessorials_cents)}.`);
    }
    return lines;
}