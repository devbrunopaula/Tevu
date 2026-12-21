import { IntegrationsSettings } from '@/components/settings/integrations-settings';
import { SettingsPageIntro } from '@/components/settings/settings-page-intro';
import { requireAccess } from '@/lib/auth/session';
import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Integrations',
};

export default async function SettingsIntegrationsPage() {
    await requireAccess('/settings/integrations');

    return (
        <div className="min-w-0 max-w-full">
            <SettingsPageIntro
                current="Integrations"
                title="Integrations"
                description="Connect third-party services like ELD / telematics, fuel cards, and accounting to bring your data into Tevu automatically."
            />
            <IntegrationsSettings />
        </div>
    );
}
