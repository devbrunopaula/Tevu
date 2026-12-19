import ComponentsDashboardAnalytics from '@/components/dashboard/components-dashboard-analytics';
import { requireAccess } from '@/lib/auth/session';
import { getTranslation } from '@/i18n';
import { Metadata } from 'next';
import React from 'react';

export async function generateMetadata(): Promise<Metadata> {
    const { t } = getTranslation();
    return { title: t('dashboard') };
}

const Dashboard = async () => {
    await requireAccess('/');

    return <ComponentsDashboardAnalytics showBreadcrumb={false} />;
};

export default Dashboard;
