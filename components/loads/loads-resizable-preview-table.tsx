'use client';

import { ResizableColumnHeader } from '@/components/table/resizable-column-header';
import { CityStateNowrap } from '@/components/loads/load-route-text';
import { LoadStatusBadge, LoadStatusBar } from '@/components/loads/load-workflow';
import { useFillTableColumnWidths } from '@/hooks/use-fill-table-column-widths';
import type { useLoadsDispatchTablePreferences } from '@/hooks/use-loads-dispatch-table-preferences';
import { DISPATCH_COLUMN_LABELS, agentLabel, driverLabel, type DispatchColumn, type DispatchLoad } from '@/lib/loads/dispatch';
import {
    LOADS_DISPATCH_RESIZABLE_COLUMN_IDS,
    isLoadsResizableColumn,
    type LoadsResizableColumnId,
} from '@/lib/loads/resizable-table-columns';
import { filledTableLayoutMode, tableColumnWidthStyle } from '@/lib/table/fill-table-column-layout';
import { roundRpm } from '@/lib/ratecon-parser';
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
                    <span className="inline-flex items-center gap-2 whitespace-nowrap font-bold text-[#0e1726] dark:text-white-light">
                        <LoadStatusBar status={load.status} />
                        {load.loadNumber ?? '—'}
                    </span>
                </td>
            ) : null}
            {show('status') ? (
                <td className={`${cell} text-center`} style={colWidth('status')}>
                    <LoadStatusBadge status={load.status} />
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
                    <CityStateNowrap city={load.originCity} state={load.originState} />
                </td>
            ) : null}
            {show('delivery') ? (
                <td className={cell} style={colWidth('delivery')}>
                    <CityStateNowrap city={load.destinationCity} state={load.destinationState} />
                </td>
            ) : null}
            {show('rpm') ? (
                <td className={`${cell} text-end`} style={colWidth('rpm')}>
                    <span className="whitespace-nowrap text-[13px] font-semibold tabular-nums text-[#0e1726] dark:text-white-light">
                        {load.rpm == null || !Number.isFinite(load.rpm) ? '—' : `$${roundRpm(load.rpm).toFixed(2)}`}
                    </span>
                </td>
            ) : null}
        </tr>
    );
}