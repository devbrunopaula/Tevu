import { SettingsPageIntro } from '@/components/settings/settings-page-intro';
import { SecurityTabPanel } from '@/components/users/account-settings/security-tab-panel';
import { requireAccess } from '@/lib/auth/session';
import { getTranslation } from '@/i18n';
import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
    const { t } = getTranslation();
    return { title: t('account_tab_security') };
}

export default async function SettingsSecurityPage() {
    const access = await requireAccess('/settings/security');

    return (
        <div className="min-w-0 max-w-full">
            <SettingsPageIntro current="Security" title="Security" description="Manage your password, passkeys, two-factor authentication, and active session." />
            <SecurityTabPanel email={access.account.email} />
        </div>
    );
}
