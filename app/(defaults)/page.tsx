import ComponentsDashboardAnalytics from '@/components/dashboard/components-dashboard-analytics';
import { DashboardTruckShareNudge } from '@/components/dashboard/dashboard-truck-share';
import { requireAccess } from '@/lib/auth/session';
import { loadTenantSubscription } from '@/lib/billing/load-subscription';
import { getTranslation } from '@/i18n';
import { Metadata } from 'next';
import React from 'react';

export async function generateMetadata(): Promise<Metadata> {
    const { t } = getTranslation();
    return { title: t('dashboard') };
}

const Dashboard = async () => {
    const access = await requireAccess('/');
    const subscription = access.tenant ? await loadTenantSubscription(access.tenant.id) : null;

    return (
        <>
            {access.tenant && access.role === 'tenant_owner' ? (
                <DashboardTruckShareNudge tenantId={access.tenant.id} subscriptionStatus={subscription?.status ?? null} />
            ) : null}
            <ComponentsDashboardAnalytics showBreadcrumb={false} />
        </>
    );
};

export default Dashboard;
