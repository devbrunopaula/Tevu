'use client';

import { ResizableColumnHeader } from '@/components/table/resizable-column-header';
import { usePersistentColumnWidths } from '@/hooks/use-persistent-column-widths';
import { DISPATCH_COLUMN_LABELS, agentLabel, driverLabel, isLoadStatus, type DispatchLoad } from '@/lib/loads/dispatch';
import {
    LOADS_DISPATCH_COLUMN_WIDTH_DEFS,
    LOADS_DISPATCH_RESIZABLE_COLUMN_IDS,
    LOADS_DISPATCH_TABLE_ID,
} from '@/lib/loads/resizable-table-columns';
import { LOADS_VISUAL_FIXTURE_TENANT_ID, LOADS_VISUAL_FIXTURE_USER_ID } from '@/lib/loads/visual-fixture-loads';
import { formatRpm } from '@/lib/ratecon-parser';
import { LoadsPlaceLine } from '@/components/loads/loads-place-line';
import { StatusHoverSelect } from '@/components/loads/load-workflow';

export function LoadsResizablePreviewTable({ loads }: { loads: DispatchLoad[] }) {
    const {
        getWidth,
        isCustom,
        resetWidths,
        beginResize,
        onResizeDoubleClick,
        activeResizeColumnId,
    } = usePersistentColumnWidths({
        tableId: LOADS_DISPATCH_TABLE_ID,
        userId: LOADS_VISUAL_FIXTURE_USER_ID,
        tenantId: LOADS_VISUAL_FIXTURE_TENANT_ID,
        columns: LOADS_DISPATCH_COLUMN_WIDTH_DEFS,
        syncToProfile: false,
    });

    return (
        <>
            {isCustom ? (
                <div className="mb-2 flex justify-end">
                    <button type="button" className="text-xs font-semibold text-primary hover:underline" onClick={resetWidths}>
                        Reset widths
                    </button>
                </div>
            ) : null}
            <table className="mantine-datatable-table w-max max-w-full border-collapse text-sm">
                <colgroup>
                    {LOADS_DISPATCH_RESIZABLE_COLUMN_IDS.map((key) => (
                        <col key={key} style={{ width: `${getWidth(key)}px` }} />
                    ))}
                </colgroup>
                <thead className="mantine-datatable-header">
                    <tr>
                        {LOADS_DISPATCH_RESIZABLE_COLUMN_IDS.map((key) => {
                            const thAlign = key === 'rpm' ? '!text-end' : key === 'status' || key === 'agent' ? '!text-center' : '';
                            return (
                                <th
                                    key={key}
                                    style={{ width: getWidth(key) }}
                                    className={`!border-white-light/40 !bg-[#f6f8fa] !px-2.5 !py-2.5 !text-xs !font-semibold xl:!px-4 xl:!py-3 dark:!border-[#191e3a] dark:!bg-[#1a2941] ${thAlign}`}
                                >
                                    <ResizableColumnHeader
                                        label={DISPATCH_COLUMN_LABELS[key]}
                                        resizable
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
                        <PreviewRow key={load.id} load={load} getWidth={(id) => getWidth(id)} />
                    ))}
                </tbody>
            </table>
        </>
    );
}

function PreviewRow({ load, getWidth }: { load: DispatchLoad; getWidth: (id: string) => number }) {
    const cell = '!px-2.5 !py-2.5 xl:!px-4 xl:!py-3';
    return (
        <tr className="mantine-datatable-row border-b border-white-light/40 dark:border-[#191e3a]">
            <td className={cell} style={{ width: getWidth('freightBill') }}>
                <span className="whitespace-nowrap font-mono text-xs font-bold text-black dark:text-white-light">{load.loadNumber ?? '—'}</span>
            </td>
            <td className={`${cell} text-center`} style={{ width: getWidth('status') }}>
                {isLoadStatus(load.status) ? (
                    <StatusHoverSelect value={load.status} label={`Status for ${load.loadNumber}`} onChange={() => {}} />
                ) : (
                    <span className="whitespace-nowrap text-sm font-semibold">{load.status}</span>
                )}
            </td>
            <td className={`${cell} text-center`} style={{ width: getWidth('agent') }}>
                <span className="whitespace-nowrap font-semibold text-black dark:text-white-light">{agentLabel(load.agentCode)}</span>
            </td>
            <td className={cell} style={{ width: getWidth('driver') }}>
                <span className="whitespace-nowrap text-sm font-semibold text-black dark:text-white-light">{driverLabel(load.driverName)}</span>
            </td>
            <td className={cell} style={{ width: getWidth('pickup') }}>
                <LoadsPlaceLine city={load.originCity} state={load.originState} date={load.pickupDate} timestamp={load.pickupAt} />
            </td>
            <td className={cell} style={{ width: getWidth('delivery') }}>
                <LoadsPlaceLine city={load.destinationCity} state={load.destinationState} date={load.deliveryDate} timestamp={load.deliveryAt} />
            </td>
            <td className={`${cell} text-end`} style={{ width: getWidth('rpm') }}>
                <span className="whitespace-nowrap text-sm tabular-nums">{formatRpm(load.rpm)}</span>
            </td>
        </tr>
    );
}