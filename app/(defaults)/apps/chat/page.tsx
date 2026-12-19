import type { Metadata } from 'next';
import dynamic from 'next/dynamic';

export const metadata: Metadata = {
    title: 'Chat',
};

const ComponentsAppsChat = dynamic(() => import('@/components/apps/chat/components-apps-chat'), { ssr: false });

const ChatPage = () => {
    return <ComponentsAppsChat />;
};

export default ChatPage;
