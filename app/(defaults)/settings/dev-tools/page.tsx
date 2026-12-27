import { DevToolsSettingsCard } from '@/components/settings/dev-tools-settings-card';
import { SettingsPageIntro } from '@/components/settings/settings-page-intro';
import { devToolsEnabledForPage } from '@/lib/dev-tools/api';
import { canUseDevToolsRole } from '@/lib/dev-tools/env';
import { requireAccess } from '@/lib/auth/session';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Dev Tools',
};

export default async function SettingsDevToolsPage() {
    if (!devToolsEnabledForPage()) {
        notFound();
    }

    const access = await requireAccess('/settings/dev-tools');
    if (!canUseDevToolsRole(access.role)) {
        notFound();
    }

    return (
        <div className="min-w-0 max-w-full">
            <SettingsPageIntro
                current="Dev Tools"
                title="Dev Tools"
                description="Development-only demo data controls. This page is hidden in production."
            />
            {access.tenant ? (
                <DevToolsSettingsCard tenantId={access.tenant.id} />
            ) : (
                <section className="panel">
                    <h2 className="text-lg font-semibold text-black dark:text-white-light">Dev Tools</h2>
                    <p className="mt-2 text-sm text-white-dark">Open a company workspace before seeding demo data.</p>
                </section>
            )}
        </div>
    );
}