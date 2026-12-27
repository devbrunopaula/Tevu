import { MyPayView } from '@/components/settlements/my-pay-view';
import { StatementsBoard } from '@/components/settlements/statements-board';
import { requireAccess } from '@/lib/auth/session';
import { canManageSettlements } from '@/lib/settlements/access';
import { listSettlements } from '@/lib/settlements/queries';
import React from 'react';

export const dynamic = 'force-dynamic';

const SettlementsPage = async () => {
    const access = await requireAccess('/settlements');
    const listed = access.tenant ? await listSettlements(access.tenant.id, { role: access.role, userId: access.user.id }) : { settlements: [], error: null };

    if (!canManageSettlements(access.role)) {
        return <MyPayView settlements={listed.settlements} driverName={access.account.name} />;
    }

    return <StatementsBoard settlements={listed.settlements} error={listed.error} hasCarrier={Boolean(access.tenant)} />;
};

export default SettlementsPage;
