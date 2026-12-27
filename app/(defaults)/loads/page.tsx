import DispatchBoard from '@/components/loads/dispatch-board';
import { LoadsSectionHeader } from '@/components/loads/loads-section-header';
import { requireAccess } from '@/lib/auth/session';
import { DEFAULT_WEEK_DEFINITION } from '@/lib/account/week-definition';
import { getTenantWeekDefinition, listTenantDraftLoads, listTenantLoads } from '@/lib/loads/queries';
import React from 'react';

export const dynamic = 'force-dynamic';

const LoadsPage = async ({ searchParams }: { searchParams?: { state?: string; mode?: string } }) => {
    const access = await requireAccess('/loads');
    const listed = access.tenant ? await listTenantLoads(access.tenant.id) : { loads: [], error: null };
    const drafts = access.tenant ? await listTenantDraftLoads(access.tenant.id) : { loads: [], error: null };
    const weekDefinition = access.tenant ? await getTenantWeekDefinition(access.tenant.id) : null;

    if (!access.tenant) {
        return (
            <>
            <LoadsSectionHeader title="Loads" actions />
            <div className="panel">
                <h2 className="text-lg font-semibold text-black dark:text-white-light">No active carrier</h2>
                <p className="mt-2 text-white-dark">Loads are stored on a carrier account. This profile does not have an active membership, so nothing is listed here.</p>
            </div>
            </>
        );
    }

    if (listed.error) {
        return (
            <>
            <LoadsSectionHeader title="Loads" actions />
            <div className="panel">
                <p className="text-sm text-white-dark">{listed.error}</p>
            </div>
            </>
        );
    }

    return (
        <>
        <LoadsSectionHeader title="Loads" actions />
        <DispatchBoard
            loads={listed.loads}
            tenantId={access.tenant.id}
            userId={access.user.id}
            weekDefinition={weekDefinition ?? DEFAULT_WEEK_DEFINITION}
            canDeleteLoads={access.role === 'tenant_owner' || access.role === 'platform_super_admin'}
            role={access.role}
            savedDraftCount={drafts.loads.length}
            initialStateFilter={searchParams?.state ?? null}
            initialStateMode={searchParams?.mode === 'delivery' ? 'delivery' : 'pickup'}
        />
        </>
    );
};

export default LoadsPage;