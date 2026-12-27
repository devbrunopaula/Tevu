import type { AppRole } from '@/lib/auth/access';

/**
 * Customer-facing notification shapes for the top bar.
 * Billing and system alerts use the bell. Private messages use the envelope.
 */

export const NOTIFICATION_TYPES = ['trial_ending', 'plan_upgraded', 'plan_switched', 'trial_started', 'system', 'message'] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const ALERT_TYPES = ['trial_ending', 'plan_upgraded', 'plan_switched', 'trial_started', 'system'] as const;

export type AlertType = (typeof ALERT_TYPES)[number];

export const BILLING_ALERT_TYPES = ['trial_ending', 'plan_upgraded', 'plan_switched', 'trial_started'] as const;

export type BillingAlertType = (typeof BILLING_ALERT_TYPES)[number];

export const SUBSCRIPTION_HREF = '/users/profile?tab=subscription';

export const TRIAL_ENDING_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export type TopbarNotification = {
    id: string;
    type: NotificationType;
    title: string;
    body: string;
    href: string | null;
    read: boolean;
    createdAt: string;
    senderName: string | null;
    senderAvatarUrl: string | null;
    senderId?: string | null;
    /** Chat message id parsed from dedupe_key. Null for mailbox and alerts. */
    chatMessageId?: string | null;
    /** Mail message id parsed from dedupe_key. Null for chat and alerts. */
    mailMessageId?: string | null;
};

export type NotificationsPayload = {
    alerts: TopbarNotification[];
    alertUnreadCount: number;
    messages: TopbarNotification[];
    messageUnreadCount: number;
};

export const EMPTY_NOTIFICATIONS: NotificationsPayload = {
    alerts: [],
    alertUnreadCount: 0,
    messages: [],
    messageUnreadCount: 0,
};

export function isNotificationsPayload(value: unknown): value is NotificationsPayload {
    if (!value || typeof value !== 'object') {
        return false;
    }
    const record = value as Partial<NotificationsPayload>;
    return Array.isArray(record.alerts) && Array.isArray(record.messages) && typeof record.alertUnreadCount === 'number' && typeof record.messageUnreadCount === 'number';
}

export function isNotificationType(value: unknown): value is NotificationType {
    return typeof value === 'string' && (NOTIFICATION_TYPES as readonly string[]).includes(value);
}

export function isAlertType(type: string): type is AlertType {
    return (ALERT_TYPES as readonly string[]).includes(type);
}

export function isBillingAlertType(type: string): type is BillingAlertType {
    return (BILLING_ALERT_TYPES as readonly string[]).includes(type);
}

/**
 * Trial and plan alerts stay with the tenant owner and a platform super admin.
 * System alerts are separate and are also shown to drivers and dispatchers.
 */
export function canSeeBillingAlerts(role: AppRole | null | undefined): boolean {
    return role === 'tenant_owner' || role === 'platform_super_admin';
}

/**
 * The bell is for owners, platform admins, dispatchers, and drivers.
 * An unassigned account does not receive operational alerts.
 */
export function canSeeNotificationBell(role: AppRole | null | undefined): boolean {
    return role === 'tenant_owner' || role === 'platform_super_admin' || role === 'dispatcher' || role === 'driver';
}

/**
 * The soft green dot pulses only while that menu has unread rows.
 * Zero unread means no dot and no pulse. The count is never drawn on the icon.
 */
export function showPulsingUnreadDot(unreadCount: number): boolean {
    return Number.isFinite(unreadCount) && unreadCount > 0;
}

export function formatNotificationTime(iso: string, now: number): string {
    const then = Date.parse(iso);
    if (Number.isNaN(then)) {
        return '';
    }
    const delta = Math.max(0, now - then);
    if (delta < MINUTE_MS) {
        return 'Just now';
    }
    if (delta < HOUR_MS) {
        const minutes = Math.floor(delta / MINUTE_MS);
        return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
    }
    if (delta < DAY_MS) {
        const hours = Math.floor(delta / HOUR_MS);
        return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
    }
    if (delta < 2 * DAY_MS) {
        return 'Yesterday';
    }
    const days = Math.floor(delta / DAY_MS);
    return days === 1 ? '1 day ago' : `${days} days ago`;
}

export function trialDaysRemaining(trialEndsAt: string, now: number): number {
    const end = Date.parse(trialEndsAt);
    if (Number.isNaN(end)) {
        return 0;
    }
    const remaining = end - now;
    if (remaining <= 0) {
        return 0;
    }
    return Math.ceil(remaining / DAY_MS);
}

export function trialEndingIsDue(status: string | null | undefined, trialEndsAt: string | null | undefined, now: number): boolean {
    if (status !== 'trialing' || !trialEndsAt) {
        return false;
    }
    const end = Date.parse(trialEndsAt);
    if (Number.isNaN(end)) {
        return false;
    }
    return end - now <= TRIAL_ENDING_WINDOW_MS;
}
