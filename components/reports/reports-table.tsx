'use client';

import { ResizableColumnHeader } from '@/components/table/resizable-column-header';
import { useFillTableColumnWidths } from '@/hooks/use-fill-table-column-widths';
import { usePersistentColumnWidths } from '@/hooks/use-persistent-column-widths';
import { columnDefs, NOWRAP_COLUMNS } from '@/lib/reports/table-columns';
import type { LayoutWidthBucket } from '@/lib/table/column-width-persistence';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

export type ReportsTableColumn<Id extends string> = {
    id: Id;
    label: string;
    align?: 'left' | 'right';
};

export function ReportsColumnsMenu<Id extends string>({
    columns,
    visibility,
    anchorId,
    onChange,
    onReset,
}: {
    columns: ReadonlyArray<ReportsTableColumn<Id>>;
    visibility: Record<Id, boolean>;
    anchorId: Id;
    onChange: (next: Record<Id, boolean>) => void;
    onReset: () => void;
}) {
    const [open, setOpen] = useState(false);
    const panelRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) {
            return;
        }
        const onPointer = (event: MouseEvent) => {
            if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
                setOpen(false);
            }
        };
        window.addEventListener('mousedown', onPointer);
        return () => window.removeEventListener('mousedown', onPointer);
    }, [open]);

    return (
        <div className="relative" ref={panelRef}>
            <button type="button" className="btn btn-outline-primary h-9 gap-1.5 px-3 text-xs" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
                Columns
            </button>
            {open ? (
                <div className="absolute end-0 top-[calc(100%+8px)] z-30 w-[min(320px,calc(100vw-2rem))] rounded-lg border border-[#e0e6ed] bg-white p-4 shadow-lg dark:border-[#1b2e4b] dark:bg-black">
                    <div className="mb-2 flex items-center justify-between">
                        <p className="text-[13px] font-semibold">Columns</p>
                        <button type="button" className="text-xs font-semibold text-primary" onClick={onReset}>
                            Reset Defaults
                        </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {columns.map((column) => {
                            const locked = column.id === anchorId;
                            return (
                                <label key={column.id} className={`flex items-center gap-2 text-sm font-semibold ${locked ? 'text-[#888ea8]' : ''}`}>
                                    <input
                                        type="checkbox"
                                        className="form-checkbox"
                                        checked={locked || visibility[column.id]}
                                        disabled={locked}
                                        onChange={(event) => onChange({ ...visibility, [column.id]: event.target.checked })}
                                    />
                                    {column.label}
                                    {locked ? <span className="text-[11px] font-semibold">Always on</span> : null}
                                </label>
                            );
                        })}
                    </div>
                </div>
            ) : null}
        </div>
    );
}

export function ReportsDataTable<Id extends string, Row extends { id: string }>({
    tableId,
    userId,
    tenantId,
    columns,
    rows,
    visibility,
    defaults,
    renderCell,
    footer,
    empty,
    ssrLayoutBucket,
}: {
    tableId: string;
    userId: string;
    tenantId: string;
    columns: ReadonlyArray<ReportsTableColumn<Id>>;
    rows: readonly Row[];
    visibility: Record<Id, boolean>;
    defaults: Record<Id, number>;
    renderCell: (row: Row, id: Id) => ReactNode;
    footer?: Partial<Record<Id, ReactNode>>;
    empty: string;
    ssrLayoutBucket?: LayoutWidthBucket;
}) {
    const visible = columns.filter((column) => visibility[column.id]);
    const columnKey = columns.map((column) => column.id).join(',');
    const widthDefs = useMemo(() => columnDefs(columnKey.split(',') as Id[], defaults), [columnKey, defaults]);
    const widths = usePersistentColumnWidths({
        tableId,
        userId,
        tenantId,
        columns: widthDefs,
        syncToProfile: false,
        ssrLayoutBucket,
    });
    const baseWidths = useMemo(() => {
        const out: Record<string, number> = {};
        for (const column of visible) {
            out[column.id] = widths.getWidth(column.id);
        }
        return out;
    }, [visible, widths]);
    const { containerRef, filledWidths } = useFillTableColumnWidths(
        baseWidths,
        visible.map((column) => column.id),
        widths.bucket === 'desktop' && !widths.isCustom,
        undefined,
        widths.bucket === 'tablet' && !widths.isCustom,
    );
    const sum = visible.reduce((total, column) => total + (filledWidths[column.id] ?? widths.getWidth(column.id)), 0);

    if (rows.length === 0) {
        return <p className="py-6 text-sm text-white-dark">{empty}</p>;
    }

    return (
        <div ref={containerRef} className="reports-sheet-table min-w-0 w-full overflow-x-auto">
            <table className="w-full min-w-0 table-fixed text-sm">
                <colgroup>
                    {visible.map((column) => {
                        const px = filledWidths[column.id] ?? widths.getWidth(column.id);
                        const width = sum > 0 ? `${(px / sum) * 100}%` : `${px}px`;
                        return <col key={column.id} width={width} />;
                    })}
                </colgroup>
                <thead>
                    <tr className="bg-[#f6f8fa] text-left text-xs text-white-dark dark:bg-[#1a2941]">
                        {visible.map((column) => (
                            <th key={column.id} className={`px-3 py-2 font-semibold ${column.align === 'right' ? 'text-right' : ''}`}>
                                <ResizableColumnHeader
                                    label={column.label}
                                    resizable
                                    noTruncate={NOWRAP_COLUMNS.has(column.id)}
                                    active={widths.activeResizeColumnId === column.id}
                                    onResizePointerDown={(event) => widths.beginResize(column.id, event)}
                                    onResizeDoubleClick={widths.onResizeDoubleClick}
                                />
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr key={row.id} className="border-t border-[#e0e6ed] dark:border-[#1b2e4b]">
                            {visible.map((column) => (
                                <td
                                    key={column.id}
                                    className={`overflow-hidden px-3 py-2 ${column.align === 'right' ? 'text-right tabular-nums' : ''} ${NOWRAP_COLUMNS.has(column.id) ? 'whitespace-nowrap' : ''}`}
                                >
                                    {renderCell(row, column.id)}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
                {footer ? (
                    <tfoot>
                        <tr className="border-t border-[#e0e6ed] bg-[#f6f8fa] font-bold dark:border-[#1b2e4b] dark:bg-[#1a2941]">
                            {visible.map((column) => (
                                <td key={column.id} className={`px-3 py-2 ${column.align === 'right' ? 'text-right tabular-nums' : ''}`}>
                                    {footer[column.id] ?? ''}
                                </td>
                            ))}
                        </tr>
                    </tfoot>
                ) : null}
            </table>
        </div>
    );
}

export function defaultVisibility<Id extends string>(ids: readonly Id[]): Record<Id, boolean> {
    return Object.fromEntries(ids.map((id) => [id, true])) as Record<Id, boolean>;
}

export function readVisibility<Id extends string>(key: string, ids: readonly Id[]): Record<Id, boolean> {
    const fallback = defaultVisibility(ids);
    if (typeof window === 'undefined') {
        return fallback;
    }
    try {
        const raw = window.localStorage.getItem(key);
        if (!raw) {
            return fallback;
        }
        return { ...fallback, ...(JSON.parse(raw) as Partial<Record<Id, boolean>>) };
    } catch {
        return fallback;
    }
}
