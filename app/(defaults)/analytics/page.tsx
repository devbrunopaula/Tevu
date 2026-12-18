import ComponentsDashboardAnalytics from '@/components/dashboard/components-dashboard-analytics';
import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
    title: 'Analytics',
};

const Analytics = async () => {
    await requireAccess('/analytics');

    return <ComponentsDashboardAnalytics />;
};

export default Analytics;
