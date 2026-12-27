'use client';

import AccountAvatar from '@/components/account/account-avatar';
import { useTranslation } from '@/components/i18n/use-translation';
import IconArrowForward from '@/components/icon/icon-arrow-forward';
import IconArrowLeft from '@/components/icon/icon-arrow-left';
import IconBell from '@/components/icon/icon-bell';
import IconBellBing from '@/components/icon/icon-bell-bing';
import IconCaretDown from '@/components/icon/icon-caret-down';
import IconCircleCheck from '@/components/icon/icon-circle-check';
import IconClock from '@/components/icon/icon-clock';
import IconInfoTriangle from '@/components/icon/icon-info-triangle';
import IconMailDot from '@/components/icon/icon-mail-dot';
import IconMessage from '@/components/icon/icon-message';
import IconSettings from '@/components/icon/icon-settings';
import IconX from '@/components/icon/icon-x';
import { UnreadPulse } from '@/components/layouts/unread-pulse';
import type { AppRole } from '@/lib/auth/access';
import {
    canSeeNotificationBell,
    EMPTY_NOTIFICATIONS,
    formatNotificationTime,
    showPulsingUnreadDot,
    SUBSCRIPTION_HREF,
    type NotificationsPayload,
    type TopbarNotification,
} from '@/lib/notifications/presentation';
import { envelopeNoticeHref } from '@/lib/notifications/envelope-link';
import { envelopeMessageUsesClientNavigation, shouldDismissTopbarNoticePanel } from '@/lib/notifications/topbar-envelope-panel';
import { attachTopbarNoticesRealtime, loadNotificationFeed } from '@/lib/notifications/realtime';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

const iconButtonClass = 'relative inline-flex shrink-0 items-center justify-center rounded-full bg-white-light/40 p-2 hover:bg-white-light/90 hover:text-primary dark:bg-dark/40 dark:hover:bg-dark/60';

const panelClass =
    'w-full overflow-hidden rounded-xl border border-[#e5e7eb] bg-white text-black shadow-[0px_2px_6px_rgba(14,23,38,0.04),0px_10px_28px_rgba(14,23,38,0.12)] dark:border-white/10 dark:bg-black dark:text-white-dark';

type Channel = 'alerts' | 'messages';

function markLocal(payload: NotificationsPayload, channel: Channel, id?: string): NotificationsPayload {
    const key = channel === 'alerts' ? 'alerts' : 'messages';
    const countKey = channel === 'alerts' ? 'alertUnreadCount' : 'messageUnreadCount';
    const next = payload[key].map((item) => {
        if (id && item.id !== id) {
            return item;
        }
        return { ...item, read: true };
    });
    return {
        ...payload,
        [key]: next,
        [countKey]: next.filter((item) => !item.read).length,
    };
}

function dismissLocal(payload: NotificationsPayload, id: string): NotificationsPayload {
    const alerts = payload.alerts.filter((item) => item.id !== id);
    const messages = payload.messages.filter((item) => item.id !== id);
    return {
        ...payload,
        alerts,
        alertUnreadCount: alerts.filter((item) => !item.read).length,
        messages,
        messageUnreadCount: messages.filter((item) => !item.read).length,
    };
}

function dismissAllAlertsLocal(payload: NotificationsPayload): NotificationsPayload {
    return {
        ...payload,
        alerts: [],
        alertUnreadCount: 0,
    };
}

function removeMessageLocal(payload: NotificationsPayload, id: string): NotificationsPayload {
    const messages = payload.messages.filter((item) => item.id !== id);
    return {
        ...payload,
        messages,
        messageUnreadCount: messages.filter((item) => !item.read).length,
    };
}

function dismissAllMessagesLocal(payload: NotificationsPayload): NotificationsPayload {
    return {
        ...payload,
        messages: [],
        messageUnreadCount: 0,
    };
}

async function markReadThenDismiss(id: string, onFailure: () => void) {
    try {
        const readResponse = await fetch('/api/notifications/read', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id }),
        });
        if (!readResponse.ok) {
            onFailure();
            return;
        }
        const dismissResponse = await fetch('/api/notifications/dismiss', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id }),
        });
        if (!dismissResponse.ok) {
            onFailure();
        }
    } catch {
        // The optimistic removal stays until the next load.
    }
}

function AlertIcon({ type }: { type: TopbarNotification['type'] }) {
    if (type === 'trial_ending') {
        return (
            <span className="grid h-9 w-9 shrink-0 place-content-center rounded-full bg-[#fee2e2] text-danger">
                <IconInfoTriangle className="h-[18px] w-[18px]" />
            </span>
        );
    }
    if (type === 'plan_upgraded') {
        return (
            <span className="grid h-9 w-9 shrink-0 place-content-center rounded-full bg-success-light text-success dark:bg-success-dark-light dark:text-success">
                <IconCircleCheck className="h-[18px] w-[18px]" />
            </span>
        );
    }
    if (type === 'plan_switched') {
        return (
            <span className="grid h-9 w-9 shrink-0 place-content-center rounded-full bg-info-light text-info dark:bg-info-dark-light dark:text-info">
                <IconCaretDown className="h-[18px] w-[18px]" />
            </span>
        );
    }
    if (type === 'trial_started') {
        return (
            <span className="grid h-9 w-9 shrink-0 place-content-center rounded-full bg-[#f3f4f6] text-white-dark dark:bg-dark/40">
                <IconClock className="h-[18px] w-[18px]" />
            </span>
        );
    }
    return (
        <span className="grid h-9 w-9 shrink-0 place-content-center rounded-full bg-[#f3f4f6] text-white-dark dark:bg-dark/40">
            <IconSettings className="h-[18px] w-[18px]" />
        </span>
    );
}

function unreadDotClass(type: TopbarNotification['type'], read: boolean): string {
    if (read) {
        return 'bg-transparent';
    }
    if (type === 'trial_ending') {
        return 'bg-danger';
    }
    if (type === 'plan_upgraded' || type === 'plan_switched' || type === 'trial_started' || type === 'system') {
        return 'bg-success';
    }
    return 'bg-transparent';
}

function rowBackground(item: TopbarNotification): string {
    if (item.read) {
        return 'bg-white dark:bg-black';
    }
    if (item.type === 'trial_ending') {
        return 'bg-danger-light dark:bg-danger/10';
    }
    if (item.type === 'plan_upgraded') {
        return 'bg-[#f0fdfa] dark:bg-success/10';
    }
    if (item.type === 'plan_switched') {
        return 'bg-info-light dark:bg-info/10';
    }
    return 'bg-white dark:bg-black';
}

export default function TopbarNotices({ role }: { role: AppRole | null }) {
    const { t } = useTranslation();
    const router = useRouter();
    const showAlerts = canSeeNotificationBell(role);
    const [open, setOpen] = useState<Channel | null>(null);
    const [payload, setPayload] = useState<NotificationsPayload>(EMPTY_NOTIFICATIONS);
    const [subscriber, setSubscriber] = useState<{ userId: string; tenantId: string | null } | null>(null);
    const rootRef = useRef<HTMLDivElement>(null);
    const messagesPanelRef = useRef<HTMLDivElement>(null);
    const alertsPanelRef = useRef<HTMLDivElement>(null);
    const openingMessage = useRef<string | null>(null);
    const now = Date.now();

    useEffect(() => {
        let cancelled = false;
        const load = async () => {
            try {
                const feed = await loadNotificationFeed();
                if (cancelled || !feed) {
                    return;
                }
                setPayload(feed);
                const nextUserId = feed.userId;
                if (!nextUserId) {
                    return;
                }
                const nextTenantId = feed.tenantId;
                setSubscriber((current) => {
                    if (current?.userId === nextUserId && current.tenantId === nextTenantId) {
                        return current;
                    }
                    return { userId: nextUserId, tenantId: nextTenantId };
                });
            } catch {
                // The menus stay empty when the request cannot be read.
            }
        };
        void load();
        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        if (!subscriber) {
            return;
        }
        return attachTopbarNoticesRealtime({
            supabase: createBrowserSupabaseClient(),
            userId: subscriber.userId,
            tenantId: subscriber.tenantId,
            onPayload: (next) => {
                setPayload(next);
            },
        });
    }, [subscriber]);

    useEffect(() => {
        if (!open) {
            return;
        }
        const onPointer = (event: MouseEvent) => {
            const panelRoot = open === 'messages' ? messagesPanelRef.current : alertsPanelRef.current;
            if (shouldDismissTopbarNoticePanel(panelRoot, event.target)) {
                setOpen(null);
            }
        };
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setOpen(null);
            }
        };
        document.addEventListener('mousedown', onPointer);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onPointer);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    const mark = async (channel: Channel, id?: string) => {
        setPayload((current) => markLocal(current, channel, id));
        try {
            const response = await fetch('/api/notifications/read', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(id ? { id } : { all: true, channel }),
            });
            if (!response.ok) {
                const feed = await loadNotificationFeed();
                if (feed) {
                    setPayload(feed);
                }
            }
        } catch {
            // The optimistic read state stays until the next load.
        }
    };

    const dismiss = async (id: string) => {
        setPayload((current) => dismissLocal(current, id));
        try {
            const response = await fetch('/api/notifications/dismiss', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ id }),
            });
            if (!response.ok) {
                const feed = await loadNotificationFeed();
                if (feed) {
                    setPayload(feed);
                }
            }
        } catch {
            // The optimistic removal stays until the next load.
        }
    };

    const readAllAlerts = async () => {
        setPayload((current) => dismissAllAlertsLocal(current));
        try {
            const [readResponse, dismissResponse] = await Promise.all([
                fetch('/api/notifications/read', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ all: true, channel: 'alerts' }),
                }),
                fetch('/api/notifications/dismiss', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ all: true, channel: 'alerts' }),
                }),
            ]);
            if (!readResponse.ok || !dismissResponse.ok) {
                const feed = await loadNotificationFeed();
                if (feed) {
                    setPayload(feed);
                }
            }
        } catch {
            // The optimistic empty list stays until the next load.
        }
    };

    const reloadFeedOnFailure = async () => {
        const feed = await loadNotificationFeed();
        if (feed) {
            setPayload(feed);
        }
    };

    const readAllMessages = async () => {
        setPayload((current) => dismissAllMessagesLocal(current));
        try {
            const [readResponse, dismissResponse] = await Promise.all([
                fetch('/api/notifications/read', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ all: true, channel: 'messages' }),
                }),
                fetch('/api/notifications/dismiss', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ all: true, channel: 'messages' }),
                }),
            ]);
            if (!readResponse.ok || !dismissResponse.ok) {
                await reloadFeedOnFailure();
            }
        } catch {
            // The optimistic empty list stays until the next load.
        }
    };

    const openMessageFromNotice = (item: TopbarNotification) => {
        setPayload((current) => removeMessageLocal(current, item.id));
        void markReadThenDismiss(item.id, () => {
            void reloadFeedOnFailure();
        });
    };

    const openAlert = (item: TopbarNotification) => {
        void dismiss(item.id);
        setOpen(null);
        if (item.href) {
            router.push(item.href);
        }
    };

    const openMessage = (item: TopbarNotification) => {
        if (openingMessage.current === item.id) {
            return;
        }
        openingMessage.current = item.id;
        const href = envelopeNoticeHref(item);
        openMessageFromNotice(item);
        router.push(href, { scroll: false });
        setOpen(null);
    };

    const alertUnread = showAlerts ? payload.alertUnreadCount : 0;
    const messageUnread = payload.messageUnreadCount;

    return (
        <div ref={rootRef} className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <div ref={messagesPanelRef} className="dropdown relative shrink-0">
                <button
                    type="button"
                    className={iconButtonClass}
                    aria-label={t('messages')}
                    aria-expanded={open === 'messages'}
                    data-topbar-item="messages"
                    onClick={() => {
                        openingMessage.current = null;
                        setOpen((current) => (current === 'messages' ? null : 'messages'));
                    }}
                >
                    <span className="relative inline-flex">
                        <IconMailDot />
                        <UnreadPulse unreadCount={messageUnread} tone="primary" />
                    </span>
                </button>
                {open === 'messages' ? (
                    <div className="fixed inset-x-4 top-[4.25rem] z-50 max-h-[min(32rem,calc(100vh-6rem))] overflow-x-hidden overflow-y-auto sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:max-h-[32rem] sm:w-[380px]">
                        <section
                            className={panelClass}
                            data-notification-panel="messages"
                            aria-label={t('messages')}
                            onMouseDown={(event) => event.stopPropagation()}
                        >
                            <header className="flex h-[54px] items-center gap-2 px-4">
                                <h4 className="text-base font-bold text-black dark:text-white-light">{t('messages')}</h4>
                                <span className="flex-1" />
                                {payload.messages.length > 0 ? (
                                    <button type="button" className="text-xs font-semibold text-primary" onClick={() => void readAllMessages()}>
                                        {t('mark_all_read')}
                                    </button>
                                ) : null}
                            </header>
                            <div className="h-px bg-[#ebedf2] dark:bg-white/10" />
                            {payload.messages.length === 0 ? (
                                <div className="grid min-h-[161px] place-items-center px-6 py-6 text-center">
                                    <div>
                                        <div className="mx-auto grid h-12 w-12 place-content-center rounded-full bg-[#f3f4f6] text-white-dark dark:bg-dark/40">
                                            <IconMessage className="h-6 w-6" />
                                        </div>
                                        <p className="mt-2.5 text-sm font-bold text-black dark:text-white-light">{t('caught_up')}</p>
                                        <p className="mt-1 text-[13px] leading-[19px] text-white-dark">{t('messages_empty')}</p>
                                    </div>
                                </div>
                            ) : (
                                <ul className="divide-y divide-[#ebedf2] dark:divide-white/10">
                                    {payload.messages.map((item) => {
                                        const sender = item.senderName || item.title;
                                        const href = envelopeNoticeHref(item);
                                        return (
                                            <li key={item.id} className={item.read ? 'bg-white dark:bg-black' : 'bg-[#f0fdfa] dark:bg-success/10'}>
                                                <div className="relative">
                                                    <Link
                                                        href={href}
                                                        data-envelope-href={href}
                                                        className="flex w-full min-w-0 cursor-pointer items-start gap-3 px-4 py-3.5 pr-11 text-left"
                                                        onClick={(event) => {
                                                            if (!envelopeMessageUsesClientNavigation(event)) {
                                                                openMessageFromNotice(item);
                                                                setOpen(null);
                                                                return;
                                                            }
                                                            event.preventDefault();
                                                            openMessage(item);
                                                        }}
                                                    >
                                                        <span className="relative shrink-0">
                                                            <AccountAvatar name={sender} src={item.senderAvatarUrl} userId={item.senderId} className="h-9 w-9 rounded-full text-xs" />
                                                            {item.read ? null : <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-primary" />}
                                                        </span>
                                                        <span className="min-w-0 flex-1">
                                                            <span className="block truncate text-sm font-bold text-black dark:text-white-light">{sender}</span>
                                                            <span className="mt-1 block text-[13px] leading-[19px] text-dark dark:text-white-dark">{item.body}</span>
                                                            <span className="mt-1.5 block text-xs font-semibold text-white-dark">{formatNotificationTime(item.createdAt, now)}</span>
                                                        </span>
                                                    </Link>
                                                    <button
                                                        type="button"
                                                        aria-label={t('dismiss_message')}
                                                        className="absolute right-3 top-3.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white-dark opacity-60 transition hover:bg-white-light/80 hover:text-primary hover:opacity-100 dark:hover:bg-dark/60"
                                                        onClick={(event) => {
                                                            event.stopPropagation();
                                                            event.preventDefault();
                                                            void dismiss(item.id);
                                                        }}
                                                    >
                                                        <IconX className="h-4 w-4" />
                                                    </button>
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                            <div className="mt-5 border-t border-white-light text-center dark:border-white/10">
                                <Link href="/apps/mailbox" className="group flex !h-[48px] w-full items-center justify-center p-4 font-semibold text-primary dark:text-gray-400">
                                    <span className="uppercase group-hover:underline ltr:mr-1 rtl:ml-1">{t('view_all_activities')}</span>
                                    <IconArrowLeft className="transition duration-300 group-hover:translate-x-1 ltr:ml-1 rtl:mr-1" />
                                </Link>
                            </div>
                        </section>
                    </div>
                ) : null}
            </div>
            {showAlerts ? (
                <div ref={alertsPanelRef} className="dropdown relative shrink-0">
                    <button
                        type="button"
                        className={iconButtonClass}
                        aria-label={t('notifications')}
                        aria-expanded={open === 'alerts'}
                        data-topbar-item="alerts"
                        onClick={() => setOpen((current) => (current === 'alerts' ? null : 'alerts'))}
                    >
                        <IconBellBing />
                        <UnreadPulse unreadCount={alertUnread} />
                    </button>
                    {open === 'alerts' ? (
                        <div className="fixed inset-x-4 top-[4.25rem] z-50 max-h-[min(32rem,calc(100vh-6rem))] overflow-x-hidden overflow-y-auto sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:max-h-[32rem] sm:w-[380px]">
                            <section
                                className={panelClass}
                                data-notification-panel="alerts"
                                aria-label={t('notifications')}
                                onMouseDown={(event) => event.stopPropagation()}
                            >
                                <header className="flex h-[54px] items-center gap-2 px-4">
                                    <h4 className="text-base font-bold text-black dark:text-white-light">{t('notifications')}</h4>
                                    <span className="flex-1" />
                                    {showPulsingUnreadDot(alertUnread) ? (
                                        <button type="button" className="text-xs font-semibold text-primary" onClick={() => void mark('alerts')}>
                                            {t('mark_all_read')}
                                        </button>
                                    ) : null}
                                </header>
                                <div className="h-px bg-[#ebedf2] dark:bg-white/10" />
                                {payload.alerts.length === 0 ? (
                                    <div className="grid min-h-[161px] place-items-center px-6 py-6 text-center">
                                        <div>
                                            <div className="relative mx-auto grid h-12 w-12 place-content-center rounded-full bg-success-light text-success dark:bg-success-dark-light dark:text-success">
                                                <IconBell className="h-6 w-6" />
                                                <span className="absolute -right-0.5 -top-0.5 grid h-4 w-4 place-content-center rounded-full bg-success text-white">
                                                    <IconCircleCheck className="h-3 w-3" />
                                                </span>
                                            </div>
                                            <p className="mt-2.5 text-sm font-bold text-black dark:text-white-light">{t('caught_up')}</p>
                                            <p className="mt-1 text-[13px] leading-[19px] text-white-dark">{t('alerts_empty')}</p>
                                        </div>
                                    </div>
                                ) : (
                                    <ul className="divide-y divide-[#ebedf2] dark:divide-white/10">
                                        {payload.alerts.map((item) => (
                                            <li key={item.id} className={rowBackground(item)}>
                                                <div
                                                    className="relative flex w-full min-w-0 items-start gap-3 py-3.5 pl-4 pr-11 text-left focus:outline-none"
                                                    onClick={() => openAlert(item)}
                                                    role="button"
                                                    tabIndex={0}
                                                    onKeyDown={(event) => {
                                                        if (event.key === 'Enter' || event.key === ' ') {
                                                            event.preventDefault();
                                                            openAlert(item);
                                                        }
                                                    }}
                                                >
                                                    <span className="flex h-9 w-2 shrink-0 items-center" aria-hidden="true">
                                                        <span className={`h-2 w-2 rounded-full ${unreadDotClass(item.type, item.read)}`} />
                                                    </span>
                                                    <AlertIcon type={item.type} />
                                                    <span className="min-w-0 flex-1">
                                                        <span className={`block text-sm ${item.read ? 'font-semibold text-dark dark:text-white-dark' : 'font-bold text-black dark:text-white-light'}`}>
                                                            {item.title}
                                                        </span>
                                                        <span className={`mt-1 block text-[13px] leading-[19px] ${item.read ? 'text-white-dark' : 'text-dark dark:text-white-dark'}`}>{item.body}</span>
                                                        <span className="mt-1.5 flex items-center justify-between gap-3 pt-1.5">
                                                            <span className="text-xs font-semibold text-white-dark">{formatNotificationTime(item.createdAt, now)}</span>
                                                            {item.type === 'trial_ending' ? (
                                                                <Link
                                                                    href={item.href || SUBSCRIPTION_HREF}
                                                                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-danger px-3.5 text-[13px] font-bold text-white"
                                                                    onClick={(event) => {
                                                                        event.stopPropagation();
                                                                        void dismiss(item.id);
                                                                    }}
                                                                >
                                                                    {t('upgrade')}
                                                                    <IconArrowForward className="h-3.5 w-3.5" />
                                                                </Link>
                                                            ) : null}
                                                            {item.type === 'plan_upgraded' || item.type === 'plan_switched' ? (
                                                                <Link
                                                                    href={item.href || SUBSCRIPTION_HREF}
                                                                    className="shrink-0 text-xs font-bold text-primary"
                                                                    onClick={(event) => {
                                                                        event.stopPropagation();
                                                                        void dismiss(item.id);
                                                                    }}
                                                                >
                                                                    {t('view_plan')}
                                                                </Link>
                                                            ) : null}
                                                        </span>
                                                    </span>
                                                    <button
                                                        type="button"
                                                        aria-label={t('dismiss_message')}
                                                        className="absolute right-3 top-3.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white-dark opacity-60 transition hover:bg-white-light/80 hover:text-primary hover:opacity-100 dark:hover:bg-dark/60"
                                                        onClick={(event) => {
                                                            event.stopPropagation();
                                                            void dismiss(item.id);
                                                        }}
                                                    >
                                                        <IconX className="h-4 w-4" />
                                                    </button>
                                                </div>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                                {payload.alerts.length > 0 ? (
                                    <div className="p-4">
                                        <button type="button" className="btn btn-primary btn-small block w-full" onClick={() => void readAllAlerts()}>
                                            {t('read_all_notifications')}
                                        </button>
                                    </div>
                                ) : null}
                            </section>
                        </div>
                    ) : null}
                </div>
            ) : null}
        </div>
    );
}
