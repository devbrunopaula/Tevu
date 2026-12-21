import { DEFAULT_WEEK_DEFINITION, type WeekDefinition } from '@/lib/account/week-definition';
import { loadAnchorInstant, loadsInPeriod, periodInstantRange, type DispatchLoad } from '@/lib/loads/dispatch';

export const BILLING_FILTERS = ['outstanding', 'overdue', 'paid', 'review', 'all'] as const;
export type BillingFilter = (typeof BILLING_FILTERS)[number];
export type BillingStatus = Exclude<BillingFilter, 'all'>;

export const BILLING_FILTER_LABELS: Record<BillingFilter, string> = {
    outstanding: 'Outstanding',
    overdue: 'Overdue',
    paid: 'Paid',
    review: 'Review',
    all: 'All',
};

export const BILLING_STATUS_BADGE: Record<BillingStatus, { bar: string; badge: string; text: string }> = {
    outstanding: { bar: 'bg-[#4361ee]', badge: 'bg-[#eaf1ff]', text: 'text-[#4361ee]' },
    overdue: { bar: 'bg-[#e7515a]', badge: 'bg-[#fff5f5]', text: 'text-[#e7515a]' },
    paid: { bar: 'bg-[#00ab55]', badge: 'bg-[#ddf5f0]', text: 'text-[#00ab55]' },
    review: { bar: 'bg-[#e2a03f]', badge: 'bg-[#fff9ed]', text: 'text-[#e2a03f]' },
};

export const BILLING_PAGE_SIZE = 10;
export const BILLING_SEARCH_PLACEHOLDER = 'Search Load #, Agent…';

export type BillingKpis = {
    yearCents: number;
    yearCount: number;
    outstandingCents: number;
    outstandingCount: number;
    paidMonthCents: number;
    paidMonthCount: number;
    overdueCents: number;
    overdueCount: number;
};

const MAX_DOLLARS = 10_000_000;

export function localIsoDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

export function formatBillingDate(value: string | null | undefined): string {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return '—';
    }
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    });
}

export function formatBillingDollars(cents: number): string {
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 0,
    }).format(cents / 100);
}

/** Billed amount: an invoice amount when one was saved, otherwise the load gross. */
export function billedCents(load: DispatchLoad): number | null {
    if (load.invoiceAmountCents != null && Number.isFinite(load.invoiceAmountCents)) {
        return load.invoiceAmountCents;
    }
    if (load.bcoGrossCents != null && Number.isFinite(load.bcoGrossCents)) {
        return load.bcoGrossCents;
    }
    return null;
}

export function receivedCents(load: DispatchLoad): number {
    if (load.amountReceivedCents != null && Number.isFinite(load.amountReceivedCents)) {
        return Math.max(0, load.amountReceivedCents);
    }
    if (load.status === 'settled') {
        return billedCents(load) ?? 0;
    }
    return 0;
}

export function openBalanceCents(load: DispatchLoad): number {
    const billed = billedCents(load) ?? 0;
    return Math.max(0, billed - receivedCents(load));
}

export function isOnBillingBoard(load: DispatchLoad): boolean {
    if (load.status === 'draft') {
        return false;
    }
    if (load.paymentDue) {
        return true;
    }
    if (load.amountReceivedCents != null) {
        return true;
    }
    if (load.invoiceAmountCents != null) {
        return true;
    }
    return load.status === 'delivered' || load.status === 'settled';
}

export function billingStatus(load: DispatchLoad, todayIso: string): BillingStatus {
    const billed = billedCents(load);
    const received = receivedCents(load);
    const open = openBalanceCents(load);
    const paid = (billed != null && billed > 0 && received >= billed && open === 0) || (load.status === 'settled' && open === 0);
    if (paid) {
        return 'paid';
    }
    if (received > 0 && open > 0) {
        return 'review';
    }
    if (load.paymentDue && load.paymentDue < todayIso && open > 0) {
        return 'overdue';
    }
    return 'outstanding';
}

export function billingMatchesQuery(load: DispatchLoad, query: string): boolean {
    const needle = query.trim().toLowerCase();
    if (!needle) {
        return true;
    }
    return [load.loadNumber, load.agentCode, load.brokerOrAgent].some((value) => value?.toLowerCase().includes(needle));
}

function sum(loads: readonly DispatchLoad[], pick: (load: DispatchLoad) => number): number {
    return loads.reduce((total, load) => total + pick(load), 0);
}

export function billingKpis(loads: readonly DispatchLoad[], now: Date, weekDef: WeekDefinition = DEFAULT_WEEK_DEFINITION): BillingKpis {
    const today = localIsoDate(now);
    const rows = loads.filter(isOnBillingBoard);
    const yearRows = loadsInPeriod(rows, 'ytd', now, weekDef);
    const outstanding = rows.filter((load) => billingStatus(load, today) === 'outstanding');
    const overdue = rows.filter((load) => billingStatus(load, today) === 'overdue');
    const paid = rows.filter((load) => billingStatus(load, today) === 'paid');
    const month = periodInstantRange('month', now, weekDef);
    const paidMonth = paid.filter((load) => {
        const instant = load.updatedAt ? new Date(load.updatedAt) : loadAnchorInstant(load);
        if (!instant || Number.isNaN(instant.getTime()) || !month) {
            return false;
        }
        const ms = instant.getTime();
        return ms >= month.start.getTime() && ms <= month.end.getTime();
    });
    return {
        yearCents: sum(yearRows, (load) => billedCents(load) ?? 0),
        yearCount: yearRows.length,
        outstandingCents: sum(outstanding, openBalanceCents),
        outstandingCount: outstanding.length,
        paidMonthCents: sum(paidMonth, receivedCents),
        paidMonthCount: paidMonth.length,
        overdueCents: sum(overdue, openBalanceCents),
        overdueCount: overdue.length,
    };
}

export function billingStatusCounts(loads: readonly DispatchLoad[], todayIso: string): Record<BillingFilter, number> {
    const rows = loads.filter(isOnBillingBoard);
    const counts: Record<BillingFilter, number> = { outstanding: 0, overdue: 0, paid: 0, review: 0, all: rows.length };
    for (const load of rows) {
        counts[billingStatus(load, todayIso)] += 1;
    }
    return counts;
}

export function filterBillingLoads(loads: readonly DispatchLoad[], filter: BillingFilter, query: string, todayIso: string): DispatchLoad[] {
    return loads.filter((load) => {
        if (!isOnBillingBoard(load) || !billingMatchesQuery(load, query)) {
            return false;
        }
        if (filter === 'all') {
            return true;
        }
        return billingStatus(load, todayIso) === filter;
    });
}

export function parseCurrencyInput(raw: string): { ok: true; cents: number } | { ok: false; error: string } {
    const trimmed = raw.trim();
    if (!trimmed) {
        return { ok: false, error: 'Enter an amount.' };
    }
    const normalized = trimmed.replace(/[$,\s]/g, '');
    if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
        return { ok: false, error: 'Use a dollar amount with up to two decimals.' };
    }
    const dollars = Number(normalized);
    if (!Number.isFinite(dollars) || dollars < 0) {
        return { ok: false, error: 'Amount cannot be negative.' };
    }
    if (dollars > MAX_DOLLARS) {
        return { ok: false, error: 'Amount cannot exceed $10,000,000.' };
    }
    return { ok: true, cents: Math.round(dollars * 100) };
}

export function formatCurrencyInput(cents: number | null | undefined): string {
    if (cents == null || !Number.isFinite(cents)) {
        return '';
    }
    return (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function validateIsoDate(value: string, label: string): string | null {
    const trimmed = value.trim();
    if (!trimmed) {
        return `Choose a ${label} date.`;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        return `Enter a valid ${label} date.`;
    }
    const [year, month, day] = trimmed.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
        return `Enter a valid ${label} date.`;
    }
    if (year < 2000 || year > 2100) {
        return `${label} date is out of range.`;
    }
    return null;
}

export function validateLoadNumber(value: string): string | null {
    const trimmed = value.trim();
    if (!trimmed) {
        return 'Enter a load number.';
    }
    if (trimmed.length > 64) {
        return 'Load number must be 64 characters or fewer.';
    }
    return null;
}
