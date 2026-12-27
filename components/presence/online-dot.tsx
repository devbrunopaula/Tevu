'use client';

import { useIsOnline } from '@/components/presence/online-provider';

type OnlineStatusDotProps = {
    userId: string | null | undefined;
    /** Chat uses the larger Vristo corner dot. Smaller avatars use sm. */
    size?: 'sm' | 'md';
    /** Profile photo editors already occupy the end corner, so the dot sits on the start side. */
    side?: 'end' | 'start';
};

/** Green while that user has an active session, gray when they are offline. */
export default function OnlineStatusDot({ userId, size = 'sm', side = 'end' }: OnlineStatusDotProps) {
    const isOnline = useIsOnline();
    if (!userId) {
        return null;
    }
    const online = isOnline(userId);
    const sideClass = side === 'start' ? 'ltr:left-0 rtl:right-0' : 'ltr:right-0 rtl:left-0';
    const sizeClass = size === 'md' ? 'h-4 w-4' : 'h-3 w-3';
    const colorClass = online ? 'bg-success bg-emerald-500' : 'bg-gray-400';
    return (
        <span
            className={`pointer-events-none absolute bottom-0 z-10 rounded-full border-2 border-white dark:border-[#0e1726] ${colorClass} ${sizeClass} ${sideClass}`}
            data-online-user={userId}
            data-presence={online ? 'online' : 'offline'}
            aria-hidden="true"
        />
    );
}
