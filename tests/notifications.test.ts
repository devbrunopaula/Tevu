import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type Stripe from 'stripe';
import { UnreadPulse } from '../components/layouts/unread-pulse';
import type { AppRole } from '../lib/auth/access';
import { billingTransitionNotifications, trialEndingDraft, type NotificationDraft } from '../lib/notifications/billing-copy';
import { getNotifications, markNotificationsRead, NotificationHttpError, type NotificationActor, type NotificationDeps, type StoredNotification } from '../lib/notifications/handlers';
import { canSeeBillingAlerts, formatNotificationTime, showPulsingUnreadDot, TRIAL_ENDING_WINDOW_MS, trialEndingIsDue } from '../lib/notifications/presentation';
import { applyStripeBillingEvent } from '../lib/stripe/events';
import type { TenantBillingRow, TenantBillingStore, TenantBillingUpdate } from '../lib/stripe/store';

const tenantA = '00000000-0000-4000-8000-0000000000b1';
const tenantB = '00000000-0000-4000-8000-0000000000b2';
const ownerA = '00000000-0000-4000-8000-0000000000a1';
const driverA = '00000000-0000-4000-8000-0000000000a2';
const adminId = '00000000-0000-4000-8000-0000000000a5';
const DAY = 24 * 60 * 60 * 1000;
const prices = { solo: 'price_solo', fleet: 'price_fleet', enterprise: 'price_enterprise' };

function actor(role: AppRole, userId: string, tenantId: string | null = tenantA): NotificationActor {
    return { userId, role, tenantId };
}

function stored(patch: Partial<StoredNotification> & Pick<StoredNotification, 'id' | 'type' | 'title'>): StoredNotification {
    return {
        tenantId: tenantA,
        userId: null,
        body: patch.title,
        href: null,
        read: false,
        createdAt: '2026-12-19T00:00:00.000Z',
        senderName: null,
        senderAvatarUrl: null,
        dedupeKey: null,
        ...patch,
    };
}

function memoryNotifications(seed: StoredNotification[] = []) {
    const rows = seed.map((row) => ({ ...row }));
    const deps: NotificationDeps = {
        billing: {
            async find() {
                return null;
            },
        },
        notifications: {
            async list({ tenantId }) {
                return rows.filter((row) => row.tenantId === tenantId);
            },
            async find({ tenantId, id }) {
                return rows.find((row) => row.tenantId === tenantId && row.id === id) ?? null;
            },
            async insert(draft: NotificationDraft) {
                const existing = rows.find((row) => row.tenantId === draft.tenantId && row.dedupeKey === draft.dedupeKey);
                if (existing) {
                    if (!existing.read) {
                        existing.title = draft.title;
                        existing.body = draft.body;
                    }
                    return;
                }
                rows.push(
                    stored({
                        id: `00000000-0000-4000-8000-${String(rows.length + 1).padStart(12, '0')}`,
                        tenantId: draft.tenantId,
                        userId: draft.userId ?? null,
                        type: draft.type,
                        title: draft.title,
                        body: draft.body,
                        href: draft.href,
                        dedupeKey: draft.dedupeKey,
                        createdAt: new Date().toISOString(),
                    }),
                );
            },
            async markRead({ tenantId, userId, id, types }) {
                for (const row of rows) {
                    if (row.tenantId !== tenantId) {
                        continue;
                    }
                    if (row.userId !== null && row.userId !== userId) {
                        continue;
                    }
                    if (id && row.id !== id) {
                        continue;
                    }
                    if (types && !types.includes(row.type)) {
                        continue;
                    }
                    row.read = true;
                }
            },
        },
    };
    return { rows, deps };
}

test('billing alerts are visible to the owner and platform admin only', () => {
    assert.equal(canSeeBillingAlerts('tenant_owner'), true);
    assert.equal(canSeeBillingAlerts('platform_super_admin'), true);
    assert.equal(canSeeBillingAlerts('driver'), false);
    assert.equal(canSeeBillingAlerts('dispatcher'), false);
    assert.equal(canSeeBillingAlerts('unassigned'), false);
    assert.equal(canSeeBillingAlerts(null), false);
});

test('the green dot pulses only when unread count is above zero', () => {
    assert.equal(showPulsingUnreadDot(0), false);
    assert.equal(showPulsingUnreadDot(-1), false);
    assert.equal(showPulsingUnreadDot(Number.NaN), false);
    assert.equal(showPulsingUnreadDot(1), true);
    assert.equal(showPulsingUnreadDot(4), true);

    const quiet = renderToStaticMarkup(createElement(UnreadPulse, { unreadCount: 0 }));
    const quietMail = renderToStaticMarkup(createElement(UnreadPulse, { unreadCount: 0, tone: 'primary' }));
    const live = renderToStaticMarkup(createElement(UnreadPulse, { unreadCount: 2 }));
    const mail = renderToStaticMarkup(createElement(UnreadPulse, { unreadCount: 3, tone: 'primary' }));
    assert.equal(quiet, '');
    assert.equal(quietMail, '');
    assert.match(live, /animate-ping/);
    assert.match(live, /bg-success/);
    assert.match(live, /data-unread-pulse="alerts"/);
    assert.doesNotMatch(live, /bg-danger/);
    assert.doesNotMatch(live, /bg-primary/);
    assert.equal(live.replace(/<[^>]+>/g, '').trim(), '');
    assert.match(mail, /animate-ping/);
    assert.match(mail, /bg-primary/);
    assert.match(mail, /data-unread-pulse="messages"/);
    assert.doesNotMatch(mail, /bg-success/);
    assert.doesNotMatch(mail, /bg-danger/);
    assert.equal(mail.replace(/<[^>]+>/g, '').trim(), '');
});

test('relative timestamps match the notification menu', () => {
    const now = Date.parse('2026-12-19T12:00:00.000Z');
    assert.equal(formatNotificationTime('2026-12-19T11:59:30.000Z', now), 'Just now');
    assert.equal(formatNotificationTime('2026-12-19T10:00:00.000Z', now), '2 hours ago');
    assert.equal(formatNotificationTime('2026-12-18T12:00:00.000Z', now), 'Yesterday');
    assert.equal(formatNotificationTime('2026-12-08T12:00:00.000Z', now), '11 days ago');
});

test('a trialing tenant inside three days gets one trial-ending notification', () => {
    const trialEndsAt = '2027-01-01T00:00:00.000Z';
    const end = Date.parse(trialEndsAt);
    assert.equal(trialEndingIsDue('trialing', trialEndsAt, end - TRIAL_ENDING_WINDOW_MS), true);
    assert.equal(trialEndingIsDue('trialing', trialEndsAt, end - TRIAL_ENDING_WINDOW_MS - 1), false);
    assert.equal(trialEndingIsDue('active', trialEndsAt, end - DAY), false);

    const due = trialEndingDraft({
        tenantId: tenantA,
        subscriptionId: 'sub_a',
        priceId: 'price_fleet',
        trialEndsAt,
        now: end - 3 * DAY,
        prices,
    });
    assert.ok(due);
    assert.equal(due?.type, 'trial_ending');
    assert.equal(due?.title, 'Free trial ends in 3 days');
    assert.match(due?.body ?? '', /Fleet/);
    assert.equal(due?.dedupeKey, `trial-ending:sub_a:${trialEndsAt}`);
    assert.equal(due?.href, '/users/profile?tab=subscription');
    assert.doesNotMatch(`${due?.title} ${due?.body}`, /stripe/i);

    const later = trialEndingDraft({
        tenantId: tenantA,
        subscriptionId: 'sub_a',
        priceId: 'price_fleet',
        trialEndsAt,
        now: end - DAY,
        prices,
    });
    assert.equal(later?.dedupeKey, due?.dedupeKey);
    assert.equal(later?.title, 'Free trial ends in 1 day');

    const early = trialEndingDraft({
        tenantId: tenantA,
        subscriptionId: 'sub_a',
        priceId: 'price_fleet',
        trialEndsAt,
        now: end - 4 * DAY,
        prices,
    });
    assert.equal(early, null);
});

test('owners see billing alerts and drivers only see their messages', async () => {
    const { deps } = memoryNotifications([
        stored({ id: '00000000-0000-4000-8000-0000000000c1', type: 'trial_ending', title: 'Free trial ends in 3 days', tenantId: tenantA, createdAt: '2026-12-19T03:00:00.000Z' }),
        stored({ id: '00000000-0000-4000-8000-0000000000c2', type: 'message', title: 'Owner A', body: 'BOL please', userId: ownerA, tenantId: tenantA, createdAt: '2026-12-19T02:00:00.000Z' }),
        stored({ id: '00000000-0000-4000-8000-0000000000c3', type: 'message', title: 'Driver A', body: 'On the way', userId: driverA, tenantId: tenantA, createdAt: '2026-12-19T01:00:00.000Z' }),
        stored({ id: '00000000-0000-4000-8000-0000000000c4', type: 'plan_upgraded', title: 'Plan upgraded to Fleet', tenantId: tenantB, createdAt: '2026-12-19T04:00:00.000Z' }),
    ]);

    const owner = await getNotifications(actor('tenant_owner', ownerA), deps, Date.now());
    const ownerBody = await owner.json();
    assert.equal(owner.status, 200);
    assert.deepEqual(
        ownerBody.alerts.map((row: { id: string }) => row.id),
        ['00000000-0000-4000-8000-0000000000c1'],
    );
    assert.equal(ownerBody.alertUnreadCount, 1);
    assert.deepEqual(
        ownerBody.messages.map((row: { id: string }) => row.id),
        ['00000000-0000-4000-8000-0000000000c2'],
    );

    const driver = await getNotifications(actor('driver', driverA), deps, Date.now());
    const driverBody = await driver.json();
    assert.deepEqual(driverBody.alerts, []);
    assert.equal(driverBody.alertUnreadCount, 0);
    assert.deepEqual(
        driverBody.messages.map((row: { id: string }) => row.id),
        ['00000000-0000-4000-8000-0000000000c3'],
    );

    const admin = await getNotifications(actor('platform_super_admin', adminId), deps, Date.now());
    const adminBody = await admin.json();
    assert.equal(adminBody.alerts.length, 1);
    assert.equal(adminBody.messages.length, 0);

    await assert.rejects(
        () => markNotificationsRead(actor('driver', driverA), { all: true, channel: 'alerts' }, deps),
        (error: unknown) => error instanceof NotificationHttpError && error.status === 403,
    );
    await assert.rejects(
        () => markNotificationsRead(actor('driver', driverA), { id: '00000000-0000-4000-8000-0000000000c1' }, deps),
        (error: unknown) => error instanceof NotificationHttpError && error.status === 404,
    );

    const marked = await markNotificationsRead(actor('tenant_owner', ownerA), { all: true, channel: 'alerts' }, deps);
    assert.equal(marked.status, 200);
    const after = await getNotifications(actor('tenant_owner', ownerA), deps, Date.now());
    const afterBody = await after.json();
    assert.equal(afterBody.alertUnreadCount, 0);
    assert.equal(afterBody.alerts[0]?.read, true);
    assert.equal(afterBody.messageUnreadCount, 1);
});

test('listing a due trial inserts one deduped alert and refreshes the day count', async () => {
    const trialEndsAt = new Date(Date.now() + 2 * DAY).toISOString();
    const { rows, deps } = memoryNotifications();
    deps.billing.find = async () => ({
        status: 'trialing',
        priceId: 'price_solo',
        trialEndsAt,
        subscriptionId: 'sub_trial',
    });

    const first = await getNotifications(actor('tenant_owner', ownerA), deps, Date.now());
    const firstBody = await first.json();
    assert.equal(firstBody.alerts.length, 1);
    assert.equal(firstBody.alertUnreadCount, 1);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.dedupeKey, `trial-ending:sub_trial:${trialEndsAt}`);
    assert.doesNotMatch(`${rows[0]?.title} ${rows[0]?.body}`, /stripe/i);

    const second = await getNotifications(actor('tenant_owner', ownerA), deps, Date.parse(trialEndsAt) - 12 * 60 * 60 * 1000);
    const secondBody = await second.json();
    assert.equal(rows.length, 1);
    assert.equal(secondBody.alerts.length, 1);
    assert.match(secondBody.alerts[0]?.title ?? '', /today|1 day/);

    deps.billing.find = async () => ({
        status: 'trialing',
        priceId: 'price_solo',
        trialEndsAt: new Date(Date.now() + 10 * DAY).toISOString(),
        subscriptionId: 'sub_trial',
    });
    const { rows: laterRows, deps: laterDeps } = memoryNotifications();
    laterDeps.billing.find = deps.billing.find;
    const early = await getNotifications(actor('tenant_owner', ownerA), laterDeps, Date.now());
    const earlyBody = await early.json();
    assert.deepEqual(earlyBody.alerts, []);
    assert.equal(laterRows.length, 0);
});

function billingRow(id: string, patch: Partial<TenantBillingRow> = {}): TenantBillingRow {
    return {
        id,
        stripe_customer_id: null,
        stripe_subscription_id: null,
        stripe_price_id: null,
        subscription_status: null,
        trial_ends_at: null,
        current_period_end: null,
        cancel_at_period_end: false,
        ...patch,
    };
}

function memoryStore(seed: TenantBillingRow[]): TenantBillingStore & { rows: TenantBillingRow[] } {
    const rows = seed.map((row) => ({ ...row }));
    return {
        rows,
        findById: async (id) => rows.find((row) => row.id === id) ?? null,
        findByCustomerId: async (customerId) => rows.find((row) => row.stripe_customer_id === customerId) ?? null,
        findBySubscriptionId: async (subscriptionId) => rows.find((row) => row.stripe_subscription_id === subscriptionId) ?? null,
        async update(id, patch: TenantBillingUpdate) {
            const row = rows.find((entry) => entry.id === id);
            if (!row) {
                throw new Error(`missing tenant ${id}`);
            }
            Object.assign(row, patch);
        },
    };
}

function subscriptionFixture(input: { id: string; status: string; priceId: string; trialEnd?: number | null }): Stripe.Subscription {
    return {
        id: input.id,
        customer: 'cus_a',
        status: input.status,
        metadata: { tenant_id: tenantA },
        trial_end: input.trialEnd === undefined ? null : input.trialEnd,
        cancel_at_period_end: false,
        items: {
            object: 'list',
            data: [{ current_period_end: 1_800_000_000, price: { id: input.priceId } }],
            has_more: false,
            url: '/v1/subscription_items',
        },
    } as Stripe.Subscription;
}

function stripeEvent(type: string, object: Stripe.Subscription): Stripe.Event {
    return {
        id: `evt_${type}`,
        object: 'event',
        api_version: '2026-12-16.endive',
        created: 1_700_000_000,
        livemode: false,
        pending_webhooks: 1,
        request: { id: null, idempotency_key: null },
        type,
        data: { object },
    } as Stripe.Event;
}

test('plan transitions create one deduped customer-facing notification and never name the processor', async () => {
    const previous = new Map<string, string | undefined>();
    for (const [name, value] of Object.entries({ STRIPE_PRICE_SOLO: 'price_solo', STRIPE_PRICE_FLEET: 'price_fleet', STRIPE_PRICE_ENTERPRISE: 'price_enterprise' })) {
        previous.set(name, process.env[name]);
        process.env[name] = value;
    }

    try {
        const store = memoryStore([billingRow(tenantA, { stripe_customer_id: 'cus_a' })]);
        const drafts: NotificationDraft[] = [];
        const seen = new Set<string>();
        const writer = {
            async insert(draft: NotificationDraft) {
                const key = `${draft.tenantId}:${draft.dedupeKey}`;
                if (seen.has(key)) {
                    return;
                }
                seen.add(key);
                drafts.push(draft);
            },
        };
        const stripe = {} as Parameters<typeof applyStripeBillingEvent>[1]['stripe'];
        const trialEnd = 1_735_689_600;
        const trialEvent = stripeEvent('customer.subscription.updated', subscriptionFixture({ id: 'sub_a', status: 'trialing', priceId: 'price_solo', trialEnd }));

        await applyStripeBillingEvent(trialEvent, { stripe, store, getNotifications: () => writer });
        await applyStripeBillingEvent(trialEvent, { stripe, store, getNotifications: () => writer });
        assert.equal(drafts.length, 1);
        assert.equal(drafts[0]?.type, 'trial_started');
        assert.match(drafts[0]?.body ?? '', /Welcome to Tevu/);
        assert.doesNotMatch(`${drafts[0]?.title} ${drafts[0]?.body}`, /stripe/i);
        assert.equal(store.rows[0]?.subscription_status, 'trialing');

        await applyStripeBillingEvent(stripeEvent('customer.subscription.updated', subscriptionFixture({ id: 'sub_a', status: 'active', priceId: 'price_fleet', trialEnd: null })), {
            stripe,
            store,
            getNotifications: () => writer,
        });
        assert.equal(drafts[1]?.type, 'plan_upgraded');
        assert.equal(drafts[1]?.title, 'Plan upgraded to Fleet');
        assert.match(drafts[1]?.body ?? '', /\$39\.99\/mo/);
        assert.doesNotMatch(`${drafts[1]?.title} ${drafts[1]?.body}`, /stripe/i);

        await applyStripeBillingEvent(stripeEvent('customer.subscription.updated', subscriptionFixture({ id: 'sub_a', status: 'active', priceId: 'price_solo', trialEnd: null })), {
            stripe,
            store,
            getNotifications: () => writer,
        });
        assert.equal(drafts[2]?.type, 'plan_switched');
        assert.match(drafts[2]?.title ?? '', /Solo \(\$9\.99\/mo\)/);
        assert.match(drafts[2]?.body ?? '', /Fleet to Solo/);
        assert.doesNotMatch(drafts.map((draft) => `${draft.title} ${draft.body}`).join('\n'), /stripe/i);

        const direct = billingTransitionNotifications({
            tenantId: tenantA,
            subscriptionId: 'sub_a',
            previous: { status: 'active', priceId: 'price_fleet', trialEndsAt: null, subscriptionId: 'sub_a' },
            next: { status: 'active', priceId: 'price_solo', trialEndsAt: null, subscriptionId: 'sub_a' },
            prices,
        });
        assert.equal(direct[0]?.dedupeKey, drafts[2]?.dedupeKey);
    } finally {
        previous.forEach((value, name) => {
            if (value === undefined) {
                delete process.env[name];
            } else {
                process.env[name] = value;
            }
        });
    }
});

test('the webhook route records notifications and the menus split mail from the bell', () => {
    const route = readFileSync(path.join(process.cwd(), 'app/api/stripe/webhook/route.ts'), 'utf8');
    const notices = readFileSync(path.join(process.cwd(), 'components/layouts/topbar-notices.tsx'), 'utf8');
    assert.match(route, /createNotificationWriter/);
    assert.match(notices, /data-topbar-item="messages"[\s\S]*IconMailDot[\s\S]*tone="primary"/);
    assert.match(notices, /data-topbar-item="alerts"[\s\S]*IconBellBing[\s\S]*UnreadPulse unreadCount=\{alertUnread\}/);
    assert.match(notices, /canSeeBillingAlerts/);
    assert.match(notices, /IconSettings/);
    assert.match(notices, /IconClock/);
    assert.match(notices, /IconInfoTriangle/);
    assert.doesNotMatch(notices, /Sample/);
    assert.doesNotMatch(notices, /badge/);
});
