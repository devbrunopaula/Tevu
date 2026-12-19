import ComponentsUsersAccountSettingsTabs from '@/components/users/account-settings/components-users-account-settings-tabs';
import { canSeePaymentDetails } from '@/lib/account/settings';
import { loadAccountProfile } from '@/lib/account/load-profile';
import { wantsGeneralEdit } from '@/lib/account/profile-card';
import { billingReturnNotice, firstQueryValue, resolveAccountSettingsTab } from '@/lib/billing/subscription';
import { loadTenantSubscription } from '@/lib/billing/load-subscription';
import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';
import Link from 'next/link';
import React from 'react';

export const metadata: Metadata = {
    title: 'Account Setting',
};

const UserAccountSettings = async ({
    searchParams,
}: {
    searchParams: { tab?: string | string[]; edit?: string | string[]; billing?: string | string[]; checkout?: string | string[] };
}) => {
    const access = await requireAccess('/users/user-account-settings');
    const canManageBilling = canSeePaymentDetails(access.account.role);
    const tab = firstQueryValue(searchParams.tab);
    const [profile, subscription] = await Promise.all([
        loadAccountProfile(access.user.id, {
            name: access.account.name,
            email: access.account.email,
            theme: access.theme,
            avatarUrl: access.account.avatarUrl,
            hideLeftNav: access.hideLeftNav,
            language: access.language,
        }),
        canManageBilling ? loadTenantSubscription(access.tenant?.id ?? null) : Promise.resolve(undefined),
    ]);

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
                initialTab={resolveAccountSettingsTab(tab, access.account.role)}
                initialEditing={!tab || wantsGeneralEdit(searchParams?.edit)}
                subscription={subscription}
                billingNotice={canManageBilling ? billingReturnNotice(firstQueryValue(searchParams.billing), firstQueryValue(searchParams.checkout)) : null}
            />
        </div>
    );
};

export default UserAccountSettings;
