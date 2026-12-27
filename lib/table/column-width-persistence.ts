/** Layout buckets for table column widths (desktop vs tablet/iPad). */
export type LayoutWidthBucket = 'desktop' | 'tablet';

export const LAYOUT_WIDTH_BUCKET_BREAKPOINT_PX = 1200;

export type ColumnWidthDef = {
    id: string;
    defaultWidth: number;
    minWidth: number;
    maxWidth: number;
};

export function layoutWidthBucket(viewportWidth: number): LayoutWidthBucket {
    return viewportWidth >= LAYOUT_WIDTH_BUCKET_BREAKPOINT_PX ? 'desktop' : 'tablet';
}

export function clampColumnWidth(width: number, def: ColumnWidthDef): number {
    const rounded = Math.round(width);
    if (!Number.isFinite(rounded)) {
        return def.defaultWidth;
    }
    return Math.min(def.maxWidth, Math.max(def.minWidth, rounded));
}

export function defaultWidthsMap(columns: readonly ColumnWidthDef[]): Record<string, number> {
    return Object.fromEntries(columns.map((col) => [col.id, col.defaultWidth]));
}

export function resolveColumnWidths(columns: readonly ColumnWidthDef[], overrides: Partial<Record<string, number>> | null | undefined): Record<string, number> {
    const base = defaultWidthsMap(columns);
    if (!overrides) {
        return base;
    }
    const byId = new Map(columns.map((col) => [col.id, col]));
    for (const [id, value] of Object.entries(overrides)) {
        const def = byId.get(id);
        if (!def || typeof value !== 'number' || !Number.isFinite(value)) {
            continue;
        }
        base[id] = clampColumnWidth(value, def);
    }
    return base;
}

export function widthsDifferFromDefaults(columns: readonly ColumnWidthDef[], widths: Record<string, number>): boolean {
    for (const col of columns) {
        if (widths[col.id] !== col.defaultWidth) {
            return true;
        }
    }
    return false;
}

export function sanitizeStoredOverrides(columns: readonly ColumnWidthDef[], raw: unknown): Record<string, number> | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return null;
    }
    const parsed = resolveColumnWidths(columns, raw as Record<string, number>);
    if (!widthsDifferFromDefaults(columns, parsed)) {
        return null;
    }
    const out: Record<string, number> = {};
    for (const col of columns) {
        if (parsed[col.id] !== col.defaultWidth) {
            out[col.id] = parsed[col.id];
        }
    }
    return Object.keys(out).length > 0 ? out : null;
}

export function columnWidthLocalStorageKey(tableId: string, userId: string, tenantId: string, bucket: LayoutWidthBucket): string {
    return `tevu:table-col-widths:v1:${tableId}:${userId}:${tenantId}:${bucket}`;
}

export function readColumnWidthsFromLocalStorage(
    tableId: string,
    userId: string,
    tenantId: string,
    bucket: LayoutWidthBucket,
    columns: readonly ColumnWidthDef[],
): Record<string, number> | null {
    if (typeof window === 'undefined') {
        return null;
    }
    try {
        const raw = window.localStorage.getItem(columnWidthLocalStorageKey(tableId, userId, tenantId, bucket));
        if (!raw) {
            return null;
        }
        const json: unknown = JSON.parse(raw);
        return sanitizeStoredOverrides(columns, json) ? resolveColumnWidths(columns, json as Record<string, number>) : null;
    } catch {
        return null;
    }
}

export function writeColumnWidthsToLocalStorage(
    tableId: string,
    userId: string,
    tenantId: string,
    bucket: LayoutWidthBucket,
    columns: readonly ColumnWidthDef[],
    widths: Record<string, number>,
): void {
    if (typeof window === 'undefined') {
        return;
    }
    const key = columnWidthLocalStorageKey(tableId, userId, tenantId, bucket);
    const overrides = sanitizeStoredOverrides(columns, widths);
    try {
        if (!overrides) {
            window.localStorage.removeItem(key);
            return;
        }
        window.localStorage.setItem(key, JSON.stringify(overrides));
    } catch {
        /* quota / private mode */
    }
}