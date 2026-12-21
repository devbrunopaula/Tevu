import { DISPATCH_COLUMN_WIDTH, LOADS_TABLE_PREVIEW_COLUMNS, type DispatchColumn } from '@/lib/loads/dispatch';
import type { ColumnWidthDef } from '@/lib/table/column-width-persistence';

/** Loads dispatch columns that support drag-to-resize (seven-column slice). */
export const LOADS_DISPATCH_RESIZABLE_COLUMN_IDS = LOADS_TABLE_PREVIEW_COLUMNS;

export type LoadsResizableColumnId = (typeof LOADS_DISPATCH_RESIZABLE_COLUMN_IDS)[number];

const MIN_MAX: Record<LoadsResizableColumnId, Pick<ColumnWidthDef, 'minWidth' | 'maxWidth'>> = {
    freightBill: { minWidth: 72, maxWidth: 200 },
    status: { minWidth: 88, maxWidth: 168 },
    agent: { minWidth: 44, maxWidth: 88 },
    driver: { minWidth: 72, maxWidth: 168 },
    pickup: { minWidth: 118, maxWidth: 240 },
    delivery: { minWidth: 118, maxWidth: 240 },
    rpm: { minWidth: 56, maxWidth: 104 },
};

export const LOADS_DISPATCH_COLUMN_WIDTH_DEFS: ColumnWidthDef[] = LOADS_DISPATCH_RESIZABLE_COLUMN_IDS.map((id) => ({
    id,
    defaultWidth: DISPATCH_COLUMN_WIDTH[id as DispatchColumn],
    ...MIN_MAX[id],
}));

export function isLoadsResizableColumn(id: string): id is LoadsResizableColumnId {
    return (LOADS_DISPATCH_RESIZABLE_COLUMN_IDS as readonly string[]).includes(id);
}

export const LOADS_DISPATCH_TABLE_ID = 'loads-dispatch';