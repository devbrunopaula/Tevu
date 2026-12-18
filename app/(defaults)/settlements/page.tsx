import PlaceholderPage from '@/components/placeholder-page';
import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
    title: 'Settlements',
};

const SettlementsPage = async () => {
    await requireAccess('/settlements');

    return (
        <PlaceholderPage eyebrow="Placeholder" title="Settlements" description="Carrier settlements and pay summaries. This screen is an empty shell until settlement records are connected.">
            <div className="panel">
                <h2 className="text-lg font-semibold">No settlements yet</h2>
                <p className="mt-2 text-white-dark">Weekly pay, deductions, and net amounts will be listed here. No dollar amounts are shown yet.</p>
            </div>
        </PlaceholderPage>
    );
};

export default SettlementsPage;
