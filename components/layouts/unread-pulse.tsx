import React from 'react';
import { showPulsingUnreadDot } from '@/lib/notifications/presentation';

type PulseTone = 'success' | 'primary';

/**
 * Flashing dot for a top-bar icon. Nothing is rendered when the count is zero,
 * and the count itself is never drawn.
 * success: green dot on the bell (billing and system alerts).
 * primary: Tevu blue (#4361EE) sitting on the envelope's round circle.
 */
export function UnreadPulse({ unreadCount, tone = 'success' }: { unreadCount: number; tone?: PulseTone }) {
    if (!showPulsingUnreadDot(unreadCount)) {
        return null;
    }
    if (tone === 'primary') {
        return (
            <span className="pointer-events-none absolute left-[13px] top-[1px] flex h-1.5 w-1.5" data-unread-pulse="messages">
                <span className="absolute -inset-1 inline-flex animate-ping rounded-full bg-primary/50 opacity-75" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-primary" />
            </span>
        );
    }
    return (
        <span className="absolute top-0 flex h-3 w-3 ltr:right-0 rtl:left-0" data-unread-pulse="alerts">
            <span className="absolute -top-[3px] inline-flex h-full w-full animate-ping rounded-full bg-success/50 opacity-75 ltr:-left-[3px] rtl:-right-[3px]" />
            <span className="relative inline-flex h-[6px] w-[6px] rounded-full bg-success" />
        </span>
    );
}
