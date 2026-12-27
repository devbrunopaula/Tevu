import { CsvPdfImportSettingsCard } from '@/components/settings/csv-pdf-import-settings-card';
import { SettingsPageIntro } from '@/components/settings/settings-page-intro';
import { RateConfirmationForwardingCard } from '@/components/users/account-settings/rate-confirmation-forwarding-card';
import { requireAccess } from '@/lib/auth/session';
import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Import',
};

export default async function SettingsImportPage() {
    const access = await requireAccess('/settings/import');

    return (
        <div className="min-w-0 max-w-full">
            <SettingsPageIntro
                current="Import"
                title="Import"
                description="Bring load data into Tevu by email forwarding or by uploading settlement and load sheet files."
            />
            <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
                {access.tenant ? (
                    <RateConfirmationForwardingCard tenantId={access.tenant.id} role={access.role} panelClassName="panel h-full" />
                ) : (
                    <section className="panel">
                        <h2 className="text-lg font-semibold text-black dark:text-white-light">Rate Confirmation Email Forwarding</h2>
                        <p className="mt-2 text-sm text-white-dark">Open a company workspace before forwarding rate confirmations.</p>
                    </section>
                )}
                <CsvPdfImportSettingsCard />
            </div>
        </div>
    );
}
