/** Horizontal movement before a mailbox row swipe engages (px). */
export const MAILBOX_ROW_SWIPE_ACTIVATION_PX = 32;

/** Snapped open offset for reveal actions (px). */
export const MAILBOX_ROW_SWIPE_SNAP_PX = 88;

export type MailboxRowSwipeDirection = 'left' | 'right';

export type MailboxRowSwipeRelease =
    | { kind: 'closed' }
    | { kind: 'snap'; offsetPx: number; direction: MailboxRowSwipeDirection }
    | { kind: 'auto-delete' };

/** Trash folder disables all row swipes. */
export function isMailboxRowSwipeDisabled(selectedTab: string): boolean {
    return selectedTab === 'trash';
}

/** Archive swipe is hidden when already viewing the archive folder. */
export function isMailboxRowArchiveSwipeDisabled(selectedTab: string): boolean {
    return selectedTab === 'archive';
}

/** True when horizontal movement should take over from vertical scrolling. */
export function shouldEngageMailboxRowSwipe(dx: number, dy: number): boolean {
    return Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > MAILBOX_ROW_SWIPE_ACTIVATION_PX;
}

/** Live signed offset during drag: negative = delete reveal, positive = archive reveal. */
export function mailboxRowSwipeOffsetFromDelta(dx: number, rowWidthPx: number, allowArchive: boolean): number {
    if (dx < 0) {
        return -Math.min(-dx, rowWidthPx);
    }
    if (!allowArchive || dx <= 0) {
        return 0;
    }
    return Math.min(dx, rowWidthPx);
}

/** Whether the delete strip should expand with a release hint (past 50% left). */
export function mailboxRowSwipeShowsReleaseToDelete(offsetPx: number, rowWidthPx: number): boolean {
    return offsetPx < 0 && rowWidthPx > 0 && -offsetPx >= rowWidthPx * 0.5;
}

/** Width of the colored action strip behind the sliding row. */
export function mailboxRowSwipeActionStripWidth(offsetPx: number, rowWidthPx: number): number {
    const magnitude = Math.abs(offsetPx);
    if (offsetPx < 0 && mailboxRowSwipeShowsReleaseToDelete(offsetPx, rowWidthPx)) {
        return magnitude;
    }
    return Math.max(MAILBOX_ROW_SWIPE_SNAP_PX, magnitude);
}

export function mailboxRowSwipeDirection(offsetPx: number): MailboxRowSwipeDirection | null {
    if (offsetPx < 0) {
        return 'left';
    }
    if (offsetPx > 0) {
        return 'right';
    }
    return null;
}

/** Resolve pointer release: snap open, close, or auto-delete on deep left swipe. */
export function mailboxRowSwipeRelease(
    offsetPx: number,
    rowWidthPx: number,
    allowArchive: boolean,
): MailboxRowSwipeRelease {
    const magnitude = Math.abs(offsetPx);
    if (magnitude < MAILBOX_ROW_SWIPE_ACTIVATION_PX) {
        return { kind: 'closed' };
    }
    if (offsetPx < 0) {
        if (rowWidthPx > 0 && magnitude >= rowWidthPx * 0.5) {
            return { kind: 'auto-delete' };
        }
        return { kind: 'snap', offsetPx: -MAILBOX_ROW_SWIPE_SNAP_PX, direction: 'left' };
    }
    if (!allowArchive) {
        return { kind: 'closed' };
    }
    return { kind: 'snap', offsetPx: MAILBOX_ROW_SWIPE_SNAP_PX, direction: 'right' };
}

/** Signed offset when snapping an open row closed from a reverse drag. */
export function mailboxRowSwipeSnapClosedFromDrag(currentOffsetPx: number, dx: number): boolean {
    if (currentOffsetPx < 0 && dx > MAILBOX_ROW_SWIPE_ACTIVATION_PX) {
        return true;
    }
    if (currentOffsetPx > 0 && dx < -MAILBOX_ROW_SWIPE_ACTIVATION_PX) {
        return true;
    }
    return false;
}