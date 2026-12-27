import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
    adoptPageTitle,
    applyAppBadge,
    arrivalPulseUntil,
    attentionLabel,
    combinedUnreadCount,
    FAVICON_PULSE_MS,
    FAVICON_SIZE,
    formatUnreadTabTitle,
    NEW_MESSAGE_TITLE,
    NEW_NOTIFICATION_TITLE,
    nextFaviconStyle,
    nextTitlePhase,
    paintUnreadDot,
    planTabIndicator,
    shouldPulseFavicon,
    stripUnreadPrefix,
    tabUnreadChannelName,
    TITLE_ALTERNATE_MS,
    unreadDotSpec,
    UNREAD_DOT_COLOR,
    type UnreadDotContext,
} from '../lib/notifications/tab-badge';

const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8');

test('unread prefixes are stripped once or many times and other titles are left alone', () => {
    assert.equal(stripUnreadPrefix('(2) Tevu — Dashboard'), 'Tevu — Dashboard');
    assert.equal(stripUnreadPrefix('(2) (3) Tevu — Dashboard'), 'Tevu — Dashboard');
    assert.equal(stripUnreadPrefix(`${'(1) '.repeat(12)}Home`), 'Home');
    assert.equal(stripUnreadPrefix('(12) New message — Tevu'), 'New message — Tevu');
    assert.equal(stripUnreadPrefix('Dashboard | Tevu'), 'Dashboard | Tevu');
    assert.equal(stripUnreadPrefix('(draft) Notes'), '(draft) Notes');
    assert.equal(stripUnreadPrefix('Notes (2) open'), 'Notes (2) open');
    assert.equal(stripUnreadPrefix('(0) Notes'), '(0) Notes');
    assert.equal(stripUnreadPrefix('(02) Notes'), '(02) Notes');
    assert.equal(stripUnreadPrefix('(2)Title'), '(2)Title');
    assert.equal(stripUnreadPrefix(''), '');
    assert.equal(stripUnreadPrefix(undefined as unknown as string), '');
});

test('the tab title is prefixed while unread and restored exactly at zero', () => {
    assert.equal(formatUnreadTabTitle('Tevu — Dashboard', 2), '(2) Tevu — Dashboard');
    assert.equal(formatUnreadTabTitle('(8) Dashboard | Tevu', 2), '(2) Dashboard | Tevu');
    assert.equal(formatUnreadTabTitle('(8) Dashboard | Tevu', 0), 'Dashboard | Tevu');
    assert.equal(formatUnreadTabTitle('Tevu — Dashboard', Number.NaN), 'Tevu — Dashboard');
    assert.equal(formatUnreadTabTitle('Tevu — Dashboard', -3), 'Tevu — Dashboard');
    assert.equal(formatUnreadTabTitle('Tevu — Dashboard', 2.8), '(2) Tevu — Dashboard');
    assert.equal(formatUnreadTabTitle('', 4), '(4)');
    assert.equal(combinedUnreadCount(1.2, Number.POSITIVE_INFINITY), 1);
    assert.equal(combinedUnreadCount(-4, 3), 3);
});

test('a hidden tab alternates the page title with the message or notification label', () => {
    assert.equal(TITLE_ALTERNATE_MS, 1800);
    assert.equal(nextTitlePhase('page'), 'attention');
    assert.equal(nextTitlePhase('attention'), 'page');
    assert.equal(attentionLabel(2, 0), NEW_MESSAGE_TITLE);
    assert.equal(attentionLabel(0, 4), NEW_NOTIFICATION_TITLE);
    assert.equal(attentionLabel(1, 4), NEW_MESSAGE_TITLE);
    assert.equal(attentionLabel(0, 0), null);

    const visible = {
        pageTitle: 'Tevu — Dashboard',
        messageUnread: 2,
        alertUnread: 0,
        hidden: false,
        phase: 'attention' as const,
    };
    assert.equal(planTabIndicator({ ...visible, faviconStyle: 'solid', now: 0, arrivalUntil: 0 }).title, '(2) Tevu — Dashboard');

    const hidden = { ...visible, hidden: true, faviconStyle: 'solid' as const, now: 1_000, arrivalUntil: 0 };
    assert.equal(planTabIndicator({ ...hidden, phase: 'page' }).title, '(2) Tevu — Dashboard');
    assert.equal(planTabIndicator({ ...hidden, phase: 'attention' }).title, '(2) New message — Tevu');
    assert.equal(planTabIndicator({ ...hidden, phase: 'attention' }).alternateTitle, true);
    assert.equal(planTabIndicator({ ...hidden, hidden: false, phase: 'attention' }).alternateTitle, false);

    assert.equal(planTabIndicator({ ...hidden, messageUnread: 0, alertUnread: 3, phase: 'attention' }).title, '(3) New notification — Tevu');
    assert.equal(planTabIndicator({ ...hidden, messageUnread: 1, alertUnread: 3, phase: 'attention' }).title, '(4) New message — Tevu');
    assert.equal(planTabIndicator({ ...hidden, messageUnread: 0, alertUnread: 0, phase: 'attention' }).title, 'Tevu — Dashboard');
    assert.equal(planTabIndicator({ ...hidden, pageTitle: '(9) Tevu — Dashboard', messageUnread: 0, alertUnread: 0, phase: 'attention' }).title, 'Tevu — Dashboard');
});

test('route changes replace the base title and our own prefixes do not stick', () => {
    assert.equal(adoptPageTitle('(2) New message — Tevu', '(2) New message — Tevu', 'Tevu — Dashboard'), 'Tevu — Dashboard');
    assert.equal(adoptPageTitle('Loads | Tevu', '(2) Tevu — Dashboard', 'Tevu — Dashboard'), 'Loads | Tevu');
    assert.equal(adoptPageTitle('(9) Loads | Tevu', '(2) Tevu — Dashboard', 'Tevu — Dashboard'), 'Loads | Tevu');
    assert.equal(adoptPageTitle('(2) (2) Loads | Tevu', '(2) Tevu — Dashboard', 'Tevu — Dashboard'), 'Loads | Tevu');
});

test('the favicon pulses while hidden or for a short arrival window, then returns to the original icon', () => {
    assert.equal(FAVICON_PULSE_MS, 1200);
    assert.equal(FAVICON_SIZE, 64);
    assert.equal(nextFaviconStyle('solid'), 'soft');
    assert.equal(nextFaviconStyle('soft'), 'solid');
    assert.equal(arrivalPulseUntil(1_000), 1_000 + 3 * FAVICON_PULSE_MS);

    assert.equal(shouldPulseFavicon({ unreadCount: 2, hidden: true, now: 5_000, arrivalUntil: 0 }), true);
    assert.equal(shouldPulseFavicon({ unreadCount: 2, hidden: false, now: 1_000, arrivalUntil: 4_600 }), true);
    assert.equal(shouldPulseFavicon({ unreadCount: 2, hidden: false, now: 4_600, arrivalUntil: 4_600 }), false);
    assert.equal(shouldPulseFavicon({ unreadCount: 0, hidden: true, now: 0, arrivalUntil: 9_000 }), false);

    const base = {
        pageTitle: 'Tevu — Dashboard',
        messageUnread: 2,
        alertUnread: 1,
        phase: 'page' as const,
        faviconStyle: 'soft' as const,
        now: 1_000,
        arrivalUntil: 4_600,
    };
    assert.equal(planTabIndicator({ ...base, hidden: true }).pulseFavicon, true);
    assert.equal(planTabIndicator({ ...base, hidden: true }).faviconStyle, 'soft');
    assert.equal(planTabIndicator({ ...base, hidden: false, now: 4_600 }).pulseFavicon, false);
    assert.equal(planTabIndicator({ ...base, hidden: false, now: 4_600 }).faviconStyle, 'solid');
    assert.equal(planTabIndicator({ ...base, hidden: true, messageUnread: 0, alertUnread: 0 }).faviconStyle, 'original');
    assert.equal(planTabIndicator({ ...base, hidden: false }).badgeCount, 3);
    assert.equal(planTabIndicator({ ...base, messageUnread: 0, alertUnread: 0 }).badgeCount, 0);
    assert.equal(tabUnreadChannelName('user-1'), 'tab-unread:user-1');
});

test('the unread dot is a red circle with a white ring, and the soft frame adds an outer ring', () => {
    const solid = unreadDotSpec(FAVICON_SIZE, 'solid');
    const soft = unreadDotSpec(FAVICON_SIZE, 'soft');
    assert.equal(solid.cx, soft.cx);
    assert.equal(solid.cy, soft.cy);
    assert.equal(solid.radius, soft.radius);
    assert.equal(solid.color, UNREAD_DOT_COLOR);
    assert.equal(solid.ringColor, '#ffffff');
    for (const spec of [solid, soft]) {
        const outer = spec.softRadius + spec.softWidth / 2;
        assert.ok(spec.cx - outer >= 0, 'dot stays inside the left edge');
        assert.ok(spec.cy - outer >= 0, 'dot stays inside the top edge');
        assert.ok(spec.cx + outer <= FAVICON_SIZE, 'dot stays inside the right edge');
        assert.ok(spec.cy + outer <= FAVICON_SIZE, 'dot stays inside the bottom edge');
        assert.ok(spec.cy < spec.cx, 'dot sits in the top-right');
    }

    const solidOps = paintLog(solid);
    assert.equal(solidOps.filter((op) => op.startsWith('fill:')).join(','), `fill:${solid.ringColor},fill:${solid.color}`);
    assert.equal(solidOps.some((op) => op.startsWith('stroke:')), false);

    const softOps = paintLog(soft);
    assert.equal(softOps.filter((op) => op.startsWith('fill:')).length, 2);
    assert.equal(
        softOps.some((op) => op.startsWith(`stroke:${soft.softColor}:${soft.softWidth}`)),
        true,
    );
});

test('the app badge is feature-detected, set from the unread count, and cleared at zero', async () => {
    const sets: Array<number | undefined> = [];
    const clears: number[] = [];
    const api = {
        setAppBadge(count?: number) {
            sets.push(count);
        },
        clearAppBadge() {
            clears.push(1);
        },
    };
    assert.equal(await applyAppBadge(api, 2.8), 'set');
    assert.deepEqual(sets, [2]);
    assert.equal(clears.length, 0);
    assert.equal(await applyAppBadge(api, 0), 'clear');
    assert.equal(await applyAppBadge(api, Number.NaN), 'clear');
    assert.equal(clears.length, 2);

    assert.equal(await applyAppBadge(undefined, 4), 'skipped');
    assert.equal(await applyAppBadge({}, 4), 'skipped');
    assert.equal(await applyAppBadge({}, 0), 'skipped');
    assert.equal(
        await applyAppBadge(
            {
                setAppBadge() {
                    throw new Error('unsupported');
                },
            },
            3,
        ),
        'skipped',
    );
    assert.equal(
        await applyAppBadge(
            {
                clearAppBadge() {
                    return Promise.reject(new Error('unsupported'));
                },
            },
            0,
        ),
        'skipped',
    );
});

test('the signed-in shell mounts the tab indicator without changing the envelope or bell', () => {
    const layout = read('app/(defaults)/layout.tsx');
    const indicator = read('components/notifications/tab-unread-indicator.tsx');
    const notices = read('components/layouts/topbar-notices.tsx');
    const header = read('components/layouts/header.tsx');

    assert.match(layout, /<TabUnreadIndicator role=\{access\.account\.role\} \/>/);
    assert.match(indicator, /tabUnreadChannelName/);
    assert.match(indicator, /loadNotificationFeed/);
    assert.match(indicator, /attachTopbarNoticesRealtime/);
    assert.match(indicator, /visibilitychange/);
    assert.match(indicator, /TITLE_ALTERNATE_MS/);
    assert.match(indicator, /FAVICON_PULSE_MS/);
    assert.match(indicator, /clearInterval/);
    assert.match(indicator, /applyAppBadge/);
    assert.match(indicator, /paintUnreadDot/);
    assert.match(indicator, /TEVU_FAVICON_SRC/);
    assert.match(notices, /UnreadPulse unreadCount=\{messageUnread\} tone="primary"/);
    assert.match(notices, /UnreadPulse unreadCount=\{alertUnread\}/);
    assert.match(notices, /IconMailDot/);
    assert.match(notices, /IconBellBing/);
    assert.match(header, /<TopbarNotices/);
    assert.doesNotMatch(header, /tab-unread-indicator/);
    assert.doesNotMatch(notices, /document\.title/);
});

function paintLog(spec: ReturnType<typeof unreadDotSpec>): string[] {
    const ops: string[] = [];
    const ctx: UnreadDotContext = {
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 0,
        beginPath() {
            ops.push('begin');
        },
        arc(x, y, radius) {
            ops.push(`arc:${x},${y},${radius}`);
        },
        fill() {
            ops.push(`fill:${ctx.fillStyle}`);
        },
        stroke() {
            ops.push(`stroke:${ctx.strokeStyle}:${ctx.lineWidth}`);
        },
    };
    paintUnreadDot(ctx, spec);
    return ops;
}
