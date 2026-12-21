'use client';

import { ResizableColumnHeader } from '@/components/table/resizable-column-header';
import { LoadsPlaceLine } from '@/components/loads/loads-place-line';
import { StatusHoverSelect } from '@/components/loads/load-workflow';
import { useFillTableColumnWidths } from '@/hooks/use-fill-table-column-widths';
import type { useLoadsDispatchTablePreferences } from '@/hooks/use-loads-dispatch-table-preferences';
import { DISPATCH_COLUMN_LABELS, agentLabel, driverLabel, isLoadStatus, type DispatchColumn, type DispatchLoad } from '@/lib/loads/dispatch';
import {
    LOADS_DISPATCH_RESIZABLE_COLUMN_IDS,
    isLoadsResizableColumn,
    type LoadsResizableColumnId,
} from '@/lib/loads/resizable-table-columns';
import { filledTableLayoutMode, tableColumnWidthStyle } from '@/lib/table/fill-table-column-layout';
import { formatRpm } from '@/lib/ratecon-parser';
import { useMemo } from 'react';

type TablePrefs = Pick<
    ReturnType<typeof useLoadsDispatchTablePreferences>,
    'getWidth' | 'beginResize' | 'onResizeDoubleClick' | 'activeResizeColumnId' | 'isColumnVisible' | 'bucket' | 'isCustom'
>;

export function LoadsResizablePreviewTable({
    loads,
    tablePrefs,
    ssrTableContainerWidth,
}: {
    loads: DispatchLoad[];
    tablePrefs: TablePrefs;
    ssrTableContainerWidth?: number;
}) {
    const { getWidth, beginResize, onResizeDoubleClick, activeResizeColumnId, isColumnVisible, bucket, isCustom: widthsCustom } = tablePrefs;
    const visibleColumns = LOADS_DISPATCH_RESIZABLE_COLUMN_IDS.filter((id) => isColumnVisible(id));

    const baseWidths = useMemo(
        () => Object.fromEntries(visibleColumns.map((id) => [id, getWidth(id)])),
        [getWidth, visibleColumns],
    );

    const { containerRef, filledWidths, fillToContainer } = useFillTableColumnWidths(
        baseWidths,
        visibleColumns,
        bucket === 'desktop' && !widthsCustom,
        ssrTableContainerWidth,
        bucket === 'tablet' && !widthsCustom,
    );

    const widthFor = (id: string) => filledWidths[id] ?? getWidth(id);
    const widthSum = useMemo(() => visibleColumns.reduce((total, id) => total + widthFor(id), 0), [visibleColumns, filledWidths, getWidth]);
    const widthLayout = filledTableLayoutMode(fillToContainer);
    const colWidth = (id: string) => tableColumnWidthStyle(widthFor(id), widthSum, widthLayout);
    const tableClass =
        widthLayout === 'percent'
            ? 'mantine-datatable-table w-full border-collapse text-sm [table-layout:fixed]'
            : 'mantine-datatable-table w-full min-w-max border-collapse text-sm';

    return (
        <div ref={containerRef} className="w-full min-w-0">
            <table className={tableClass}>
                <colgroup>
                    {visibleColumns.map((key) => (
                        <col key={key} style={colWidth(key)} />
                    ))}
                </colgroup>
                <thead className="mantine-datatable-header">
                    <tr>
                        {visibleColumns.map((key) => {
                            const thAlign = key === 'rpm' ? '!text-end' : key === 'status' || key === 'agent' ? '!text-center' : '';
                            return (
                                <th
                                    key={key}
                                    style={colWidth(key)}
                                    className={`!border-white-light/40 !bg-[#f6f8fa] !px-2.5 !py-2.5 !text-xs !font-semibold xl:!px-4 xl:!py-3 dark:!border-[#191e3a] dark:!bg-[#1a2941] ${thAlign}`}
                                >
                                    <ResizableColumnHeader
                                        label={DISPATCH_COLUMN_LABELS[key]}
                                        resizable={isLoadsResizableColumn(key)}
                                        active={activeResizeColumnId === key}
                                        onResizePointerDown={(event) => beginResize(key, event)}
                                        onResizeDoubleClick={onResizeDoubleClick}
                                    />
                                </th>
                            );
                        })}
                    </tr>
                </thead>
                <tbody>
                    {loads.map((load) => (
                        <PreviewRow key={load.id} load={load} visibleColumns={visibleColumns} colWidth={colWidth} />
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function PreviewRow({
    load,
    visibleColumns,
    colWidth,
}: {
    load: DispatchLoad;
    visibleColumns: LoadsResizableColumnId[];
    colWidth: (id: string) => { width: string };
}) {
    const cell = '!px-2.5 !py-2.5 xl:!px-4 xl:!py-3';
    const show = (id: DispatchColumn) => visibleColumns.includes(id as LoadsResizableColumnId);

    return (
        <tr className="mantine-datatable-row border-b border-white-light/40 dark:border-[#191e3a]">
            {show('freightBill') ? (
                <td className={cell} style={colWidth('freightBill')}>
                    <span className="whitespace-nowrap font-mono text-xs font-bold text-black dark:text-white-light">{load.loadNumber ?? '—'}</span>
                </td>
            ) : null}
            {show('status') ? (
                <td className={`${cell} text-center`} style={colWidth('status')}>
                    {isLoadStatus(load.status) ? (
                        <StatusHoverSelect value={load.status} label={`Status for ${load.loadNumber}`} onChange={() => {}} />
                    ) : (
                        <span className="whitespace-nowrap text-sm font-semibold">{load.status}</span>
                    )}
                </td>
            ) : null}
            {show('agent') ? (
                <td className={`${cell} text-center`} style={colWidth('agent')}>
                    <span className="whitespace-nowrap font-semibold text-black dark:text-white-light">{agentLabel(load.agentCode)}</span>
                </td>
            ) : null}
            {show('driver') ? (
                <td className={cell} style={colWidth('driver')}>
                    <span className="whitespace-nowrap text-sm font-semibold text-black dark:text-white-light">{driverLabel(load.driverName)}</span>
                </td>
            ) : null}
            {show('pickup') ? (
                <td className={cell} style={colWidth('pickup')}>
                    <LoadsPlaceLine city={load.originCity} state={load.originState} date={load.pickupDate} timestamp={load.pickupAt} />
                </td>
            ) : null}
            {show('delivery') ? (
                <td className={cell} style={colWidth('delivery')}>
                    <LoadsPlaceLine city={load.destinationCity} state={load.destinationState} date={load.deliveryDate} timestamp={load.deliveryAt} />
                </td>
            ) : null}
            {show('rpm') ? (
                <td className={`${cell} text-end`} style={colWidth('rpm')}>
                    <span className="whitespace-nowrap text-sm tabular-nums">{formatRpm(load.rpm)}</span>
                </td>
            ) : null}
        </tr>
    );
}