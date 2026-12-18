import PlaceholderPage from '@/components/placeholder-page';
import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
    title: 'Fuel & IFTA',
};

const FuelPage = async () => {
    await requireAccess('/fuel');

    return (
        <PlaceholderPage
            eyebrow="Placeholder"
            title="Fuel & IFTA"
            description="Fuel purchases and IFTA mileage for an independent carrier. This screen is an empty shell until fuel records are connected."
        >
            <div className="panel">
                <h2 className="text-lg font-semibold">No fuel entries yet</h2>
                <p className="mt-2 text-white-dark">Gallons, jurisdiction miles, and quarterly IFTA summaries will be listed here. No quantities are shown yet.</p>
            </div>
        </PlaceholderPage>
    );
};

export default FuelPage;
