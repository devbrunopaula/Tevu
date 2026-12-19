import { ChatRouteSkeleton } from '@/components/layouts/route-skeletons';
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

const ChatPage = () => {
    return (
        <Suspense fallback={null}>
            <ComponentsAppsChat />
        </Suspense>
    );
};

export default ChatPage;
