import type { AppRole } from '@/lib/auth/access';
import { formatInboundEmailAddress } from '@/lib/mailgun/recipient';

export const RATE_CONFIRMATION_FORWARDING_PURPOSE = 'rate_confirmations' as const;

/** Matches `tenant_inbound_addresses` SELECT RLS (owners, dispatchers, platform admins). */
export function canSeeRateConfirmationForwarding(role: AppRole): boolean {
    return role === 'tenant_owner' || role === 'dispatcher' || role === 'platform_super_admin';
}

export function rateConfirmationForwardingEmailFromToken(token: string | null | undefined): string | null {
    if (!token || !token.trim()) {
        return null;
    }
    return formatInboundEmailAddress(token.trim().toLowerCase());
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
    if (typeof document === 'undefined') {
        return false;
    }
    try {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return true;
        }
    } catch {
        // fall through to execCommand
    }
    try {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(textarea);
        return ok;
    } catch {
        return false;
    }
}