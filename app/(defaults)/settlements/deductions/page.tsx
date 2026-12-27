import { DeductionsBoard } from '@/components/settlements/deductions-board';
import { requireAccess } from '@/lib/auth/session';
import { canManageSettlements } from '@/lib/settlements/access';
import { listDeductionRules, listSettlementDrivers } from '@/lib/settlements/queries';
import { redirect } from 'next/navigation';
import React from 'react';

export const dynamic = 'force-dynamic';

export default async function SettlementsDeductionsPage() {
    const access = await requireAccess('/settlements');
    if (!canManageSettlements(access.role)) {
        redirect('/settlements');
    }
    const tenantId = access.tenant?.id ?? '';
    const [rules, drivers] = tenantId ? await Promise.all([listDeductionRules(tenantId), listSettlementDrivers(tenantId)]) : [{ rules: [], error: null }, []];
    return <DeductionsBoard rules={rules.rules} drivers={drivers} />;
}
