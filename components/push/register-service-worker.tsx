'use client';

import { useEffect } from 'react';

export function RegisterServiceWorker() {
    useEffect(() => {
        if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
            return;
        }
        const onMessage = (event: MessageEvent) => {
            const data = event.data as { type?: string; url?: string } | null;
            if (!data || data.type !== 'tevu-push-navigate' || typeof data.url !== 'string') {
                return;
            }
            if (!data.url.startsWith('/') || data.url.startsWith('//')) {
                return;
            }
            window.location.assign(data.url);
        };
        navigator.serviceWorker.addEventListener('message', onMessage);
        navigator.serviceWorker.register('/sw.js').catch(() => {
            // The signed-in app still works when this browser refuses the worker.
        });
        return () => {
            navigator.serviceWorker.removeEventListener('message', onMessage);
        };
    }, []);
    return null;
}
