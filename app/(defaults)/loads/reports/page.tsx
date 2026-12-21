import { ReportsBoard } from '@/components/loads/reports-board';
import { getTenantCostProfile, getTenantTruckUnitLabel } from '@/lib/cost-profile/queries';
import { requireAccess } from '@/lib/auth/session';
import { serializeFuelPurchases } from '@/lib/fuel/types';
import { listTenantFuelPurchases } from '@/lib/fuel/queries';
import { canSeeLoadsReports } from '@/lib/loads/navigation';
import { listTenantLoads } from '@/lib/loads/queries';
import { COST_PROFILE_DEFAULTS } from '@/lib/cost-profile/defaults';
import { redirect } from 'next/navigation';
import React from 'react';

export const dynamic = 'force-dynamic';

const UNAVAILABLE = 'Load reports are not available yet.';

export default async function LoadsReportsPage() {
    const access = await requireAccess('/loads');
    if (!canSeeLoadsReports(access.role)) {
        redirect('/loads');
    }
    if (!access.tenant) {
        return (
            <ReportsBoard
                loads={[]}
                purchases={[]}
                costProfile={COST_PROFILE_DEFAULTS}
                fallbackTruckUnit={null}
                error={null}
                hasCarrier={false}
                tenantId=""
                userId={access.user.id}
            />
        );
    }

    const [listed, purchases, costProfile, fallbackTruckUnit] = await Promise.all([
        listTenantLoads(access.tenant.id),
        listTenantFuelPurchases(access.tenant.id),
        getTenantCostProfile(access.tenant.id),
        getTenantTruckUnitLabel(access.tenant.id),
    ]);

    return (
        <ReportsBoard
            loads={listed.loads}
            purchases={serializeFuelPurchases(purchases)}
            costProfile={costProfile}
            fallbackTruckUnit={fallbackTruckUnit}
            error={listed.error ? UNAVAILABLE : null}
            hasCarrier
            tenantId={access.tenant.id}
            userId={access.user.id}
        />
    );
}
