const buckets = new Map<string, number[]>();

export const ASSISTANT_RATE_LIMIT = 20;
export const ASSISTANT_WINDOW_MS = 60_000;

export function resetAssistantRateLimit(): void {
    buckets.clear();
}

/** Returns true when the user is still inside the per-minute budget. */
export function consumeAssistantRateLimit(userId: string, now: number, limit = ASSISTANT_RATE_LIMIT, windowMs = ASSISTANT_WINDOW_MS): boolean {
    const recent = (buckets.get(userId) ?? []).filter((stamp) => now - stamp < windowMs);
    if (recent.length >= limit) {
        buckets.set(userId, recent);
        return false;
    }
    recent.push(now);
    buckets.set(userId, recent);
    return true;
}
