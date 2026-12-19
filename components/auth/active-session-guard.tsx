'use client';

import { OTHER_DEVICE_REASON, otherDeviceSignInLocation } from '@/lib/auth/active-session';
import { isManualSignOutInProgress } from '@/lib/auth/manual-signout-client';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

const CHECK_INTERVAL_MS = 15_000;

async function probeActiveSession(): Promise<boolean> {
    let response: Response;
    try {
        response = await fetch('/api/auth/session', { method: 'GET', cache: 'no-store' });
    } catch {
        return false;
    }

    if (response.redirected && response.url.includes(OTHER_DEVICE_REASON)) {
        return true;
    }

    if (response.status === 401) {
        try {
            const body = (await response.json()) as { error?: string };
            return body.error === OTHER_DEVICE_REASON;
        } catch {
            return false;
        }
    }

    return false;
}

function redirectOtherDevice() {
    window.location.replace(otherDeviceSignInLocation());
}

/**
 * Detects when this browser was displaced by a newer sign-in and hard-redirects
 * out of cached client routes.
 */
export default function ActiveSessionGuard() {
    const pathname = usePathname();
    const pending = useRef(false);

    useEffect(() => {
        const run = async () => {
            if (pending.current || document.visibilityState === 'hidden' || isManualSignOutInProgress()) {
                return;
            }
            pending.current = true;
            try {
                if (await probeActiveSession() && !isManualSignOutInProgress()) {
                    redirectOtherDevice();
                }
            } finally {
                pending.current = false;
            }
        };

        void run();

        const onFocus = () => void run();
        const onVisibility = () => {
            if (document.visibilityState === 'visible') {
                void run();
            }
        };

        window.addEventListener('focus', onFocus);
        document.addEventListener('visibilitychange', onVisibility);
        const interval = window.setInterval(() => void run(), CHECK_INTERVAL_MS);

        return () => {
            window.removeEventListener('focus', onFocus);
            document.removeEventListener('visibilitychange', onVisibility);
            window.clearInterval(interval);
        };
    }, [pathname]);

    return null;
}