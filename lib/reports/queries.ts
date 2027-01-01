import { signedCompanyLogoUrl } from '@/lib/account/company-logo-url';
import { calculateCostProfileMetrics } from '@/lib/cost-profile/calculations';
import { getTenantCostProfile } from '@/lib/cost-profile/queries';
import { listEquipmentBoard } from '@/lib/equipment/queries';
import { listTenantFuelPurchases } from '@/lib/fuel/queries';
import { listTenantLoads } from '@/lib/loads/queries';
import { truckOperatingCostPerMile } from '@/lib/loads/reports';
import { listSettlements } from '@/lib/settlements/queries';
import { createClient } from '@/lib/supabase/server';
import type { AppRole } from '@/lib/auth/access';
import type { ReportSourceBundle, ReportSourceLoad } from '@/lib/reports/types';

export async function loadReportSourceBundle(input: {
    tenantId: string;
    companyName: string;
    role: AppRole;
    userId: string;
}): Promise<ReportSourceBundle> {
    const [listed, settlements, fuel, equipment, costProfile, logoPath] = await Promise.all([
        listTenantLoads(input.tenantId),
        listSettlements(input.tenantId, { role: input.role, userId: input.userId }),
        listTenantFuelPurchases(input.tenantId),
        listEquipmentBoard(input.tenantId),
        getTenantCostProfile(input.tenantId),
        companyLogoPath(input.tenantId),
    ]);
    void logoPath;
    const metrics = calculateCostProfileMetrics(costProfile);
    const loads: ReportSourceLoad[] = listed.loads.map((load) => ({
        id: load.id,
        tenantId: input.tenantId,
        loadNumber: load.loadNumber,
        status: load.status,
        agentCode: load.agentCode,
        driverName: load.driverName,
        originCity: load.originCity,
        originState: load.originState,
        destinationCity: load.destinationCity,
        destinationState: load.destinationState,
        pickupDate: load.pickupDate,
        deliveryDate: load.deliveryDate,
        loadedMiles: load.loadedMiles,
        deadheadMiles: load.deadheadMiles ?? null,
        linehaulCents: load.linehaulCents,
        fscCents: load.fscCents,
        accessorialsCents: load.accessorialsCents,
        bcoGrossCents: load.bcoGrossCents,
        rpm: load.rpm,
        brokerOrAgent: load.brokerOrAgent,
        truckNumber: load.truckNumber,
        trailerNumber: load.trailerNumber,
        referenceNumber: load.referenceNumber,
        customerName: load.customerName,
        shipperName: load.customerName,
    }));

    return {
        tenantId: input.tenantId,
        companyName: input.companyName,
        loads,
        settlements: settlements.settlements.map((row) => ({
            id: row.id,
            tenantId: row.tenantId,
            driverUserId: row.driverUserId,
            driverName: row.driverName,
            truckLabel: row.truckLabel,
            periodStart: row.periodStart,
            periodEnd: row.periodEnd,
            status: row.status,
            grossPayCents: row.grossPayCents,
            additionsCents: row.additionsCents,
            deductionsCents: row.deductionsCents,
            netPayCents: row.netPayCents,
            items: row.items.map((item) => ({
                id: item.id,
                kind: item.kind,
                description: item.description,
                amountCents: item.amountCents,
                included: item.included,
            })),
        })),
        fuel: fuel.map((row) => ({
            id: row.id,
            tenantId: input.tenantId,
            purchasedAt: row.purchasedAt.toISOString(),
            gallons: row.gallons,
            totalCents: row.totalCents,
            fuelType: row.fuelType,
            vehicleExternalId: row.vehicleExternalId ?? null,
        })),
        maintenance: equipment.logs.map((row) => ({
            id: row.id,
            tenantId: row.tenantId,
            serviceDate: row.serviceDate,
            category: row.category,
            title: row.title,
            costCents: row.costCents,
            unitLabel: equipment.units.find((unit) => unit.id === row.unitId)?.unitNumber ?? null,
        })),
        costPerMile: metrics.breakEvenPerMile ?? costProfile.breakEvenPerMile ?? 0,
        driverPayPerMile: costProfile.driverPayPerMile,
        truckCostPerMile: truckOperatingCostPerMile(costProfile),
    };
}

async function companyLogoPath(tenantId: string): Promise<string | null> {
    try {
        const supabase = createClient();
        const { data } = await supabase.from('tenant_truck_setup').select('logo_path').eq('tenant_id', tenantId).maybeSingle();
        return (data as { logo_path?: string | null } | null)?.logo_path ?? null;
    } catch {
        return null;
    }
}

export async function loadCompanyLogoBytes(tenantId: string): Promise<Uint8Array | null> {
    const logoPath = await companyLogoPath(tenantId);
    const signed = await signedCompanyLogoUrl(tenantId, logoPath);
    if (!signed) {
        return null;
    }
    try {
        const response = await fetch(signed);
        if (!response.ok) {
            return null;
        }
        return new Uint8Array(await response.arrayBuffer());
    } catch {
        return null;
    }
}
