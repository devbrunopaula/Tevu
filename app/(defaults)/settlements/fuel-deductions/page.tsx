import { FuelDeductionsBoard } from '@/components/settlements/fuel-deductions-board';
import { requireAccess } from '@/lib/auth/session';
import { canManageSettlements } from '@/lib/settlements/access';
import { listFuelStops } from '@/lib/settlements/queries';
import { redirect } from 'next/navigation';
import React from 'react';

export const dynamic = 'force-dynamic';

export default async function SettlementsFuelDeductionsPage() {
    const access = await requireAccess('/settlements');
    if (!canManageSettlements(access.role)) {
        redirect('/settlements');
    }
    const stops = access.tenant ? await listFuelStops(access.tenant.id) : [];
    return <FuelDeductionsBoard stops={stops} />;
}
