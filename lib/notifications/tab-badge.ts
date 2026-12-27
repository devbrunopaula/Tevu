/**
 * Pure tab-title, favicon-dot, and PWA badge decisions.
 * The signed-in indicator applies these to document.title, the favicon, and
 * navigator.setAppBadge. Nothing here touches the DOM.
 */

export const TITLE_ALTERNATE_MS = 1800;
export const FAVICON_PULSE_MS = 1200;
export const FAVICON_ARRIVAL_PULSES = 3;
export const FAVICON_SIZE = 64;

/** High-resolution copy of the tab icon, drawn down to FAVICON_SIZE. */
export const TEVU_FAVICON_SRC = '/brand/tevu-logo/tevu-tab-icon-192.png';

/** Metadata icon restored when a link has no saved href. */
export const TEVU_FAVICON_FALLBACK = '/brand/tevu-logo/tevu-tab-icon-32.png';

export const NEW_MESSAGE_TITLE = 'New message — Tevu';
export const NEW_NOTIFICATION_TITLE = 'New notification — Tevu';

/** Product danger red, with a soft ring of the same hue. */
export const UNREAD_DOT_COLOR = '#e7515a';
export const UNREAD_DOT_SOFT_COLOR = 'rgba(231, 81, 90, 0.45)';
export const UNREAD_DOT_RING_COLOR = '#ffffff';

const UNREAD_PREFIX = /^\([1-9]\d*\) /;

export type TabTitlePhase = 'page' | 'attention';
export type FaviconDotStyle = 'solid' | 'soft';
export type FaviconFrame = FaviconDotStyle | 'original';

export type BadgeNavigator = {
    setAppBadge?: (contents?: number) => void | Promise<void>;
    clearAppBadge?: () => void | Promise<void>;
};

export type UnreadDotSpec = {
    cx: number;
    cy: number;
    radius: number;
    ringWidth: number;
    ringColor: string;
    color: string;
    softRadius: number;
    softWidth: number;
    softColor: string;
    style: FaviconDotStyle;
};

export type UnreadDotContext = {
    beginPath(): void;
    arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void;
    fill(): void;
    stroke(): void;
    fillStyle: string;
    strokeStyle: string;
    lineWidth: number;
};

export type IndicatorPlan = {
    title: string;
    alternateTitle: boolean;
    pulseFavicon: boolean;
    faviconStyle: FaviconFrame;
    badgeCount: number;
};

export function normalizeUnreadCount(value: number): number {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        return 0;
    }
    return Math.floor(value);
}

export function combinedUnreadCount(messageUnread: number, alertUnread: number): number {
    return normalizeUnreadCount(messageUnread) + normalizeUnreadCount(alertUnread);
}

/**
 * Remove leading `(n) ` prefixes we may have written.
 * Stops at anything that is not a positive integer, a space, and the start
 * of the string, so titles like "(draft) Notes" stay intact.
 */
export function stripUnreadPrefix(title: string): string {
    if (typeof title !== 'string') {
        return '';
    }
    let next = title;
    while (UNREAD_PREFIX.test(next)) {
        const stripped = next.replace(UNREAD_PREFIX, '');
        if (stripped === next) {
            break;
        }
        next = stripped;
    }
    return next;
}

export function formatUnreadTabTitle(pageTitle: string, unreadCount: number): string {
    const clean = stripUnreadPrefix(pageTitle);
    const count = normalizeUnreadCount(unreadCount);
    if (count <= 0) {
        return clean;
    }
    return clean ? `(${count}) ${clean}` : `(${count})`;
}

/**
 * Messages win when both menus have unread rows.
 * Bell-only unread uses the notification label.
 */
export function attentionLabel(messageUnread: number, alertUnread: number): string | null {
    if (normalizeUnreadCount(messageUnread) > 0) {
        return NEW_MESSAGE_TITLE;
    }
    if (normalizeUnreadCount(alertUnread) > 0) {
        return NEW_NOTIFICATION_TITLE;
    }
    return null;
}

export function resolveTabTitle(input: { pageTitle: string; messageUnread: number; alertUnread: number; hidden: boolean; phase: TabTitlePhase }): string {
    const total = combinedUnreadCount(input.messageUnread, input.alertUnread);
    const pageTitle = stripUnreadPrefix(input.pageTitle);
    if (total <= 0) {
        return pageTitle;
    }
    if (input.hidden && input.phase === 'attention') {
        const label = attentionLabel(input.messageUnread, input.alertUnread);
        if (label) {
            return formatUnreadTabTitle(label, total);
        }
    }
    return formatUnreadTabTitle(pageTitle, total);
}

/**
 * Keep the real page title when the current document.title is one we wrote.
 * An outside change (route navigation) replaces the base, after prefixes are stripped.
 */
export function adoptPageTitle(currentTitle: string, appliedTitle: string, baseTitle: string): string {
    if (currentTitle === appliedTitle) {
        return baseTitle;
    }
    return stripUnreadPrefix(currentTitle);
}

export function nextTitlePhase(phase: TabTitlePhase): TabTitlePhase {
    return phase === 'page' ? 'attention' : 'page';
}

export function nextFaviconStyle(style: FaviconDotStyle): FaviconDotStyle {
    return style === 'solid' ? 'soft' : 'solid';
}

export function arrivalPulseUntil(now: number, pulses = FAVICON_ARRIVAL_PULSES, interval = FAVICON_PULSE_MS): number {
    const start = Number.isFinite(now) ? now : 0;
    return start + pulses * interval;
}

export function shouldPulseFavicon(input: { unreadCount: number; hidden: boolean; now: number; arrivalUntil: number }): boolean {
    if (normalizeUnreadCount(input.unreadCount) <= 0) {
        return false;
    }
    if (input.hidden) {
        return true;
    }
    return Number.isFinite(input.now) && Number.isFinite(input.arrivalUntil) && input.now < input.arrivalUntil;
}

export function tabUnreadChannelName(userId: string): string {
    return `tab-unread:${userId}`;
}

export function planTabIndicator(input: {
    pageTitle: string;
    messageUnread: number;
    alertUnread: number;
    hidden: boolean;
    phase: TabTitlePhase;
    faviconStyle: FaviconDotStyle;
    now: number;
    arrivalUntil: number;
}): IndicatorPlan {
    const badgeCount = combinedUnreadCount(input.messageUnread, input.alertUnread);
    const title = resolveTabTitle({
        pageTitle: input.pageTitle,
        messageUnread: input.messageUnread,
        alertUnread: input.alertUnread,
        hidden: input.hidden,
        phase: input.hidden && badgeCount > 0 ? input.phase : 'page',
    });
    const pulseFavicon = shouldPulseFavicon({
        unreadCount: badgeCount,
        hidden: input.hidden,
        now: input.now,
        arrivalUntil: input.arrivalUntil,
    });
    let faviconStyle: FaviconFrame = 'original';
    if (badgeCount > 0) {
        faviconStyle = pulseFavicon ? input.faviconStyle : 'solid';
    }
    return {
        title,
        alternateTitle: badgeCount > 0 && input.hidden,
        pulseFavicon,
        faviconStyle,
        badgeCount,
    };
}

/**
 * Center the dot in the top-right, inset enough that the soft ring is not clipped.
 * Solid and soft share a center so the dot does not jump between frames.
 */
export function unreadDotSpec(size: number, style: FaviconDotStyle): UnreadDotSpec {
    const safeSize = Number.isFinite(size) && size >= 16 ? size : FAVICON_SIZE;
    const radius = Math.max(4, Math.round(safeSize * 0.125));
    const ringWidth = Math.max(1, Math.round(safeSize * 0.03125));
    const softWidth = Math.max(2, Math.round(safeSize * 0.04));
    const softRadius = radius + ringWidth + Math.round(safeSize * 0.078125);
    const outer = Math.ceil(softRadius + softWidth / 2);
    const margin = Math.max(1, Math.round(safeSize * 0.03125));
    const cx = clamp(safeSize - margin - outer, outer, safeSize - outer);
    const cy = clamp(margin + outer, outer, safeSize - outer);
    return {
        cx,
        cy,
        radius,
        ringWidth,
        ringColor: UNREAD_DOT_RING_COLOR,
        color: UNREAD_DOT_COLOR,
        softRadius,
        softWidth,
        softColor: UNREAD_DOT_SOFT_COLOR,
        style,
    };
}

export function paintUnreadDot(ctx: UnreadDotContext, spec: UnreadDotSpec): void {
    ctx.beginPath();
    ctx.fillStyle = spec.ringColor;
    ctx.arc(spec.cx, spec.cy, spec.radius + spec.ringWidth, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.fillStyle = spec.color;
    ctx.arc(spec.cx, spec.cy, spec.radius, 0, Math.PI * 2);
    ctx.fill();

    if (spec.style !== 'soft') {
        return;
    }
    ctx.beginPath();
    ctx.strokeStyle = spec.softColor;
    ctx.lineWidth = spec.softWidth;
    ctx.arc(spec.cx, spec.cy, spec.softRadius, 0, Math.PI * 2);
    ctx.stroke();
}

export async function applyAppBadge(nav: BadgeNavigator | null | undefined, unreadCount: number): Promise<'set' | 'clear' | 'skipped'> {
    const count = normalizeUnreadCount(unreadCount);
    try {
        if (count > 0) {
            if (typeof nav?.setAppBadge !== 'function') {
                return 'skipped';
            }
            await nav.setAppBadge(count);
            return 'set';
        }
        if (typeof nav?.clearAppBadge !== 'function') {
            return 'skipped';
        }
        await nav.clearAppBadge();
        return 'clear';
    } catch {
        return 'skipped';
    }
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), max);
}
