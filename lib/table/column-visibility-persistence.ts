import type { LoadsToggleableColumnId } from '@/lib/loads/column-visibility';
import { defaultLoadsColumnVisibility, loadsColumnVisibilityFromHidden, sanitizeHiddenLoadsColumns } from '@/lib/loads/column-visibility';
import type { LoadsColumnVisibility } from '@/lib/loads/column-visibility';

export function columnVisibilityLocalStorageKey(tableId: string, userId: string, tenantId: string): string {
    return `tevu:table-col-hidden:v1:${tableId}:${userId}:${tenantId}`;
}

export function readColumnVisibilityFromLocalStorage(tableId: string, userId: string, tenantId: string): LoadsColumnVisibility | null {
    if (typeof window === 'undefined') {
        return null;
    }
    try {
        const raw = window.localStorage.getItem(columnVisibilityLocalStorageKey(tableId, userId, tenantId));
        if (!raw) {
            return null;
        }
        const json: unknown = JSON.parse(raw);
        if (!Array.isArray(json)) {
            return null;
        }
        const hidden = sanitizeHiddenLoadsColumns(json as string[]);
        if (!hidden) {
            return null;
        }
        return loadsColumnVisibilityFromHidden(hidden);
    } catch {
        return null;
    }
}

export function writeColumnVisibilityToLocalStorage(tableId: string, userId: string, tenantId: string, visibility: LoadsColumnVisibility): void {
    if (typeof window === 'undefined') {
        return;
    }
    const hidden = sanitizeHiddenLoadsColumns(
        Object.entries(visibility)
            .filter(([, visible]) => !visible)
            .map(([id]) => id as LoadsToggleableColumnId),
    );
    const key = columnVisibilityLocalStorageKey(tableId, userId, tenantId);
    try {
        if (!hidden) {
            window.localStorage.removeItem(key);
            return;
        }
        window.localStorage.setItem(key, JSON.stringify(hidden));
    } catch {
        /* quota / private mode */
    }
}