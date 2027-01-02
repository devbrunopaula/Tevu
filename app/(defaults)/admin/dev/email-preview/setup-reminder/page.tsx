import { requireAccess } from '@/lib/auth/session';
import {
    renderSetupReminderEmailHtml,
    renderSetupReminderEmailSubject,
} from '@/lib/email/setup-reminder-template';
import { absoluteAppUrl } from '@/lib/email/app-origin';
import { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Setup reminder email preview',
    robots: { index: false, follow: false },
};

const SAMPLE = {
    recipientEmail: 'owner@carrier.test',
    pendingItemLabels: ['Add your company address', 'Turn on notifications'],
    pendingItemKeys: ['company_address', 'notifications'],
    unsubscribeHref: absoluteAppUrl('/api/setup/reminders/unsubscribe?token=preview'),
};

export default async function SetupReminderEmailPreviewPage() {
    await requireAccess('/admin');
    const html = renderSetupReminderEmailHtml(SAMPLE);
    return (
        <div className="min-h-screen bg-[#f1f5f9] p-4">
            <div className="mx-auto max-w-3xl rounded-md border border-white-dark/20 bg-white p-4 dark:bg-black">
                <p className="mb-3 text-sm font-semibold text-primary">Staff preview — {renderSetupReminderEmailSubject()}</p>
                <iframe
                    title="Setup reminder email"
                    srcDoc={html}
                    className="h-[880px] w-full rounded border border-white-dark/20 bg-white"
                    sandbox=""
                />
            </div>
        </div>
    );
}