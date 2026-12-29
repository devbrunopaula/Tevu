import { createServiceRoleClient } from '@/lib/supabase/service-role';

export async function logMotiveMerge(input: {
    tenantId: string;
    feed: string;
    recordTable: string;
    recordId: string;
    externalId: string;
    matchKey: string;
    detail?: Record<string, unknown>;
}): Promise<void> {
    const admin = createServiceRoleClient();
    await admin.from('motive_merge_logs').insert({
        tenant_id: input.tenantId,
        feed: input.feed,
        record_table: input.recordTable,
        record_id: input.recordId,
        external_id: input.externalId.slice(0, 160),
        match_key: input.matchKey.slice(0, 240),
        detail: input.detail ?? {},
    });
}

export function sameCalendarDay(left: string, right: string): boolean {
    return left.slice(0, 10) === right.slice(0, 10);
}

export function iftaConflictKey(input: { date: string; truck: string; state: string }): string {
    return `${input.date.slice(0, 10)}|${input.truck.trim().toLowerCase()}|${input.state.trim().toUpperCase()}`;
}
