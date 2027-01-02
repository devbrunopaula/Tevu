/** Days after tenant creation when each setup reminder email may send (max 6). */
export const SETUP_EMAIL_SCHEDULE_DAYS = [1, 3, 7, 14, 21, 28] as const;

export const SETUP_EMAIL_MAX_SEQUENCE = SETUP_EMAIL_SCHEDULE_DAYS.length;

export function utcDayStart(date: Date): Date {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/** Whole UTC days between tenantCreated (inclusive day 0) and asOf. */
export function daysSinceTenantCreated(tenantCreatedAt: Date, asOf: Date = new Date()): number {
    const start = utcDayStart(tenantCreatedAt);
    const end = utcDayStart(asOf);
    const diffMs = end.getTime() - start.getTime();
    return Math.floor(diffMs / 86_400_000);
}

/**
 * Next email sequence (1–6) that is due and not yet sent.
 * Sends at most one sequence per cron run (lowest missing sequence whose day threshold has passed).
 */
export function nextDueEmailSequence(daysSince: number, sentSequences: ReadonlySet<number>): number | null {
    for (let index = 0; index < SETUP_EMAIL_SCHEDULE_DAYS.length; index += 1) {
        const sequence = index + 1;
        if (sentSequences.has(sequence)) {
            continue;
        }
        if (daysSince >= SETUP_EMAIL_SCHEDULE_DAYS[index]) {
            return sequence;
        }
        return null;
    }
    return null;
}

export function setupEmailDedupeKey(tenantId: string, userId: string, sequence: number): string {
    return `setup-email:${tenantId}:${userId}:${sequence}`;
}