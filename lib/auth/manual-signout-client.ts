import { MANUAL_SIGNOUT_COOKIE } from '@/lib/auth/active-session';

let manualSignOutInProgress = false;

/** Call before intentional sign-out so session watchdogs ignore stale cookie races. */
export function beginManualSignOut() {
    manualSignOutInProgress = true;
    if (typeof document === 'undefined') {
        return;
    }
    const secure = typeof window !== 'undefined' && window.location.protocol === 'https:';
    const secureFlag = secure ? '; Secure' : '';
    document.cookie = `${MANUAL_SIGNOUT_COOKIE}=1; Path=/; Max-Age=60; SameSite=Lax${secureFlag}`;
}

export function isManualSignOutInProgress(): boolean {
    return manualSignOutInProgress;
}