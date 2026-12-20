import ComponentsDashboardAnalytics from '@/components/dashboard/components-dashboard-analytics';
import { DashboardFirstVisitSetup } from '@/components/dashboard/dashboard-first-visit-setup';
import { requireAccess } from '@/lib/auth/session';
import { getTranslation } from '@/i18n';
import { Metadata } from 'next';
import React from 'react';

export async function generateMetadata(): Promise<Metadata> {
    const { t } = getTranslation();
    return { title: t('dashboard') };
}

const Dashboard = async () => {
    const access = await requireAccess('/');
    return (
        <>
            {access.tenant && access.role === 'tenant_owner' ? <DashboardFirstVisitSetup tenantId={access.tenant.id} userId={access.user.id} /> : null}
            <ComponentsDashboardAnalytics showBreadcrumb={false} />
        </>
    );
};

export default Dashboard;
