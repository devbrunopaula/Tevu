import { ChatRouteSkeleton } from '@/components/layouts/route-skeletons';
import { chatViewerFromSession } from '@/lib/chat/view';
import { requireAccess } from '@/lib/auth/session';
import type { Metadata } from 'next';
import dynamic from 'next/dynamic';
import { Suspense } from 'react';

export const metadata: Metadata = {
    title: 'Chat',
};

const ComponentsAppsChat = dynamic(() => import('@/components/apps/chat/components-apps-chat'), {
    ssr: false,
    loading: () => <ChatRouteSkeleton />,
});

const ChatPage = async () => {
    const access = await requireAccess('/apps/chat');
    const initialViewer = chatViewerFromSession(access.user, access.account);

    return (
        <Suspense fallback={null}>
            <ComponentsAppsChat initialViewer={initialViewer} />
        </Suspense>
    );
};

export default ChatPage;