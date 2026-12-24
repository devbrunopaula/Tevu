import type { EquipmentUnitRecord, PmReadiness, PmScheduleRecord } from '@/lib/equipment/types';

export const DEFAULT_DUE_SOON_MILES = 2500;
export const DEFAULT_DUE_SOON_DAYS = 30;

function parseDay(value: string | null | undefined): Date | null {
    if (!value) {
        return null;
    }
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) {
        return null;
    }
    return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

function addDays(day: string, days: number): string {
    const parsed = parseDay(day);
    if (!parsed) {
        return day;
    }
    parsed.setUTCDate(parsed.getUTCDate() + days);
    return parsed.toISOString().slice(0, 10);
}

function daysBetween(from: Date, to: Date): number {
    return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

export function nextDueFromInterval(input: {
    intervalMiles: number | null;
    intervalDays: number | null;
    lastPerformedOdometer: number | null;
    lastPerformedOn: string | null;
    currentOdometer: number;
    today: string;
}): { nextDueOdometer: number | null; nextDueOn: string | null } {
    const nextDueOdometer =
        input.intervalMiles != null ? (input.lastPerformedOdometer ?? input.currentOdometer) + input.intervalMiles : null;
    const baseDay = input.lastPerformedOn ?? input.today;
    const nextDueOn = input.intervalDays != null ? addDays(baseDay, input.intervalDays) : null;
    return { nextDueOdometer, nextDueOn };
}

export function milesRemaining(schedule: Pick<PmScheduleRecord, 'nextDueOdometer'>, currentOdometer: number): number | null {
    if (schedule.nextDueOdometer == null) {
        return null;
    }
    return schedule.nextDueOdometer - currentOdometer;
}

export function daysRemaining(schedule: Pick<PmScheduleRecord, 'nextDueOn'>, today: string): number | null {
    const due = parseDay(schedule.nextDueOn);
    const now = parseDay(today);
    if (!due || !now) {
        return null;
    }
    return daysBetween(now, due);
}

export function pmReadiness(
    schedule: Pick<PmScheduleRecord, 'nextDueOdometer' | 'nextDueOn' | 'dueSoonMiles' | 'dueSoonDays' | 'isActive'>,
    currentOdometer: number,
    today: string,
): PmReadiness {
    if (!schedule.isActive) {
        return 'on_track';
    }
    const miles = milesRemaining(schedule, currentOdometer);
    const days = daysRemaining(schedule, today);
    const overdueMiles = miles != null && miles <= 0;
    const overdueDays = days != null && days <= 0;
    if (overdueMiles || overdueDays) {
        return 'overdue';
    }
    const soonMiles = miles != null && miles <= schedule.dueSoonMiles;
    const soonDays = days != null && days <= schedule.dueSoonDays;
    if (soonMiles || soonDays) {
        return 'due_soon';
    }
    return 'on_track';
}

export function unitPmReadiness(
    unit: Pick<EquipmentUnitRecord, 'id' | 'currentOdometer'>,
    schedules: readonly PmScheduleRecord[],
    today: string,
): PmReadiness {
    const active = schedules.filter((row) => row.unitId === unit.id && row.isActive);
    if (active.length === 0) {
        return 'on_track';
    }
    const ranks: Record<PmReadiness, number> = { overdue: 2, due_soon: 1, on_track: 0 };
    return active.reduce<PmReadiness>((worst, schedule) => {
        const next = pmReadiness(schedule, unit.currentOdometer, today);
        return ranks[next] > ranks[worst] ? next : worst;
    }, 'on_track');
}

export function nextPmDueLabel(
    unit: Pick<EquipmentUnitRecord, 'id' | 'currentOdometer'>,
    schedules: readonly PmScheduleRecord[],
    today: string,
): string {
    const active = schedules.filter((row) => row.unitId === unit.id && row.isActive);
    if (active.length === 0) {
        return '—';
    }
    let best: { label: string; rank: number } | null = null;
    for (const schedule of active) {
        const readiness = pmReadiness(schedule, unit.currentOdometer, today);
        const miles = milesRemaining(schedule, unit.currentOdometer);
        const days = daysRemaining(schedule, today);
        let label = schedule.serviceName;
        if (miles != null) {
            label = miles <= 0 ? `${Math.abs(miles).toLocaleString('en-US')} mi overdue` : `${miles.toLocaleString('en-US')} mi`;
        } else if (days != null) {
            label = days <= 0 ? `${Math.abs(days)}d overdue` : `${days}d`;
        } else if (schedule.nextDueOn) {
            label = schedule.nextDueOn;
        }
        const rank = readiness === 'overdue' ? 0 : readiness === 'due_soon' ? 1 : 2;
        if (!best || rank < best.rank) {
            best = { label, rank };
        }
    }
    return best?.label ?? '—';
}

export function completePmSchedule(
    schedule: PmScheduleRecord,
    input: { odometer: number; performedOn: string },
): Pick<PmScheduleRecord, 'lastPerformedOdometer' | 'lastPerformedOn' | 'nextDueOdometer' | 'nextDueOn'> {
    const next = nextDueFromInterval({
        intervalMiles: schedule.intervalMiles,
        intervalDays: schedule.intervalDays,
        lastPerformedOdometer: input.odometer,
        lastPerformedOn: input.performedOn,
        currentOdometer: input.odometer,
        today: input.performedOn,
    });
    return {
        lastPerformedOdometer: input.odometer,
        lastPerformedOn: input.performedOn,
        nextDueOdometer: next.nextDueOdometer,
        nextDueOn: next.nextDueOn,
    };
}

export function formatPmInterval(schedule: Pick<PmScheduleRecord, 'intervalMiles' | 'intervalDays'>): string {
    const parts: string[] = [];
    if (schedule.intervalMiles != null) {
        parts.push(`${schedule.intervalMiles.toLocaleString('en-US')} mi`);
    }
    if (schedule.intervalDays != null) {
        parts.push(`${schedule.intervalDays} days`);
    }
    return parts.join(' · ') || '—';
}

export function formatPmNextDue(
    schedule: Pick<PmScheduleRecord, 'nextDueOdometer' | 'nextDueOn'>,
    currentOdometer: number,
    today: string,
): string {
    const miles = milesRemaining(schedule, currentOdometer);
    const days = daysRemaining(schedule, today);
    const parts: string[] = [];
    if (miles != null) {
        parts.push(miles <= 0 ? `${Math.abs(miles).toLocaleString('en-US')} mi overdue` : `${miles.toLocaleString('en-US')} mi left`);
    }
    if (days != null) {
        parts.push(days <= 0 ? `${Math.abs(days)}d overdue` : `${days}d left`);
    } else if (schedule.nextDueOn) {
        parts.push(schedule.nextDueOn);
    }
    return parts.join(' · ') || '—';
}
