import PlaceholderPage from '@/components/placeholder-page';
import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
    title: 'Dashboard',
};

const kpis = [
    {
        title: 'Active Loads',
        detail: 'Open loads will appear here once dispatch data is connected.',
    },
    {
        title: 'Weekly Net Revenue',
        detail: 'Settlement totals will appear here. No revenue is shown yet.',
    },
    {
        title: 'Fuel MPG',
        detail: 'Fuel economy will appear here once fuel entries exist.',
    },
    {
        title: 'Upcoming Maintenance',
        detail: 'Due services will appear here once compliance records exist.',
    },
];

const Dashboard = async () => {
    await requireAccess('/');

    return (
        <PlaceholderPage
            eyebrow="Placeholder"
            title="Dashboard"
            description="Independent multi-tenant TMS built for owner-operators and BCOs. These cards are an empty state — there are no live figures on this screen."
        >
            <div className="mb-6 rounded-md border border-dashed border-primary/40 bg-primary/5 px-4 py-3 text-sm text-primary">Empty state. Values below are not business data.</div>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">
                {kpis.map((kpi) => (
                    <div key={kpi.title} className="panel">
                        <h2 className="text-sm font-semibold text-white-dark">{kpi.title}</h2>
                        <p className="mt-3 text-3xl font-semibold text-black dark:text-white-light" aria-label="No value yet">
                            —
                        </p>
                        <p className="mt-3 text-xs text-white-dark">{kpi.detail}</p>
                    </div>
                ))}
            </div>
        </PlaceholderPage>
    );
};

export default Dashboard;
