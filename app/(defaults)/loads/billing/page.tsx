import { BillingBoard } from '@/components/loads/billing-board';
import { DEFAULT_WEEK_DEFINITION } from '@/lib/account/week-definition';
import { requireAccess } from '@/lib/auth/session';
import { canSeeLoadsBilling } from '@/lib/loads/navigation';
import { getTenantWeekDefinition, listTenantLoads } from '@/lib/loads/queries';
import { redirect } from 'next/navigation';
import React from 'react';

export const dynamic = 'force-dynamic';

export default async function LoadsBillingPage() {
    const access = await requireAccess('/loads');
    if (!canSeeLoadsBilling(access.role)) {
        redirect('/loads');
    }
    const listed = access.tenant ? await listTenantLoads(access.tenant.id) : { loads: [], error: null };
    const weekDefinition = access.tenant ? await getTenantWeekDefinition(access.tenant.id) : null;

    return (
        <BillingBoard
            loads={listed.loads}
            error={listed.error}
            hasCarrier={Boolean(access.tenant)}
            tenantId={access.tenant?.id ?? ''}
            userId={access.user.id}
            weekDefinition={weekDefinition ?? DEFAULT_WEEK_DEFINITION}
        />
    );
}
