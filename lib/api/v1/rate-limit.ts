import { RATE_LIMIT_WINDOW_MS } from '@/lib/api/v1/types';

export function resetSeconds(oldestAt: string | null, now: Date): number {
    if (!oldestAt) {
        return Math.ceil(RATE_LIMIT_WINDOW_MS / 1000);
    }
    const elapsed = now.getTime() - new Date(oldestAt).getTime();
    return Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - elapsed) / 1000));
}
