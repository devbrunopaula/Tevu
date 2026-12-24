import { SettlementBuilder } from '@/components/settlements/settlement-builder';
import { requireAccess } from '@/lib/auth/session';
import { canManageSettlements } from '@/lib/settlements/access';
import { listPayPlans, listSettlementDrivers } from '@/lib/settlements/queries';
import { redirect } from 'next/navigation';
import React from 'react';

export const dynamic = 'force-dynamic';

export default async function NewSettlementPage() {
    const access = await requireAccess('/settlements');
    if (!canManageSettlements(access.role)) {
        redirect('/settlements');
    }
    const tenantId = access.tenant?.id ?? null;
    const [drivers, plans] = tenantId ? await Promise.all([listSettlementDrivers(tenantId), listPayPlans(tenantId)]) : [[], { plans: [], error: null }];
    return <SettlementBuilder drivers={drivers} plans={plans.plans} />;
}
