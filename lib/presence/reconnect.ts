/** Subscribe statuses that mean the tenant presence channel is no longer live. */
export const PRESENCE_CHANNEL_DISCONNECTED_STATUSES = ['CLOSED', 'TIMED_OUT', 'CHANNEL_ERROR'] as const;

export type PresenceChannelDisconnectedStatus = (typeof PRESENCE_CHANNEL_DISCONNECTED_STATUSES)[number];

export type PresenceChannelLike = { state: string } | null | undefined;

export function presenceSubscribeDisconnected(status: string): status is PresenceChannelDisconnectedStatus {
    return (PRESENCE_CHANNEL_DISCONNECTED_STATUSES as readonly string[]).includes(status);
}

/** True when the client has an active joined channel worth tracking on. */
export function presenceChannelJoined(channel: PresenceChannelLike): boolean {
    return channel?.state === 'joined';
}

/** Whether wake / focus / online handlers should rebuild the channel instead of only syncing. */
export function presenceNeedsReconnect(subscribed: boolean, channel: PresenceChannelLike): boolean {
    return !subscribed || !channel || !presenceChannelJoined(channel);
}

const PRESENCE_RECONNECT_BASE_MS = 1500;
const PRESENCE_RECONNECT_MAX_MS = 3000;
const PRESENCE_RECONNECT_STEP_MS = 250;

/** Backoff delay before retrying a dead presence channel (visible tab only). */
export function presenceReconnectBackoffMs(attempt: number): number {
    const safe = Math.max(0, attempt);
    return Math.min(PRESENCE_RECONNECT_MAX_MS, PRESENCE_RECONNECT_BASE_MS + safe * PRESENCE_RECONNECT_STEP_MS);
}

/** Presence track() responses that mean the channel should be rebuilt. */
export function presenceTrackFailed(response: string): boolean {
    return response === 'error' || response === 'timed out';
}