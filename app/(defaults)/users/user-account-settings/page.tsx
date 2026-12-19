import ComponentsUsersAccountSettingsTabs from '@/components/users/account-settings/components-users-account-settings-tabs';
import { loadAccountProfile } from '@/lib/account/load-profile';
import { profileTabFromQuery, wantsGeneralEdit } from '@/lib/account/profile-card';
import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';
import Link from 'next/link';
import React from 'react';

export const metadata: Metadata = {
    title: 'Account Setting',
};

const UserAccountSettings = async ({ searchParams }: { searchParams: { tab?: string | string[]; edit?: string | string[] } }) => {
    const access = await requireAccess('/users/user-account-settings');
    const profile = await loadAccountProfile(access.user.id, {
        name: access.account.name,
        email: access.account.email,
        theme: access.theme,
        avatarUrl: access.account.avatarUrl,
        hideLeftNav: access.hideLeftNav,
        language: access.language,
    });
    const tab = profileTabFromQuery(searchParams?.tab);

    return (
        <div>
            <ul className="flex space-x-2 rtl:space-x-reverse">
                <li>
                    <Link href="/users/profile" className="text-primary hover:underline">
                        Users
                    </Link>
                </li>
                <li className="before:content-['/'] ltr:before:mr-2 rtl:before:ml-2">
                    <span>Account Settings</span>
                </li>
            </ul>
            <ComponentsUsersAccountSettingsTabs
                account={access.account}
                profile={profile}
                title="Settings"
                initialTab={tab ?? 'home'}
                initialEditing={!tab || wantsGeneralEdit(searchParams?.edit)}
            />
        </div>
    );
};

export default UserAccountSettings;
