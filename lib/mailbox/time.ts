import { formatChatClock } from '@/lib/chat/view';

/**
 * Mailbox clocks and relative times.
 * Call these in the browser. A server render uses UTC and shows the wrong
 * clock for anyone outside that zone.
 */

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parsed(iso: string): Date | null {
    const then = new Date(iso);
    if (Number.isNaN(then.getTime())) {
        return null;
    }
    return then;
}

function localDayStart(date: Date): number {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Whole local calendar days from `then` to `now`. Yesterday is 1. Today is 0. */
function calendarDaysBefore(then: Date, now: Date): number {
    return Math.round((localDayStart(now) - localDayStart(then)) / DAY_MS);
}

/**
 * List stamp. Today is the local clock. This year is "Dec 19".
 * Older mail is "12/19/2025".
 */
export function formatMailboxListTime(iso: string, now: number = Date.now()): string {
    const then = parsed(iso);
    if (!then) {
        return '';
    }
    const current = new Date(now);
    if (then.toDateString() === current.toDateString()) {
        return formatChatClock(iso);
    }
    if (then.getFullYear() === current.getFullYear()) {
        return `${MONTHS[then.getMonth()]} ${String(then.getDate()).padStart(2, '0')}`;
    }
    return `${String(then.getMonth() + 1).padStart(2, '0')}/${String(then.getDate()).padStart(2, '0')}/${then.getFullYear()}`;
}

/** Opened-message date row, in the viewer's local timezone. */
export function formatMailboxOpenedStamp(iso: string): string {
    const then = parsed(iso);
    if (!then) {
        return '';
    }
    const date = `${MONTHS[then.getMonth()]} ${String(then.getDate()).padStart(2, '0')}, ${then.getFullYear()}`;
    return `${date}, ${formatChatClock(iso)}`;
}

/**
 * Opened-message relative time.
 * A message sent on today's local calendar day never says "1 day ago"
 * or "1 days ago". Yesterday is "1 day ago".
 */
export function formatMailboxRelativeTime(iso: string, now: number = Date.now()): string {
    const then = parsed(iso);
    if (!then) {
        return '';
    }
    const current = new Date(now);
    const dayDiff = calendarDaysBefore(then, current);
    if (dayDiff <= 0) {
        const delta = now - then.getTime();
        if (delta < MINUTE_MS) {
            return 'Just now';
        }
        if (delta < HOUR_MS) {
            const minutes = Math.floor(delta / MINUTE_MS);
            return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
        }
        const hours = Math.floor(delta / HOUR_MS);
        if (hours <= 1) {
            return '1 hour ago';
        }
        return `${hours} hours ago`;
    }
    if (dayDiff === 1) {
        return '1 day ago';
    }
    return `${dayDiff} days ago`;
}
