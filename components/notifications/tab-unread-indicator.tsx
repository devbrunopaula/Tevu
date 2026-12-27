'use client';

import { useEffect, useRef, useState } from 'react';
import type { AppRole } from '@/lib/auth/access';
import { canSeeNotificationBell, type NotificationsPayload } from '@/lib/notifications/presentation';
import { attachTopbarNoticesRealtime, loadNotificationFeed } from '@/lib/notifications/realtime';
import {
    adoptPageTitle,
    applyAppBadge,
    arrivalPulseUntil,
    combinedUnreadCount,
    FAVICON_PULSE_MS,
    FAVICON_SIZE,
    nextFaviconStyle,
    nextTitlePhase,
    paintUnreadDot,
    planTabIndicator,
    stripUnreadPrefix,
    tabUnreadChannelName,
    TEVU_FAVICON_SRC,
    TITLE_ALTERNATE_MS,
    unreadDotSpec,
    type BadgeNavigator,
    type FaviconDotStyle,
    type FaviconFrame,
    type IndicatorPlan,
    type TabTitlePhase,
    type UnreadDotContext,
} from '@/lib/notifications/tab-badge';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';

type SavedIcon = { href: string; type: string };
type SyncReason = 'counts' | 'clock' | 'visibility' | 'title';

/**
 * Mirrors the header's envelope and bell unread counts onto the browser tab:
 * a `(n)` title prefix (alternating while the tab is hidden), a pulsing red
 * favicon dot, and the PWA app badge. Renders nothing in the page.
 */
export function TabUnreadIndicator({ role }: { role: AppRole | null }) {
    const showAlerts = canSeeNotificationBell(role);
    const [messageUnread, setMessageUnread] = useState(0);
    const [alertUnread, setAlertUnread] = useState(0);
    const countsRef = useRef({ messageUnread, alertUnread });
    countsRef.current = { messageUnread, alertUnread };
    const syncRef = useRef<(reason: SyncReason) => void>(() => {});

    useEffect(() => {
        let cancelled = false;
        let stopRealtime = () => {};
        if (!showAlerts) {
            setAlertUnread(0);
        }
        const apply = (payload: NotificationsPayload) => {
            if (cancelled) {
                return;
            }
            setMessageUnread(payload.messageUnreadCount);
            setAlertUnread(showAlerts ? payload.alertUnreadCount : 0);
        };
        void loadNotificationFeed()
            .then((feed) => {
                if (cancelled || !feed) {
                    return;
                }
                apply(feed);
                if (!feed.userId) {
                    return;
                }
                stopRealtime = attachTopbarNoticesRealtime({
                    supabase: createBrowserSupabaseClient(),
                    userId: feed.userId,
                    tenantId: feed.tenantId,
                    channelName: tabUnreadChannelName(feed.userId),
                    onPayload: apply,
                });
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
            stopRealtime();
        };
    }, [showAlerts]);

    useEffect(() => {
        if (typeof document === 'undefined') {
            return;
        }

        let stopped = false;
        let phase: TabTitlePhase = 'page';
        let faviconStyle: FaviconDotStyle = 'solid';
        let arrivalUntil = 0;
        let seenUnread = 0;
        let baseTitle = stripUnreadPrefix(document.title);
        let appliedTitle = document.title;
        let writingTitle = false;
        let appliedBadge = -1;
        let drawnFrame: FaviconFrame | null = null;
        let lastIconUrl = '';
        let imageReady = false;
        let titleTimer: number | null = null;
        let faviconTimer: number | null = null;
        const originals = new Map<HTMLLinkElement, SavedIcon>();
        const canvas = document.createElement('canvas');
        canvas.width = FAVICON_SIZE;
        canvas.height = FAVICON_SIZE;
        const image = new Image();

        const stopTitleTimer = () => {
            if (titleTimer === null) {
                return;
            }
            window.clearInterval(titleTimer);
            titleTimer = null;
        };

        const stopFaviconTimer = () => {
            if (faviconTimer === null) {
                return;
            }
            window.clearInterval(faviconTimer);
            faviconTimer = null;
        };

        const iconLinks = () =>
            Array.from(document.head.querySelectorAll<HTMLLinkElement>('link[rel]')).filter((el) => {
                const rel = (el.getAttribute('rel') || '').toLowerCase();
                return rel === 'icon' || rel === 'shortcut icon';
            });

        const restoreIcons = () => {
            originals.forEach((saved, el) => {
                if (!el.isConnected) {
                    return;
                }
                el.type = saved.type;
                el.href = saved.href;
            });
            lastIconUrl = '';
            drawnFrame = null;
        };

        const drawFavicon = (frame: FaviconFrame) => {
            if (frame === drawnFrame && (frame === 'original' || lastIconUrl)) {
                return;
            }
            if (frame === 'original') {
                restoreIcons();
                drawnFrame = 'original';
                return;
            }
            if (!imageReady || image.naturalWidth === 0) {
                return;
            }
            const ctx = canvas.getContext('2d');
            if (!ctx) {
                return;
            }
            ctx.clearRect(0, 0, FAVICON_SIZE, FAVICON_SIZE);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(image, 0, 0, FAVICON_SIZE, FAVICON_SIZE);
            paintUnreadDot(ctx as unknown as UnreadDotContext, unreadDotSpec(FAVICON_SIZE, frame));
            let url = '';
            try {
                url = canvas.toDataURL('image/png');
            } catch {
                return;
            }
            const links = iconLinks();
            for (const el of links) {
                if (originals.has(el)) {
                    continue;
                }
                if ((lastIconUrl && el.href === lastIconUrl) || el.href.startsWith('data:')) {
                    continue;
                }
                originals.set(el, { href: el.href, type: el.type });
            }
            if (!url || links.length === 0) {
                return;
            }
            drawnFrame = frame;
            if (url === lastIconUrl) {
                return;
            }
            lastIconUrl = url;
            for (const el of links) {
                el.type = 'image/png';
                el.href = url;
            }
        };

        const alignTimers = (plan: IndicatorPlan) => {
            if (plan.alternateTitle) {
                if (titleTimer === null) {
                    titleTimer = window.setInterval(() => {
                        phase = nextTitlePhase(phase);
                        syncPresentation('clock');
                    }, TITLE_ALTERNATE_MS);
                }
            } else {
                stopTitleTimer();
            }
            if (plan.pulseFavicon) {
                if (faviconTimer === null) {
                    faviconTimer = window.setInterval(() => {
                        faviconStyle = nextFaviconStyle(faviconStyle);
                        syncPresentation('clock');
                    }, FAVICON_PULSE_MS);
                }
            } else {
                stopFaviconTimer();
                faviconStyle = 'solid';
            }
        };

        const syncPresentation = (reason: SyncReason) => {
            if (stopped || writingTitle) {
                return;
            }
            const current = countsRef.current;
            const total = combinedUnreadCount(current.messageUnread, current.alertUnread);
            if (reason === 'counts') {
                if (total > seenUnread) {
                    arrivalUntil = arrivalPulseUntil(Date.now());
                    faviconStyle = 'soft';
                }
                if (total <= 0) {
                    arrivalUntil = 0;
                    phase = 'page';
                    faviconStyle = 'solid';
                }
                seenUnread = total;
            }
            if (reason === 'visibility' && !document.hidden) {
                phase = 'page';
            }
            baseTitle = adoptPageTitle(document.title, appliedTitle, baseTitle);
            const plan = planTabIndicator({
                pageTitle: baseTitle,
                messageUnread: current.messageUnread,
                alertUnread: current.alertUnread,
                hidden: document.hidden,
                phase,
                faviconStyle,
                now: Date.now(),
                arrivalUntil,
            });
            if (document.title !== plan.title) {
                appliedTitle = plan.title;
                writingTitle = true;
                document.title = plan.title;
                writingTitle = false;
            } else {
                appliedTitle = plan.title;
            }
            drawFavicon(plan.faviconStyle);
            if (plan.badgeCount !== appliedBadge) {
                appliedBadge = plan.badgeCount;
                void applyAppBadge(navigator as Navigator & BadgeNavigator, plan.badgeCount);
            }
            alignTimers(plan);
        };

        syncRef.current = syncPresentation;

        const onVisibility = () => {
            syncPresentation('visibility');
        };
        document.addEventListener('visibilitychange', onVisibility);

        let observedTitle: Element | null = null;
        const titleObserver = new MutationObserver(() => {
            syncPresentation('title');
        });
        const watchTitle = () => {
            const el = document.querySelector('title');
            if (el === observedTitle) {
                return;
            }
            titleObserver.disconnect();
            observedTitle = el;
            if (el) {
                titleObserver.observe(el, { childList: true, characterData: true, subtree: true });
            }
        };
        const headObserver = new MutationObserver(() => {
            watchTitle();
            syncPresentation('title');
        });
        headObserver.observe(document.head, { childList: true, subtree: true });
        watchTitle();

        image.onload = () => {
            imageReady = true;
            syncPresentation('title');
        };
        image.onerror = () => {
            imageReady = false;
        };
        image.src = TEVU_FAVICON_SRC;
        syncPresentation('counts');

        return () => {
            stopped = true;
            syncRef.current = () => {};
            stopTitleTimer();
            stopFaviconTimer();
            document.removeEventListener('visibilitychange', onVisibility);
            titleObserver.disconnect();
            headObserver.disconnect();
            if (document.title === appliedTitle) {
                document.title = stripUnreadPrefix(baseTitle);
            }
            restoreIcons();
            void applyAppBadge(navigator as Navigator & BadgeNavigator, 0);
        };
    }, []);

    useEffect(() => {
        syncRef.current('counts');
    }, [messageUnread, alertUnread]);

    return null;
}
