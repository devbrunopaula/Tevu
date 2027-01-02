import { buildFleetOverviewMetrics, fleetKpiSnapshot, type FleetKpiPeriod } from '@/lib/fleet-overview/metrics';
import type { FuelPurchaseRecord } from '@/lib/fuel/types';
import type { DispatchLoad } from '@/lib/loads/dispatch';
import { DEFAULT_TENANT_TIMEZONE, FLEET_DASHBOARD_PERIODS, type FleetDashboardPeriod } from '@/lib/time/tenant-timezone';
import { DEFAULT_WEEK_DEFINITION, type WeekDefinition } from '@/lib/account/week-definition';

export function parseDashboardSummaryPeriod(raw: string | null): FleetDashboardPeriod {
    if (raw && (FLEET_DASHBOARD_PERIODS as readonly string[]).includes(raw)) {
        return raw as FleetDashboardPeriod;
    }
    return 'ytd';
}

export function buildDashboardSummaryPayload(input: {
    loads: readonly DispatchLoad[];
    fuelPurchases: readonly FuelPurchaseRecord[];
    fleetTruckCount: number;
    truckUnitLabel: string | null;
    period: FleetDashboardPeriod;
    now?: Date;
    weekDefinition?: WeekDefinition;
    timeZone?: string;
}) {
    const now = input.now ?? new Date();
    const timeZone = input.timeZone ?? DEFAULT_TENANT_TIMEZONE;
    const weekDefinition = input.weekDefinition ?? DEFAULT_WEEK_DEFINITION;
    const window = fleetKpiSnapshot(input.loads, input.period as FleetKpiPeriod, now, input.fleetTruckCount, {
        weekDefinition,
        timeZone,
        fuelPurchases: input.fuelPurchases,
    });
    return {
        period: input.period,
        time_zone: timeZone,
        fuel_cost_cents: window.fuelCost.totalCostCents,
        diesel_cost_cents: window.fuelCost.dieselCostCents,
        def_cost_cents: window.fuelCost.defCostCents,
        fuel_cost_empty_note: window.fuelCost.emptyNote,
        total_loads: window.totalLoads.count,
        delivered_loads: window.deliveredLoads.count,
        total_gross_cents: window.revenue1099.totalGrossCents,
        rate_per_mile: window.ratePerMile.avgRpm,
        fuel_cost_per_mile: window.costPerMile.avgCpm,
    };
}

export function buildFullDashboardMetrics(input: Parameters<typeof buildFleetOverviewMetrics>[0]) {
    return buildFleetOverviewMetrics(input);
}