import { SettingsPageIntro } from '@/components/settings/settings-page-intro';
import ComponentsUsersAccountSettingsTabs from '@/components/users/account-settings/components-users-account-settings-tabs';
import { canSeePaymentDetails } from '@/lib/account/settings';
import { loadAccountProfile } from '@/lib/account/load-profile';
import { wantsGeneralEdit } from '@/lib/account/profile-card';
import { billingReturnNotice, firstQueryValue, resolveAccountSettingsTab } from '@/lib/billing/subscription';
import { loadTenantSubscription } from '@/lib/billing/load-subscription';
import { DEFAULT_TENANT_TIMEZONE, resolveTimeZone } from '@/lib/activity/format';
import { requireAccess } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { getTranslation } from '@/i18n';
import { Metadata } from 'next';
import React from 'react';

export async function generateMetadata(): Promise<Metadata> {
    const { t } = getTranslation();
    return { title: t('account_settings') };
}

const AccountSettingsPage = async ({
    searchParams,
}: {
    searchParams: { tab?: string | string[]; edit?: string | string[]; billing?: string | string[]; checkout?: string | string[] };
}) => {
    const access = await requireAccess('/settings/account');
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
    let tenantTimeZone = DEFAULT_TENANT_TIMEZONE;
    if (access.tenant?.id) {
        const { data } = await createClient().from('tenants').select('timezone').eq('id', access.tenant.id).maybeSingle();
        tenantTimeZone = resolveTimeZone((data as { timezone?: string | null } | null)?.timezone);
    }

    return (
        <div className="min-w-0 max-w-full">
            <SettingsPageIntro current="Account" />
            <ComponentsUsersAccountSettingsTabs
                account={access.account}
                profile={profile}
                tenantId={access.tenant?.id ?? null}
                tenantName={access.tenant?.name ?? null}
                tenantTimeZone={tenantTimeZone}
                initialTab={resolveAccountSettingsTab(tab, access.account.role)}
                initialEditing={!tab || wantsGeneralEdit(searchParams?.edit)}
                subscription={subscription}
                billingNotice={canManageBilling ? billingReturnNotice(firstQueryValue(searchParams.billing), firstQueryValue(searchParams.checkout)) : null}
            />
        </div>
    );
};

export default AccountSettingsPage;
