import { apiError } from '@/lib/api/v1/errors';
import { completeGuarded, guardApiRequest } from '@/lib/api/v1-guard';
import type { ApiV1Store } from '@/lib/api/v1/store';
import { buildDashboardSummaryPayload, parseDashboardSummaryPeriod } from '@/lib/fleet-overview/dashboard-summary';
import { getTenantTimezone } from '@/lib/account/tenant-timezone';
import { getTenantWeekDefinition, listTenantLoads } from '@/lib/loads/queries';
import { listTenantFuelPurchases } from '@/lib/fuel/queries';
import { createClient } from '@/lib/supabase/server';

export async function handleDashboardSummary(request: Request, apiStore: ApiV1Store, now = new Date()): Promise<Response> {
    const auth = await guardApiRequest(request, apiStore, 'loads:read', now);
    if (!auth.ok) {
        return auth.response;
    }
    const url = new URL(request.url);
    const period = parseDashboardSummaryPeriod(url.searchParams.get('period'));
    const tenantId = auth.tenantId;

    const [loadsListed, weekDefinition, timeZone, fuelPurchases, truckSetup] = await Promise.all([
        listTenantLoads(tenantId),
        getTenantWeekDefinition(tenantId),
        getTenantTimezone(tenantId),
        listTenantFuelPurchases(tenantId),
        readTruckUnit(tenantId),
    ]);

    if (loadsListed.error) {
        return completeGuarded(request, apiStore, auth, apiError(503, 'unavailable', loadsListed.error), now);
    }

    const fleetTruckCount = truckSetup ? 1 : 0;
    const body = buildDashboardSummaryPayload({
        loads: loadsListed.loads,
        fuelPurchases,
        fleetTruckCount,
        truckUnitLabel: truckSetup,
        period,
        now,
        weekDefinition,
        timeZone,
    });

    return completeGuarded(request, apiStore, auth, Response.json({ data: body }), now);
}

async function readTruckUnit(tenantId: string): Promise<string | null> {
    try {
        const supabase = createClient();
        const { data } = await supabase.from('tenant_truck_setup').select('truck_unit_number').eq('tenant_id', tenantId).maybeSingle();
        const label = (data as { truck_unit_number?: string | null } | null)?.truck_unit_number?.trim();
        return label || null;
    } catch {
        return null;
    }
}