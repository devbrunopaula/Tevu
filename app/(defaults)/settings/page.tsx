import PlaceholderPage from '@/components/placeholder-page';
import { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
    title: 'Account & Team Settings',
};

const SettingsPage = () => {
    return (
        <PlaceholderPage
            eyebrow="Placeholder"
            title="Account & Team Settings"
            description="Account and team preferences for this workspace. Sign-in is not connected yet, so these sections stay empty."
        >
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="panel">
                    <h2 className="text-lg font-semibold">Account</h2>
                    <p className="mt-2 text-white-dark">Profile details will appear here after authentication is connected. No account is loaded.</p>
                </div>
                <div className="panel">
                    <h2 className="text-lg font-semibold">Team</h2>
                    <p className="mt-2 text-white-dark">Workspace members will appear here. No team roster is stored on this page.</p>
                </div>
            </div>
        </PlaceholderPage>
    );
};

export default SettingsPage;
