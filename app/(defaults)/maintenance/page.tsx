import PlaceholderPage from '@/components/placeholder-page';
import { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
    title: 'Maintenance & Compliance',
};

const MaintenancePage = () => {
    return (
        <PlaceholderPage
            eyebrow="Placeholder"
            title="Maintenance & Compliance"
            description="Unit service and compliance reminders. This screen is an empty shell until maintenance records are connected."
        >
            <div className="panel">
                <h2 className="text-lg font-semibold">No maintenance items yet</h2>
                <p className="mt-2 text-white-dark">Inspections, due services, and document expirations will be listed here. Nothing is scheduled on this page.</p>
            </div>
        </PlaceholderPage>
    );
};

export default MaintenancePage;
