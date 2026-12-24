import type { ComplianceSource } from '@/lib/fleet-overview/metrics';

export type FleetComplianceMaintenanceTone = 'success' | 'warning' | 'danger' | 'neutral';

export type FleetComplianceMaintenanceRow = {
    id: string;
    title: string;
    subtitle: string;
    badgeLabel: string;
    badgeTone: FleetComplianceMaintenanceTone;
    href: string;
};

function daysUntil(dateIso: string, now: Date): number {
    const due = new Date(`${dateIso}T12:00:00`);
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
    return Math.ceil((due.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
}

function formatDueDate(dateIso: string): string {
    const due = new Date(`${dateIso}T12:00:00`);
    return due.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export type IftaQuarterStatus = {
    quarterLabel: string;
    dueDateIso: string;
    dueDateLabel: string;
    daysUntilDue: number;
    isPastDue: boolean;
};

/** IFTA quarterly return due dates (last day of the month after the quarter). */
export function iftaQuarterStatus(now: Date): IftaQuarterStatus {
    const year = now.getFullYear();
    const quarterIndex = Math.floor(now.getMonth() / 3);
    const quarterLabels = ['Q1', 'Q2', 'Q3', 'Q4'] as const;
    const dueMonthIndex = [3, 6, 9, 0][quarterIndex];
    const dueYear = quarterIndex === 3 ? year + 1 : year;
    const lastDay = new Date(dueYear, dueMonthIndex + 1, 0);
    const dueDateIso = localIso(lastDay);
    const daysUntilDue = daysUntil(dueDateIso, now);

    return {
        quarterLabel: `${quarterLabels[quarterIndex]} ${year}`,
        dueDateIso,
        dueDateLabel: formatDueDate(dueDateIso),
        daysUntilDue,
        isPastDue: daysUntilDue < 0,
    };
}

function localIso(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function badgeForExpiry(days: number): { label: string; tone: FleetComplianceMaintenanceTone } {
    if (days < 0) {
        return { label: 'Overdue', tone: 'danger' };
    }
    if (days <= 10) {
        return { label: `${days}d left`, tone: 'danger' };
    }
    if (days <= 30) {
        return { label: `${days}d left`, tone: 'warning' };
    }
    return { label: 'OK', tone: 'success' };
}

export function buildComplianceMaintenanceSummary(source: ComplianceSource, now: Date): FleetComplianceMaintenanceRow[] {
    const rows: FleetComplianceMaintenanceRow[] = [];

    if (source.pmServiceDueOn) {
        const days = daysUntil(source.pmServiceDueOn, now);
        const badge = badgeForExpiry(days);
        rows.push({
            id: 'pm-service',
            title: source.pmServiceLabel ?? 'PM / Oil Service',
            subtitle: `Next service ${formatDueDate(source.pmServiceDueOn)}`,
            badgeLabel: badge.label,
            badgeTone: badge.tone,
            href: '/maintenance',
        });
    } else {
        rows.push({
            id: 'pm-empty',
            title: 'PM / Oil Service',
            subtitle: source.truckUnitLabel ? 'No service interval on file' : 'Configure preventive maintenance',
            badgeLabel: 'Not configured',
            badgeTone: 'neutral',
            href: '/maintenance',
        });
    }

    if (source.dotInspectionDueOn) {
        const days = daysUntil(source.dotInspectionDueOn, now);
        const badge = badgeForExpiry(days);
        rows.push({
            id: 'dot-annual',
            title: 'Annual DOT Inspection',
            subtitle: source.truckUnitLabel ? `Truck #${source.truckUnitLabel}` : 'Fleet truck',
            badgeLabel: badge.label,
            badgeTone: badge.tone,
            href: '/maintenance',
        });
    } else {
        rows.push({
            id: 'dot-empty',
            title: 'Annual DOT Inspection',
            subtitle: source.truckUnitLabel ? `Truck #${source.truckUnitLabel}` : 'Add truck details in Quick Setup',
            badgeLabel: source.truckUnitLabel ? 'Not scheduled' : 'Add truck',
            badgeTone: 'neutral',
            href: '/maintenance',
        });
    }

    const ifta = iftaQuarterStatus(now);
    let iftaBadge: { label: string; tone: FleetComplianceMaintenanceTone };
    if (ifta.isPastDue) {
        iftaBadge = { label: 'Overdue', tone: 'danger' };
    } else if (ifta.daysUntilDue <= 30) {
        iftaBadge = { label: 'Due soon', tone: 'warning' };
    } else {
        iftaBadge = { label: `Due ${ifta.dueDateLabel}`, tone: 'neutral' };
    }

    rows.push({
        id: 'ifta-quarter',
        title: 'IFTA Quarterly Filing',
        subtitle: `${ifta.quarterLabel} return`,
        badgeLabel: iftaBadge.label,
        badgeTone: iftaBadge.tone,
        href: '/fuel/route-compare',
    });

    return rows.slice(0, 3);
}