import type { MotiveFeedStatus } from '@/lib/integrations/sync-settings';

export type QuickBooksFeedId = 'customers_invoices' | 'payments' | 'fuel_expenses' | 'settlements' | 'accounts' | 'documents' | 'classes';

export type QuickBooksDisplayStatus = 'syncing' | 'synced' | 'waiting_for_data' | 'needs_attention' | 'not_in_plan';

export type QuickBooksFeedRow = {
    id: QuickBooksFeedId;
    title: string;
    description: string;
    displayStatus: QuickBooksDisplayStatus;
    statusLabel: string;
    lastSyncedLabel: string;
};

const FEEDS: Array<{ id: QuickBooksFeedId; title: string; description: string }> = [
    {
        id: 'customers_invoices',
        title: 'Customers & invoices',
        description: 'Sends each invoice to QuickBooks with linehaul, fuel surcharge, and accessorials.',
    },
    {
        id: 'payments',
        title: 'Payments received',
        description: 'Brings paid, partially paid, and overdue status back from QuickBooks.',
    },
    {
        id: 'fuel_expenses',
        title: 'Fuel & expenses',
        description: 'Posts fuel purchases as QuickBooks expenses, with the receipt attached.',
    },
    {
        id: 'settlements',
        title: 'Driver settlements',
        description: 'Posts each approved settlement as a bill in QuickBooks.',
    },
    {
        id: 'accounts',
        title: 'Chart of accounts',
        description: 'Reads your QuickBooks accounts so Tevu can map income and expenses.',
    },
    {
        id: 'documents',
        title: 'Invoice documents (POD)',
        description: 'Attaches the POD and rate confirmation to the QuickBooks invoice.',
    },
];

function lastSyncedLabel(value: string | null | undefined): string {
    if (!value) {
        return 'Last synced: Never';
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return 'Last synced: Never';
    }
    return `Last synced: ${date.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`;
}

export function displayStatusForFeed(input: {
    connectionStatus: string;
    feedStatus?: string;
    logStatus?: string;
    recordsUpserted?: number;
    syncRunning?: boolean;
}): { displayStatus: QuickBooksDisplayStatus; statusLabel: string } {
    if (input.syncRunning || input.logStatus === 'running') {
        return { displayStatus: 'syncing', statusLabel: 'Syncing' };
    }
    if (input.connectionStatus === 'needs_reauth' || input.feedStatus === 'error' || input.logStatus === 'error') {
        return { displayStatus: 'needs_attention', statusLabel: 'Needs attention' };
    }
    if (input.feedStatus === 'not_in_plan' || input.logStatus === 'not_in_plan') {
        return { displayStatus: 'not_in_plan', statusLabel: 'Not included in your QuickBooks plan' };
    }
    if (input.feedStatus === 'ok' || input.logStatus === 'success') {
        if ((input.recordsUpserted ?? 0) > 0) {
            return { displayStatus: 'synced', statusLabel: 'Synced' };
        }
        return { displayStatus: 'waiting_for_data', statusLabel: 'Waiting for data' };
    }
    return { displayStatus: 'waiting_for_data', statusLabel: 'Waiting for data' };
}

export function buildQuickBooksFeedRows(input: {
    connectionStatus: string;
    feedStatus: MotiveFeedStatus;
    logsByFeed: Record<string, { status: string; recordsUpserted: number; finishedAt: string | null } | undefined>;
    lastSyncedAt?: string | null;
    syncRunning?: boolean;
}): QuickBooksFeedRow[] {
    return FEEDS.map((feed) => {
        const log = input.logsByFeed[feed.id];
        const status = displayStatusForFeed({
            connectionStatus: input.connectionStatus,
            feedStatus: input.feedStatus[feed.id],
            logStatus: log?.status,
            recordsUpserted: log?.recordsUpserted,
            syncRunning: input.syncRunning,
        });
        return {
            ...feed,
            ...status,
            lastSyncedLabel: lastSyncedLabel(log?.finishedAt ?? input.lastSyncedAt ?? null),
        };
    });
}

export function buildQuickBooksFeedStatusPayload(input: {
    connectionStatus: string;
    feedStatus: MotiveFeedStatus;
    logsByFeed: Record<string, { status: string; recordsUpserted: number; finishedAt: string | null } | undefined>;
    lastSyncedAt?: string | null;
    syncRunning?: boolean;
}): Record<string, { display_status: QuickBooksDisplayStatus; last_synced_at: string | null; records_upserted: number | null }> {
    const rows = buildQuickBooksFeedRows(input);
    const out: Record<string, { display_status: QuickBooksDisplayStatus; last_synced_at: string | null; records_upserted: number | null }> = {};
    for (const row of rows) {
        const log = input.logsByFeed[row.id];
        out[row.id] = {
            display_status: row.displayStatus,
            last_synced_at: log?.finishedAt ?? input.lastSyncedAt ?? null,
            records_upserted: log?.recordsUpserted ?? null,
        };
    }
    return out;
}
