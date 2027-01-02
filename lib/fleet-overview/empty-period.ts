import { formatCompactMoney } from '@/lib/fleet-overview/metrics';
import type { FleetDashboardPeriod } from '@/lib/time/tenant-timezone';

export function formatKpiMoney(cents: number | null | undefined): string {
    if (cents == null || !Number.isFinite(cents)) {
        return '$0';
    }
    return formatCompactMoney(cents);
}

export function formatKpiCount(value: number | null | undefined): string {
    if (value == null || !Number.isFinite(value)) {
        return '0';
    }
    return String(Math.round(value));
}

export function formatKpiMiles(miles: number | null | undefined): string {
    if (miles == null || !Number.isFinite(miles) || miles <= 0) {
        return '0 mi';
    }
    return `${Math.round(miles).toLocaleString()} mi`;
}

export function formatKpiGallons(gallons: number | null | undefined): string {
    if (gallons == null || !Number.isFinite(gallons) || gallons <= 0) {
        return '0 gal';
    }
    return `${Math.round(gallons).toLocaleString()} gal`;
}

export function formatKpiRpm(rpm: number | null | undefined): string {
    if (rpm == null || !Number.isFinite(rpm) || rpm <= 0) {
        return '$0.00';
    }
    return `$${rpm.toFixed(2)}`;
}

const EMPTY_PREFIX: Record<FleetDashboardPeriod, string> = {
    month: 'No activity yet this month',
    ytd: 'No fuel yet this year',
    last_year: 'No fuel in this period',
    last_12_months: 'No fuel in this window',
};

export function buildEmptyPeriodNote(input: {
    period: FleetDashboardPeriod;
    metric: 'fuel' | 'revenue' | 'loads' | 'gallons' | 'miles' | 'profit';
    currentValue: number;
    priorTotal: number | null;
    priorLabel?: string | null;
}): string | null {
    if (input.currentValue > 0) {
        return null;
    }
    const prefix =
        input.metric === 'fuel'
            ? EMPTY_PREFIX[input.period]
            : input.period === 'month'
              ? 'No activity yet this month'
              : input.period === 'ytd'
                ? 'No activity yet this year'
                : input.period === 'last_year'
                  ? 'No activity in this period'
                  : 'No activity in this window';

    if (input.priorTotal == null || input.priorTotal <= 0) {
        return `${prefix}`;
    }
    const priorMoney = new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 0,
    }).format(input.priorTotal / 100);
    if (input.priorLabel) {
        return `${prefix} · ${input.priorLabel}: ${priorMoney}`;
    }
    return `${prefix} · Prior: ${priorMoney}`;
}