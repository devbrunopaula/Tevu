import RoleBadge from '@/components/auth/role-badge';
import PlaceholderPage from '@/components/placeholder-page';
import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
    title: 'Account & Team Settings',
};

const SettingsPage = async () => {
    const access = await requireAccess('/settings');

    return (
        <PlaceholderPage eyebrow="Workspace" title="Account & Team Settings" description="Account and team preferences for this workspace. Team management stays empty until members are connected.">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="panel">
                    <h2 className="text-lg font-semibold">Account</h2>
                    <p className="mt-3 text-sm font-semibold text-black dark:text-white-light">{access.account.name}</p>
                    <p className="mt-1 text-sm text-white-dark">{access.account.email}</p>
                    <div className="mt-3">
                        <RoleBadge label={access.account.roleLabel} />
                    </div>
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
