import { MotiveApiError } from '@/lib/integrations/motive/client';
import type { MotiveFeedStatus } from '@/lib/integrations/sync-settings';

export type MotivePermissionRowId = 'trucks' | 'locations' | 'ifta' | 'fuel' | 'drivers_hos' | 'inspections';

export type MotivePermissionDisplayStatus = 'syncing' | 'waiting_for_data' | 'not_in_plan' | 'needs_reconnect';

export type MotiveSyncLogSnapshot = {
    status: string;
    recordsUpserted: number;
    finishedAt: string | null;
};

export type MotivePermissionRowView = {
    id: MotivePermissionRowId;
    title: string;
    description: string;
    requiredScopeLabels: string[];
    displayStatus: MotivePermissionDisplayStatus;
    statusLabel: string;
    lastSyncedLabel: string;
};

const PLAN_MESSAGE = 'Not included in your Motive plan';
const RECONNECT_MESSAGE = 'Needs reconnect';
const WAITING_MESSAGE = 'Waiting for data';
const SYNCING_MESSAGE = 'Syncing';

export function scopeListIncludesPrefix(scopes: readonly string[], prefix: string): boolean {
    return scopes.some((scope) => scope === prefix || scope.startsWith(`${prefix}.`));
}

export function scopesGrantedForPermission(id: MotivePermissionRowId, scopes: readonly string[]): boolean {
    switch (id) {
        case 'trucks':
            return scopes.includes('vehicles.read') && scopes.includes('companies.read');
        case 'locations':
            return scopeListIncludesPrefix(scopes, 'locations');
        case 'ifta':
            return scopeListIncludesPrefix(scopes, 'ifta_reports');
        case 'fuel':
            return scopes.includes('fuel_purchases.read');
        case 'drivers_hos':
            return scopes.includes('users.read') && scopeListIncludesPrefix(scopes, 'hos_logs');
        case 'inspections':
            return scopes.includes('inspection_reports.read') && scopes.includes('fault_codes.read');
        default:
            return false;
    }
}

export function drivingPeriodsScopeGranted(scopes: readonly string[]): boolean {
    return scopes.includes('driving_periods.read');
}

function feedsForPermission(id: MotivePermissionRowId): string[] {
    switch (id) {
        case 'trucks':
            return ['vehicles'];
        case 'locations':
            return ['locations'];
        case 'ifta':
            return ['ifta'];
        case 'fuel':
            return ['fuel'];
        case 'drivers_hos':
            return ['drivers', 'hos'];
        case 'inspections':
            return ['dvir', 'faults'];
        default:
            return [];
    }
}

function feedIndicatesPlanBlock(
    feed: string | undefined,
    log: MotiveSyncLogSnapshot | undefined,
    scopesGranted: boolean,
): boolean {
    if (feed === 'not_in_plan' || (scopesGranted && feed === 'not_authorized')) {
        return true;
    }
    if (!log) {
        return false;
    }
    if (log.status === 'not_in_plan') {
        return true;
    }
    if (scopesGranted && log.status === 'unauthorized') {
        return true;
    }
    return false;
}

function latestSuccessfulLog(
    feeds: string[],
    logsByFeed: Record<string, MotiveSyncLogSnapshot | undefined>,
): MotiveSyncLogSnapshot | undefined {
    let best: MotiveSyncLogSnapshot | undefined;
    let bestTime = 0;
    for (const feed of feeds) {
        const log = logsByFeed[feed];
        if (!log || log.status !== 'success' || !log.finishedAt) {
            continue;
        }
        const ts = Date.parse(log.finishedAt);
        if (!Number.isFinite(ts) || ts < bestTime) {
            continue;
        }
        bestTime = ts;
        best = log;
    }
    return best;
}

function worstFeedStatus(
    feeds: string[],
    feedStatus: MotiveFeedStatus,
    logsByFeed: Record<string, MotiveSyncLogSnapshot | undefined>,
    scopesGranted: boolean,
): MotivePermissionDisplayStatus {
    if (!scopesGranted) {
        return 'needs_reconnect';
    }
    for (const feed of feeds) {
        if (feedIndicatesPlanBlock(feedStatus[feed], logsByFeed[feed], scopesGranted)) {
            return 'not_in_plan';
        }
    }
    const success = latestSuccessfulLog(feeds, logsByFeed);
    if (success && success.recordsUpserted > 0) {
        return 'syncing';
    }
    if (success) {
        return 'waiting_for_data';
    }
    for (const feed of feeds) {
        const log = logsByFeed[feed];
        if (log?.status === 'success') {
            return log.recordsUpserted > 0 ? 'syncing' : 'waiting_for_data';
        }
    }
    return 'waiting_for_data';
}

export function permissionStatusLabel(status: MotivePermissionDisplayStatus): string {
    switch (status) {
        case 'syncing':
            return SYNCING_MESSAGE;
        case 'waiting_for_data':
            return WAITING_MESSAGE;
        case 'not_in_plan':
            return PLAN_MESSAGE;
        case 'needs_reconnect':
            return RECONNECT_MESSAGE;
        default:
            return WAITING_MESSAGE;
    }
}

export function formatPermissionLastSynced(finishedAt: string | null, now = new Date()): string {
    if (!finishedAt) {
        return 'Not yet';
    }
    const date = new Date(finishedAt);
    if (Number.isNaN(date.getTime())) {
        return 'Not yet';
    }
    const sameDay = date.toDateString() === now.toDateString();
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    const time = date.toLocaleString('en-US', { hour: 'numeric', minute: '2-digit' });
    if (sameDay) {
        return `Today, ${time}`;
    }
    if (date.toDateString() === yesterday.toDateString()) {
        return `Yesterday, ${time}`;
    }
    return date.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function buildMotivePermissionRows(input: {
    scopes: readonly string[];
    connectionStatus: string;
    feedStatus: MotiveFeedStatus;
    logsByFeed: Record<string, MotiveSyncLogSnapshot | undefined>;
    now?: Date;
}): MotivePermissionRowView[] {
    const now = input.now ?? new Date();
    const needsReconnect = input.connectionStatus === 'needs_reauth';
    const defs: Array<{
        id: MotivePermissionRowId;
        title: string;
        description: string;
        requiredScopeLabels: string[];
    }> = [
        {
            id: 'trucks',
            title: 'Trucks & odometers',
            description: 'Keeps your trucks and odometers up to date.',
            requiredScopeLabels: ['vehicles.read', 'companies.read'],
        },
        {
            id: 'locations',
            title: 'Live truck location',
            description: 'Shows where your trucks are on the map.',
            requiredScopeLabels: ['locations.*'],
        },
        {
            id: 'ifta',
            title: 'IFTA miles by state',
            description: 'Fills your IFTA report automatically.',
            requiredScopeLabels: ['ifta_reports.*'],
        },
        {
            id: 'fuel',
            title: 'Fuel purchases',
            description: 'Adds diesel and DEF to your fuel log.',
            requiredScopeLabels: ['fuel_purchases.read'],
        },
        {
            id: 'drivers_hos',
            title: 'Driver hours / HOS',
            description: 'Shows driving time and hours alerts.',
            requiredScopeLabels: ['hos_logs.*', 'users.read'],
        },
        {
            id: 'inspections',
            title: 'Inspections & fault codes',
            description: 'Brings in inspections and engine alerts.',
            requiredScopeLabels: ['inspection_reports.read', 'fault_codes.read'],
        },
    ];

    return defs.map((def) => {
        const scopesGranted = scopesGrantedForPermission(def.id, input.scopes);
        let displayStatus = worstFeedStatus(feedsForPermission(def.id), input.feedStatus, input.logsByFeed, scopesGranted);
        if (needsReconnect) {
            displayStatus = 'needs_reconnect';
        }
        const feeds = feedsForPermission(def.id);
        const successLog = latestSuccessfulLog(feeds, input.logsByFeed);
        let lastSyncedLabel = 'Not yet';
        if (successLog?.finishedAt) {
            lastSyncedLabel = formatPermissionLastSynced(successLog.finishedAt, now);
        } else {
            for (const feed of feeds) {
                const log = input.logsByFeed[feed];
                if (log?.finishedAt) {
                    lastSyncedLabel = formatPermissionLastSynced(log.finishedAt, now);
                    break;
                }
            }
        }
        return {
            ...def,
            displayStatus,
            statusLabel: permissionStatusLabel(displayStatus),
            lastSyncedLabel,
        };
    });
}

export function syncToggleFeedMessage(
    status: 'ok' | 'not_authorized' | 'not_in_plan' | 'error' | undefined,
): { tone: 'amber' | 'red' | null; label: string } | null {
    if (status === 'not_in_plan') {
        return { tone: 'amber', label: PLAN_MESSAGE };
    }
    if (status === 'not_authorized') {
        return { tone: 'red', label: RECONNECT_MESSAGE };
    }
    return null;
}

export function classifyMotiveFeedFailure(
    error: unknown,
    scopes: readonly string[],
    feed: string,
): { feedStatus: 'not_in_plan' | 'not_authorized' | 'error'; logStatus: 'not_in_plan' | 'unauthorized' | 'error'; message: string } {
    const authLike =
        error instanceof MotiveApiError &&
        (error.status === 401 ||
            error.status === 403 ||
            error.code === 'not_authorized' ||
            error.code === 'unauthorized');
    const permissionId = feedPermissionIdForFeed(feed);
    const granted = permissionId ? scopesGrantedForPermission(permissionId, scopes) : true;
    if (authLike && granted) {
        return { feedStatus: 'not_in_plan', logStatus: 'not_in_plan', message: PLAN_MESSAGE };
    }
    if (authLike) {
        return { feedStatus: 'not_authorized', logStatus: 'unauthorized', message: RECONNECT_MESSAGE };
    }
    const message = error instanceof Error ? error.message : 'Sync failed.';
    return { feedStatus: 'error', logStatus: 'error', message };
}

function feedPermissionIdForFeed(feed: string): MotivePermissionRowId | null {
    switch (feed) {
        case 'vehicles':
            return 'trucks';
        case 'locations':
            return 'locations';
        case 'ifta':
            return 'ifta';
        case 'fuel':
            return 'fuel';
        case 'drivers':
        case 'hos':
            return 'drivers_hos';
        case 'dvir':
        case 'faults':
            return 'inspections';
        default:
            return null;
    }
}

export function buildMotiveFeedStatusPayload(input: {
    scopes: readonly string[];
    connectionStatus: string;
    feedStatus: MotiveFeedStatus;
    logsByFeed: Record<string, MotiveSyncLogSnapshot | undefined>;
}): Record<string, { display_status: MotivePermissionDisplayStatus; last_synced_at: string | null; records_upserted: number | null }> {
    const rows = buildMotivePermissionRows(input);
    const out: Record<string, { display_status: MotivePermissionDisplayStatus; last_synced_at: string | null; records_upserted: number | null }> = {};
    for (const row of rows) {
        const feeds = feedsForPermission(row.id);
        const success = latestSuccessfulLog(feeds, input.logsByFeed);
        out[row.id] = {
            display_status: row.displayStatus,
            last_synced_at: success?.finishedAt ?? null,
            records_upserted: success ? success.recordsUpserted : null,
        };
    }
    return out;
}