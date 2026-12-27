import { SettlementBuilder } from '@/components/settlements/settlement-builder';
import { requireAccess } from '@/lib/auth/session';
import { canManageSettlements } from '@/lib/settlements/access';
import { isUuid } from '@/lib/loads/files';
import { getSettlement, listPayPlans, listSettlementDrivers } from '@/lib/settlements/queries';
import type { PayPlanRecord, SettlementDriverOption } from '@/lib/settlements/types';
import { notFound } from 'next/navigation';
import React from 'react';

export const dynamic = 'force-dynamic';

export default async function SettlementDetailPage({ params, searchParams }: { params: { id: string }; searchParams?: { print?: string } }) {
    const access = await requireAccess('/settlements');
    if (!isUuid(params.id) || !access.tenant) {
        notFound();
    }
    const office = canManageSettlements(access.role);
    const loaded = await getSettlement(access.tenant.id, params.id, { role: access.role, userId: access.user.id });
    if (!loaded.settlement) {
        notFound();
    }
    const settlement = loaded.settlement;
    let drivers: SettlementDriverOption[];
    let plans: PayPlanRecord[];
    if (office) {
        const [listedDrivers, listedPlans] = await Promise.all([listSettlementDrivers(access.tenant.id), listPayPlans(access.tenant.id)]);
        drivers = listedDrivers;
        plans = listedPlans.plans;
    } else {
        drivers = [
            {
                userId: settlement.driverUserId ?? access.user.id,
                name: settlement.driverName,
                role: 'driver',
                driverType: settlement.driverType,
                truckLabel: settlement.truckLabel,
                payPlanId: settlement.payPlanId,
            },
        ];
        plans = [];
    }
    return (
        <SettlementBuilder
            drivers={drivers}
            plans={plans}
            initial={settlement}
            readOnly={!office}
            printMode={searchParams?.print === '1'}
        />
    );
}
