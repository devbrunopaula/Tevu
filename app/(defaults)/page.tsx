import ComponentsDashboardAnalytics from '@/components/dashboard/components-dashboard-analytics';
import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
    title: 'Dashboard',
};

const Dashboard = async () => {
    await requireAccess('/');

    return <ComponentsDashboardAnalytics />;
};

export default Dashboard;
