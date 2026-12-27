/** Max horizontal slide (px) when revealing per-message timestamps on touch. */
export const TIMESTAMP_SWIPE_MAX_PX = 64;

/** Minimum horizontal movement before a left swipe is treated as timestamp reveal. */
export const TIMESTAMP_SWIPE_ACTIVATION_PX = 10;

/** True when the gesture is a deliberate left swipe, not vertical scrolling. */
export function shouldEngageTimestampSwipe(dx: number, dy: number): boolean {
    return dx < 0 && Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > TIMESTAMP_SWIPE_ACTIVATION_PX;
}

/** Maps touch delta from swipe start to a clamped reveal offset (0 … max). */
export function swipeOffsetFromDelta(dx: number, maxPx = TIMESTAMP_SWIPE_MAX_PX): number {
    if (dx >= 0) {
        return 0;
    }
    return Math.min(maxPx, -dx);
}

/**
 * Viewer "outgoing" bubbles use `fromUserId === contactUserId` in this app's
 * Vristo-shaped message model. Returns the latest such message id in the thread.
 */
export function latestOutgoingMessageId(
    messages: readonly { id: string; fromUserId: string }[],
    contactUserId: string,
): string | null {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
        const message = messages[index];
        if (message.fromUserId === contactUserId) {
            return message.id;
        }
    }
    return null;
}

export function isLatestOutgoingMessage(
    messageId: string,
    messages: readonly { id: string; fromUserId: string }[],
    contactUserId: string,
): boolean {
    const latestId = latestOutgoingMessageId(messages, contactUserId);
    return latestId !== null && latestId === messageId;
}