import { sanitizeHiddenLoadsColumns, type LoadsToggleableColumnId } from '@/lib/loads/column-visibility';
import type { LayoutWidthBucket } from '@/lib/table/column-width-persistence';

export const LOADS_TABLE_PREFERENCES_VERSION = 2 as const;
/** @deprecated use LOADS_TABLE_PREFERENCES_VERSION */
export const LOADS_COLUMN_WIDTHS_PROFILE_VERSION = LOADS_TABLE_PREFERENCES_VERSION;

export type LoadsTenantTablePreferences = Partial<Record<LayoutWidthBucket, Record<string, number>>> & {
    hiddenColumns?: LoadsToggleableColumnId[];
};

export type LoadsTablePreferencesProfile = {
    v: typeof LOADS_TABLE_PREFERENCES_VERSION | 1;
    byTenant: Record<string, LoadsTenantTablePreferences>;
};

/** @deprecated */
export type LoadsColumnWidthsProfile = LoadsTablePreferencesProfile;

export function emptyLoadsTablePreferencesProfile(): LoadsTablePreferencesProfile {
    return { v: LOADS_TABLE_PREFERENCES_VERSION, byTenant: {} };
}

export function emptyLoadsColumnWidthsProfile(): LoadsTablePreferencesProfile {
    return emptyLoadsTablePreferencesProfile();
}

function parseTenantTablePreferences(raw: unknown): LoadsTenantTablePreferences | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return null;
    }
    const value = raw as Record<string, unknown>;
    const entry: LoadsTenantTablePreferences = {};
    const hiddenRaw = value.hiddenColumns;
    if (Array.isArray(hiddenRaw)) {
        const hidden = sanitizeHiddenLoadsColumns(hiddenRaw as string[]);
        if (hidden) {
            entry.hiddenColumns = hidden;
        }
    }
    for (const bucket of ['desktop', 'tablet'] as const) {
        const widths = value[bucket];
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
    return Object.keys(entry).length > 0 ? entry : null;
}

export function parseLoadsTablePreferencesProfile(raw: unknown): LoadsTablePreferencesProfile | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return null;
    }
    const value = raw as { v?: unknown; byTenant?: unknown };
    if (value.v !== LOADS_TABLE_PREFERENCES_VERSION && value.v !== 1) {
        return null;
    }
    if (!value.byTenant || typeof value.byTenant !== 'object' || Array.isArray(value.byTenant)) {
        return null;
    }
    const byTenant: LoadsTablePreferencesProfile['byTenant'] = {};
    for (const [tenantId, tenantRaw] of Object.entries(value.byTenant as Record<string, unknown>)) {
        const parsed = parseTenantTablePreferences(tenantRaw);
        if (parsed) {
            byTenant[tenantId] = parsed;
        }
    }
    return { v: LOADS_TABLE_PREFERENCES_VERSION, byTenant };
}

export function parseLoadsColumnWidthsProfile(raw: unknown): LoadsTablePreferencesProfile | null {
    return parseLoadsTablePreferencesProfile(raw);
}

export function readLoadsColumnWidthsForBucket(
    profile: LoadsTablePreferencesProfile | null,
    tenantId: string,
    bucket: LayoutWidthBucket,
): Record<string, number> | null {
    const tenant = profile?.byTenant[tenantId];
    const widths = tenant?.[bucket];
    if (!widths || Object.keys(widths).length === 0) {
        return null;
    }
    return { ...widths };
}

export function readLoadsHiddenColumns(profile: LoadsTablePreferencesProfile | null, tenantId: string): LoadsToggleableColumnId[] | null {
    const hidden = profile?.byTenant[tenantId]?.hiddenColumns;
    return hidden?.length ? [...hidden] : null;
}

export function patchLoadsColumnWidthsProfile(
    profile: LoadsTablePreferencesProfile | null,
    tenantId: string,
    bucket: LayoutWidthBucket,
    overrides: Record<string, number> | null,
): LoadsTablePreferencesProfile {
    const base = profile ?? emptyLoadsTablePreferencesProfile();
    const next: LoadsTablePreferencesProfile = {
        v: LOADS_TABLE_PREFERENCES_VERSION,
        byTenant: { ...base.byTenant },
    };
    const tenant: LoadsTenantTablePreferences = { ...(next.byTenant[tenantId] ?? {}) };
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

export function patchLoadsHiddenColumnsProfile(
    profile: LoadsTablePreferencesProfile | null,
    tenantId: string,
    hiddenColumns: LoadsToggleableColumnId[] | null,
): LoadsTablePreferencesProfile {
    const base = profile ?? emptyLoadsTablePreferencesProfile();
    const next: LoadsTablePreferencesProfile = {
        v: LOADS_TABLE_PREFERENCES_VERSION,
        byTenant: { ...base.byTenant },
    };
    const tenant: LoadsTenantTablePreferences = { ...(next.byTenant[tenantId] ?? {}) };
    if (!hiddenColumns?.length) {
        delete tenant.hiddenColumns;
    } else {
        tenant.hiddenColumns = [...hiddenColumns];
    }
    if (Object.keys(tenant).length === 0) {
        delete next.byTenant[tenantId];
    } else {
        next.byTenant[tenantId] = tenant;
    }
    return next;
}

export function emptyProfilePayload(profile: LoadsTablePreferencesProfile): Record<string, never> | LoadsTablePreferencesProfile {
    return Object.keys(profile.byTenant).length === 0 ? {} : profile;
}