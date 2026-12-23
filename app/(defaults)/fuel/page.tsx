import PlaceholderPage from '@/components/placeholder-page';
import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';
import Link from 'next/link';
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
            <div className="panel space-y-4">
                <div className="rounded-md border border-primary/25 bg-primary/5 px-4 py-3">
                    <h2 className="text-base font-semibold text-black dark:text-white-light">Compare direct vs multi-stop mileage</h2>
                    <p className="mt-1 text-sm text-white-dark">Run heavy-truck routes on a saved trip and see state-by-state mileage for quarterly fuel tax reporting.</p>
                    <Link href="/fuel/route-compare" className="btn btn-primary btn-sm mt-3 inline-flex text-white">
                        Open route comparison
                    </Link>
                </div>
                <div>
                    <h2 className="text-lg font-semibold">No fuel entries yet</h2>
                    <p className="mt-2 text-white-dark">Gallons, jurisdiction miles, and quarterly IFTA summaries will be listed here. No quantities are shown yet.</p>
                </div>
            </div>
        </PlaceholderPage>
    );
};

export default FuelPage;
