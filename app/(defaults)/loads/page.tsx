import DispatchBoard from '@/components/loads/dispatch-board';
import LoadsHeader from '@/components/loads/loads-header';
import { getTranslation } from '@/i18n';
import { requireAccess } from '@/lib/auth/session';
import { DEFAULT_WEEK_DEFINITION } from '@/lib/account/week-definition';
import { getTenantWeekDefinition, listTenantLoads } from '@/lib/loads/queries';
import { Metadata } from 'next';
import Link from 'next/link';
import React from 'react';

export const metadata: Metadata = {
    title: 'Dispatch',
};

export const dynamic = 'force-dynamic';

const LoadsPage = async () => {
    const { t } = getTranslation();
    const access = await requireAccess('/loads');
    const listed = access.tenant ? await listTenantLoads(access.tenant.id) : { loads: [], error: null };
    const weekDefinition = access.tenant ? await getTenantWeekDefinition(access.tenant.id) : null;

    return (
        <div>
            <LoadsHeader
                title="Dispatch"
                description={t('loads_description')}
                action={
                    <Link href="/loads/import" className="btn btn-primary shrink-0">
                        + New Load
                    </Link>
                }
            />
            {access.tenant ? (
                listed.error ? (
                    <div className="panel">
                        <p className="text-sm text-white-dark">{listed.error}</p>
                    </div>
                ) : (
                    <DispatchBoard
                        loads={listed.loads}
                        tenantId={access.tenant.id}
                        userId={access.user.id}
                        weekDefinition={weekDefinition ?? DEFAULT_WEEK_DEFINITION}
                        canDeleteLoads={access.role === 'tenant_owner' || access.role === 'platform_super_admin'}
                    />
                )
            ) : (
                <div className="panel">
                    <h2 className="text-lg font-semibold text-black dark:text-white-light">No active carrier tenant</h2>
                    <p className="mt-2 text-white-dark">Loads are stored on a carrier tenant. This account does not have an active membership, so nothing is listed here.</p>
                </div>
            )}
        </div>
    );
};

export default LoadsPage;
