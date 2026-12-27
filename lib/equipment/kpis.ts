import { isTractor, isTrailer, type DvirRecord, type EquipmentUnitRecord, type MaintenanceLogRecord, type PmScheduleRecord } from '@/lib/equipment/types';
import { unitPmReadiness } from '@/lib/equipment/pm';

export type EquipmentKpis = {
    activeUnits: number;
    truckCount: number;
    trailerCount: number;
    dueSoonCount: number;
    openRepairs: number;
    openRepairHint: string;
    ytdCostCents: number;
    fleetAvgCentsPerMile: number | null;
};

function yearOf(day: string): number {
    return Number(day.slice(0, 4));
}

export function equipmentKpis(input: {
    units: readonly EquipmentUnitRecord[];
    logs: readonly MaintenanceLogRecord[];
    schedules: readonly PmScheduleRecord[];
    dvirs?: readonly DvirRecord[];
    today: string;
}): EquipmentKpis {
    const liveUnits = input.units.filter((unit) => unit.status !== 'inactive');
    const activeUnits = liveUnits.filter((unit) => unit.status === 'active' || unit.status === 'pm_due_soon' || unit.status === 'in_shop').length;
    const truckCount = liveUnits.filter((unit) => isTractor(unit.unitType)).length;
    const trailerCount = liveUnits.filter((unit) => isTrailer(unit.unitType)).length;
    const dueSoonCount = liveUnits.filter((unit) => {
        const readiness = unitPmReadiness(unit, input.schedules, input.today);
        return readiness === 'due_soon' || readiness === 'overdue' || unit.status === 'pm_due_soon';
    }).length;

    const openLogs = input.logs.filter((log) => log.status === 'open' || log.status === 'in_shop');
    const firstOpen = openLogs[0];
    const firstUnit = firstOpen ? input.units.find((unit) => unit.id === firstOpen.unitId) : null;
    const openRepairHint =
        firstUnit && firstOpen
            ? `Unit #${firstUnit.unitNumber} · ${firstOpen.status === 'in_shop' ? 'In Shop' : 'Open'}`
            : `${openLogs.length} open / in shop`;

    const year = yearOf(input.today);
    const ytdCostCents = input.logs.filter((log) => yearOf(log.serviceDate) === year).reduce((sum, log) => sum + log.costCents, 0);
    const fleetMiles = liveUnits.reduce((sum, unit) => sum + Math.max(0, unit.currentOdometer), 0);
    const fleetAvgCentsPerMile = fleetMiles > 0 ? ytdCostCents / fleetMiles : null;

    return {
        activeUnits,
        truckCount,
        trailerCount,
        dueSoonCount,
        openRepairs: openLogs.length,
        openRepairHint,
        ytdCostCents,
        fleetAvgCentsPerMile,
    };
}

export function formatUsdFromCents(cents: number, fractionDigits = 0): string {
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: fractionDigits,
        maximumFractionDigits: fractionDigits,
    }).format(cents / 100);
}

export function formatCostPerMile(centsPerMile: number | null): string {
    if (centsPerMile == null) {
        return '— / mile fleet avg';
    }
    return `${formatUsdFromCents(Math.round(centsPerMile), 2)} / mile fleet avg`;
}
