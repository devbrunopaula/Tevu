'use client';

import { ResizableColumnHeader } from '@/components/table/resizable-column-header';
import { LoadsPlaceLine } from '@/components/loads/loads-place-line';
import { StatusHoverSelect } from '@/components/loads/load-workflow';
import type { useLoadsDispatchTablePreferences } from '@/hooks/use-loads-dispatch-table-preferences';
import { DISPATCH_COLUMN_LABELS, agentLabel, driverLabel, isLoadStatus, type DispatchColumn, type DispatchLoad } from '@/lib/loads/dispatch';
import {
    LOADS_DISPATCH_RESIZABLE_COLUMN_IDS,
    isLoadsResizableColumn,
    type LoadsResizableColumnId,
} from '@/lib/loads/resizable-table-columns';
import { formatRpm } from '@/lib/ratecon-parser';

type TablePrefs = Pick<
    ReturnType<typeof useLoadsDispatchTablePreferences>,
    'getWidth' | 'beginResize' | 'onResizeDoubleClick' | 'activeResizeColumnId' | 'isColumnVisible'
>;

export function LoadsResizablePreviewTable({ loads, tablePrefs }: { loads: DispatchLoad[]; tablePrefs: TablePrefs }) {
    const { getWidth, beginResize, onResizeDoubleClick, activeResizeColumnId, isColumnVisible } = tablePrefs;
    const visibleColumns = LOADS_DISPATCH_RESIZABLE_COLUMN_IDS.filter((id) => isColumnVisible(id));

    return (
        <table className="mantine-datatable-table w-max max-w-full border-collapse text-sm">
            <colgroup>
                {visibleColumns.map((key) => (
                    <col key={key} style={{ width: `${getWidth(key)}px` }} />
                ))}
            </colgroup>
            <thead className="mantine-datatable-header">
                <tr>
                    {visibleColumns.map((key) => {
                        const thAlign = key === 'rpm' ? '!text-end' : key === 'status' || key === 'agent' ? '!text-center' : '';
                        return (
                            <th
                                key={key}
                                style={{ width: getWidth(key) }}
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
                    <PreviewRow key={load.id} load={load} visibleColumns={visibleColumns} getWidth={getWidth} />
                ))}
            </tbody>
        </table>
    );
}

function PreviewRow({
    load,
    visibleColumns,
    getWidth,
}: {
    load: DispatchLoad;
    visibleColumns: LoadsResizableColumnId[];
    getWidth: (id: string) => number;
}) {
    const cell = '!px-2.5 !py-2.5 xl:!px-4 xl:!py-3';
    const show = (id: DispatchColumn) => visibleColumns.includes(id as LoadsResizableColumnId);

    return (
        <tr className="mantine-datatable-row border-b border-white-light/40 dark:border-[#191e3a]">
            {show('freightBill') ? (
                <td className={cell} style={{ width: getWidth('freightBill') }}>
                    <span className="whitespace-nowrap font-mono text-xs font-bold text-black dark:text-white-light">{load.loadNumber ?? '—'}</span>
                </td>
            ) : null}
            {show('status') ? (
                <td className={`${cell} text-center`} style={{ width: getWidth('status') }}>
                    {isLoadStatus(load.status) ? (
                        <StatusHoverSelect value={load.status} label={`Status for ${load.loadNumber}`} onChange={() => {}} />
                    ) : (
                        <span className="whitespace-nowrap text-sm font-semibold">{load.status}</span>
                    )}
                </td>
            ) : null}
            {show('agent') ? (
                <td className={`${cell} text-center`} style={{ width: getWidth('agent') }}>
                    <span className="whitespace-nowrap font-semibold text-black dark:text-white-light">{agentLabel(load.agentCode)}</span>
                </td>
            ) : null}
            {show('driver') ? (
                <td className={cell} style={{ width: getWidth('driver') }}>
                    <span className="whitespace-nowrap text-sm font-semibold text-black dark:text-white-light">{driverLabel(load.driverName)}</span>
                </td>
            ) : null}
            {show('pickup') ? (
                <td className={cell} style={{ width: getWidth('pickup') }}>
                    <LoadsPlaceLine city={load.originCity} state={load.originState} date={load.pickupDate} timestamp={load.pickupAt} />
                </td>
            ) : null}
            {show('delivery') ? (
                <td className={cell} style={{ width: getWidth('delivery') }}>
                    <LoadsPlaceLine city={load.destinationCity} state={load.destinationState} date={load.deliveryDate} timestamp={load.deliveryAt} />
                </td>
            ) : null}
            {show('rpm') ? (
                <td className={`${cell} text-end`} style={{ width: getWidth('rpm') }}>
                    <span className="whitespace-nowrap text-sm tabular-nums">{formatRpm(load.rpm)}</span>
                </td>
            ) : null}
        </tr>
    );
}