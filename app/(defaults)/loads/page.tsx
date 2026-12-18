import PlaceholderPage from '@/components/placeholder-page';
import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
    title: 'Loads',
};

const LoadsPage = async () => {
    await requireAccess('/loads');

    return (
        <PlaceholderPage eyebrow="Placeholder" title="Loads" description="Load planning for an independent carrier. This screen is an empty shell until dispatch records are connected.">
            <div className="panel">
                <h2 className="text-lg font-semibold">No loads yet</h2>
                <p className="mt-2 text-white-dark">Active, delivered, and planned loads will be listed here. Nothing is stored on this page.</p>
            </div>
        </PlaceholderPage>
    );
};

export default LoadsPage;
