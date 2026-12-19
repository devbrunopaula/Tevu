import { MailboxRouteSkeleton } from '@/components/layouts/route-skeletons';
import type { Metadata } from 'next';
import dynamic from 'next/dynamic';
import { Suspense } from 'react';
import 'react-quill/dist/quill.snow.css';
import 'tippy.js/dist/tippy.css';

export const metadata: Metadata = {
    title: 'Mailbox',
};

const ComponentsAppsMailbox = dynamic(() => import('@/components/apps/mailbox/components-apps-mailbox'), {
    ssr: false,
    loading: () => <MailboxRouteSkeleton />,
});

const MailboxPage = () => {
    return (
        <Suspense fallback={<MailboxRouteSkeleton />}>
            <ComponentsAppsMailbox />
        </Suspense>
    );
};

export default MailboxPage;
