import type { AppRole } from '@/lib/auth/access';
import { DISPATCH_COLUMN_LABELS, type DispatchColumn } from '@/lib/loads/dispatch';
import { canSeeLoadsFinancialColumns } from '@/lib/loads/navigation';

export const LOADS_ANCHOR_COLUMN = 'freightBill' as const satisfies DispatchColumn;

/** Columns users can show/hide in the Filter modal (Freight Bill # is always on). */
export const LOADS_TOGGLEABLE_COLUMNS = ['status', 'agent', 'driver', 'pickup', 'delivery', 'rpm'] as const satisfies readonly DispatchColumn[];

export type LoadsToggleableColumnId = (typeof LOADS_TOGGLEABLE_COLUMNS)[number];

export const LOADS_FILTER_COLUMN_ROWS = [LOADS_ANCHOR_COLUMN, ...LOADS_TOGGLEABLE_COLUMNS] as const;

export type LoadsColumnVisibility = Record<LoadsToggleableColumnId, boolean>;

export function defaultLoadsColumnVisibility(): LoadsColumnVisibility {
    return {
        status: true,
        agent: true,
        driver: true,
        pickup: true,
        delivery: true,
        rpm: true,
    };
}

export function loadsColumnPickerLabel(columnId: typeof LOADS_FILTER_COLUMN_ROWS[number]): string {
    return DISPATCH_COLUMN_LABELS[columnId];
}

export function isLoadsToggleableColumn(id: string): id is LoadsToggleableColumnId {
    return (LOADS_TOGGLEABLE_COLUMNS as readonly string[]).includes(id);
}

export function hiddenLoadsToggleableColumns(visibility: LoadsColumnVisibility): LoadsToggleableColumnId[] {
    return LOADS_TOGGLEABLE_COLUMNS.filter((id) => !visibility[id]);
}

export function loadsColumnVisibilityFromHidden(hidden: readonly string[] | null | undefined): LoadsColumnVisibility {
    const base = defaultLoadsColumnVisibility();
    if (!hidden?.length) {
        return base;
    }
    const hiddenSet = new Set(hidden);
    for (const id of LOADS_TOGGLEABLE_COLUMNS) {
        if (hiddenSet.has(id)) {
            base[id] = false;
        }
    }
    return base;
}

export function sanitizeHiddenLoadsColumns(hidden: readonly string[] | null | undefined): LoadsToggleableColumnId[] | null {
    if (!hidden?.length) {
        return null;
    }
    const valid = hidden.filter(isLoadsToggleableColumn);
    if (valid.length === 0) {
        return null;
    }
    const defaults = defaultLoadsColumnVisibility();
    const visibility = loadsColumnVisibilityFromHidden(valid);
    if (!loadsColumnVisibilityDiffersFromDefault(visibility)) {
        return null;
    }
    return hiddenLoadsToggleableColumns(visibility);
}

export function loadsColumnVisibilityDiffersFromDefault(visibility: LoadsColumnVisibility): boolean {
    const defaults = defaultLoadsColumnVisibility();
    return LOADS_TOGGLEABLE_COLUMNS.some((id) => visibility[id] !== defaults[id]);
}

export function isLoadsColumnOfferedInPicker(columnId: DispatchColumn, role: AppRole | null | undefined): boolean {
    if (columnId === LOADS_ANCHOR_COLUMN) {
        return true;
    }
    if (!isLoadsToggleableColumn(columnId)) {
        return false;
    }
    if (columnId === 'rpm' && !canSeeLoadsFinancialColumns(role)) {
        return false;
    }
    return true;
}

export function isDispatchDataColumnVisible(columnId: DispatchColumn, visibility: LoadsColumnVisibility, role: AppRole | null | undefined): boolean {
    if (columnId === 'freightBill') {
        return true;
    }
    if (isLoadsToggleableColumn(columnId)) {
        if (columnId === 'rpm' && !canSeeLoadsFinancialColumns(role)) {
            return false;
        }
        return visibility[columnId];
    }
    return true;
}