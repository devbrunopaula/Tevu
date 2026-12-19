'use client';

import { useIsOnline } from '@/components/presence/online-provider';

type OnlineStatusDotProps = {
    userId: string | null | undefined;
    /** Chat uses the larger Vristo corner dot. Smaller avatars use sm. */
    size?: 'sm' | 'md';
    /** Profile photo editors already occupy the end corner, so the dot sits on the start side. */
    side?: 'end' | 'start';
};

/** Green presence dot. Renders nothing when that user is not in the tenant presence room. */
export default function OnlineStatusDot({ userId, size = 'sm', side = 'end' }: OnlineStatusDotProps) {
    const isOnline = useIsOnline();
    if (!userId || !isOnline(userId)) {
        return null;
    }
    const sideClass = side === 'start' ? 'ltr:left-0 rtl:right-0' : 'ltr:right-0 rtl:left-0';
    const sizeClass = size === 'md' ? 'h-4 w-4' : 'h-3 w-3';
    return (
        <span
            className={`pointer-events-none absolute bottom-0 z-10 rounded-full border-2 border-white bg-success bg-emerald-500 dark:border-[#0e1726] ${sizeClass} ${sideClass}`}
            data-online-user={userId}
            aria-hidden="true"
        />
    );
}
