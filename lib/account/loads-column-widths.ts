import type { LayoutWidthBucket } from '@/lib/table/column-width-persistence';

export const LOADS_COLUMN_WIDTHS_PROFILE_VERSION = 1 as const;

export type LoadsColumnWidthsProfile = {
    v: typeof LOADS_COLUMN_WIDTHS_PROFILE_VERSION;
    byTenant: Record<string, Partial<Record<LayoutWidthBucket, Record<string, number>>>>;
};

export function emptyLoadsColumnWidthsProfile(): LoadsColumnWidthsProfile {
    return { v: LOADS_COLUMN_WIDTHS_PROFILE_VERSION, byTenant: {} };
}

export function parseLoadsColumnWidthsProfile(raw: unknown): LoadsColumnWidthsProfile | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return null;
    }
    const value = raw as { v?: unknown; byTenant?: unknown };
    if (value.v !== LOADS_COLUMN_WIDTHS_PROFILE_VERSION) {
        return null;
    }
    if (!value.byTenant || typeof value.byTenant !== 'object' || Array.isArray(value.byTenant)) {
        return null;
    }
    const byTenant: LoadsColumnWidthsProfile['byTenant'] = {};
    for (const [tenantId, buckets] of Object.entries(value.byTenant as Record<string, unknown>)) {
        if (!buckets || typeof buckets !== 'object' || Array.isArray(buckets)) {
            continue;
        }
        const entry: Partial<Record<LayoutWidthBucket, Record<string, number>>> = {};
        for (const bucket of ['desktop', 'tablet'] as const) {
            const widths = (buckets as Record<string, unknown>)[bucket];
            if (!widths || typeof widths !== 'object' || Array.isArray(widths)) {
                continue;
            }
            const clean: Record<string, number> = {};
            for (const [colId, px] of Object.entries(widths as Record<string, unknown>)) {
                if (typeof px === 'number' && Number.isFinite(px) && px > 0) {
                    clean[colId] = Math.round(px);
                }
            }
            if (Object.keys(clean).length > 0) {
                entry[bucket] = clean;
            }
        }
        if (Object.keys(entry).length > 0) {
            byTenant[tenantId] = entry;
        }
    }
    return { v: LOADS_COLUMN_WIDTHS_PROFILE_VERSION, byTenant };
}

export function readLoadsColumnWidthsForBucket(profile: LoadsColumnWidthsProfile | null, tenantId: string, bucket: LayoutWidthBucket): Record<string, number> | null {
    const tenant = profile?.byTenant[tenantId];
    const widths = tenant?.[bucket];
    if (!widths || Object.keys(widths).length === 0) {
        return null;
    }
    return { ...widths };
}

export function patchLoadsColumnWidthsProfile(
    profile: LoadsColumnWidthsProfile | null,
    tenantId: string,
    bucket: LayoutWidthBucket,
    overrides: Record<string, number> | null,
): LoadsColumnWidthsProfile {
    const base = profile ?? emptyLoadsColumnWidthsProfile();
    const next: LoadsColumnWidthsProfile = {
        v: LOADS_COLUMN_WIDTHS_PROFILE_VERSION,
        byTenant: { ...base.byTenant },
    };
    const tenant = { ...(next.byTenant[tenantId] ?? {}) };
    if (!overrides || Object.keys(overrides).length === 0) {
        delete tenant[bucket];
    } else {
        tenant[bucket] = { ...overrides };
    }
    if (Object.keys(tenant).length === 0) {
        delete next.byTenant[tenantId];
    } else {
        next.byTenant[tenantId] = tenant;
    }
    return next;
}