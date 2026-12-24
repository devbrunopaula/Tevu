import { PayPlansBoard } from '@/components/settlements/pay-plans-board';
import { requireAccess } from '@/lib/auth/session';
import { canManageSettlements } from '@/lib/settlements/access';
import { listPayPlans, listSettlementDrivers } from '@/lib/settlements/queries';
import { redirect } from 'next/navigation';
import React from 'react';

export const dynamic = 'force-dynamic';

export default async function SettlementsPayPlansPage() {
    const access = await requireAccess('/settlements');
    if (!canManageSettlements(access.role)) {
        redirect('/settlements');
    }
    const tenantId = access.tenant?.id ?? '';
    const [plans, drivers] = tenantId ? await Promise.all([listPayPlans(tenantId), listSettlementDrivers(tenantId)]) : [{ plans: [], error: null }, []];
    return <PayPlansBoard plans={plans.plans} drivers={drivers} />;
}
