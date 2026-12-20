import { SettingsPageIntro } from '@/components/settings/settings-page-intro';
import { requireAccess } from '@/lib/auth/session';
import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Cost Profile',
};

export default async function SettingsCostsPage() {
    await requireAccess('/settings/costs');

    return (
        <div className="min-w-0 max-w-full">
            <SettingsPageIntro current="Costs" title="Cost Profile" description="Set your real operating costs so profit tools can use them." />
            <section className="panel">
                <h2 className="text-lg font-semibold text-black dark:text-white-light">Cost profile</h2>
                <p className="mt-2 text-white-dark">Cost profiles are not available yet.</p>
            </section>
        </div>
    );
}
