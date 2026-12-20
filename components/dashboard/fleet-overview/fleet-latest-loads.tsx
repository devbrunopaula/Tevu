'use client';

import IconBox from '@/components/icon/icon-box';
import IconCaretDown from '@/components/icon/icon-caret-down';
import Link from 'next/link';
import type { FleetLatestLoadRow, FleetOverviewMetrics } from '@/lib/fleet-overview/metrics';
import type { LoadStatus } from '@/lib/loads/dispatch';
import type { ReactNode } from 'react';
import { FleetDotsMenu, LoadStatusBadge, loadStatusBarClass } from './fleet-shared';

export default function FleetLatestLoads({ metrics }: { metrics: FleetOverviewMetrics }) {
    return (
        <div className="panel border border-[#e0e6ed] !p-0 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b]">
            <div className="flex items-center justify-between px-5 py-4">
                <div className="flex items-center gap-2">
                    <IconBox className="h-5 w-5 text-primary" />
                    <h5 className="text-[17px] font-bold text-black dark:text-white-light">Latest Loads</h5>
                </div>
                <div className="flex items-center gap-2">
                    <Link href="/loads" className="btn btn-outline-primary btn-sm">
                        View All
                    </Link>
                    <FleetDotsMenu items={['Sort by delivery', 'Sort by status']} />
                </div>
            </div>

            {metrics.latestLoads.length === 0 ? (
                <LatestLoadsEmpty />
            ) : (
                <>
                    <div className="hidden px-5 pb-4 lg:block">
                        <LatestLoadsDesktopTable rows={metrics.latestLoads} />
                    </div>
                    <div className="px-3 pb-3 lg:hidden">
                        <LatestLoadsMobileList rows={metrics.latestLoads} />
                    </div>
                </>
            )}
        </div>
    );
}

function LatestLoadsEmpty() {
    return (
        <div className="px-5 py-10 text-center">
            <p className="text-sm font-semibold text-black dark:text-white-light">No loads yet</p>
            <p className="mt-1 text-xs text-white-dark">Import a rate confirmation or add a load to see activity here.</p>
            <Link href="/loads/import" className="btn btn-primary btn-sm mt-4">
                + New Load
            </Link>
        </div>
    );
}

function HeaderLabel({ children }: { children: ReactNode }) {
    return (
        <span className="inline-flex items-center gap-1 text-[13px] font-bold text-black dark:text-white-light">
            {children}
            <IconCaretDown className="h-2.5 w-2.5 text-[#888ea8]" />
        </span>
    );
}

function LatestLoadsDesktopTable({ rows }: { rows: FleetLatestLoadRow[] }) {
    return (
        <div className="table-responsive">
            <table className="table-hover w-full text-[13px] [&_td]:!px-2.5 [&_td]:!py-3 [&_th]:!px-2.5 [&_th]:!py-3">
                <thead>
                    <tr>
                        <th className="!bg-[#f6f8fa] !pl-4 dark:!bg-[#1a2941]">
                            <HeaderLabel>Load #</HeaderLabel>
                        </th>
                        <th className="!bg-[#f6f8fa] dark:!bg-[#1a2941]">
                            <HeaderLabel>Route</HeaderLabel>
                        </th>
                        <th className="!bg-[#f6f8fa] dark:!bg-[#1a2941]">
                            <HeaderLabel>Status</HeaderLabel>
                        </th>
                        <th className="!bg-[#f6f8fa] dark:!bg-[#1a2941]">
                            <HeaderLabel>Agent</HeaderLabel>
                        </th>
                        <th className="!bg-[#f6f8fa] dark:!bg-[#1a2941]">
                            <HeaderLabel>Delivery</HeaderLabel>
                        </th>
                        <th className="!bg-[#f6f8fa] dark:!bg-[#1a2941]">
                            <HeaderLabel>Truck</HeaderLabel>
                        </th>
                        <th className="!bg-[#f6f8fa] !pr-4 dark:!bg-[#1a2941]">
                            <HeaderLabel>Driver</HeaderLabel>
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr key={row.id} className="text-black dark:text-white-dark">
                            <td className="relative !pl-4">
                                <StatusTick status={row.status} />
                                <Link href={`/loads/${row.id}`} className="font-semibold text-black hover:text-primary hover:underline dark:text-white-light">
                                    {row.loadNumber}
                                </Link>
                            </td>
                            <td className="whitespace-nowrap font-semibold text-[#3b3f5c] dark:text-white-dark">{row.route}</td>
                            <td>
                                <LoadStatusBadge status={row.status} />
                            </td>
                            <td className="font-semibold text-[#3b3f5c] dark:text-white-dark">{row.agent}</td>
                            <td className="whitespace-nowrap font-normal text-[#888ea8]">{row.deliveryLabel}</td>
                            <td>
                                <span className="font-semibold text-primary">{row.truckLabel}</span>
                            </td>
                            <td className="!pr-4">
                                <DriverAvatar row={row} />
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function LatestLoadsMobileList({ rows }: { rows: FleetLatestLoadRow[] }) {
    return (
        <ul className="space-y-2.5">
            {rows.map((row) => (
                <li key={row.id} className="relative overflow-hidden rounded-md bg-[#fbfcff] py-3 pl-4 pr-3 dark:bg-[#0e1726]/40">
                    <span className={`absolute inset-y-0 left-0 w-1 ${loadStatusBarClass(row.status)}`} />
                    <div className="flex items-center gap-2">
                        <Link href={`/loads/${row.id}`} className="text-[15px] font-bold text-black dark:text-white-light">
                            {row.loadNumber}
                        </Link>
                        <LoadStatusBadge status={row.status} />
                        <span className="ml-auto">
                            <DriverAvatar row={row} />
                        </span>
                    </div>
                    <p className="mt-1.5 text-[13px] font-semibold text-[#3b3f5c] dark:text-white-dark">{row.route}</p>
                    <p className="mt-1 text-xs text-[#888ea8]">
                        Agent {row.agent} · {row.deliveryLabel} · {row.truckLabel}
                    </p>
                </li>
            ))}
        </ul>
    );
}

function StatusTick({ status }: { status: LoadStatus }) {
    return <span className={`absolute left-0 top-1/2 h-6 w-[3px] -translate-y-1/2 rounded-sm ${loadStatusBarClass(status)}`} />;
}

function DriverAvatar({ row }: { row: FleetLatestLoadRow }) {
    const initials = row.driverName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('');
    if (row.driverAvatarUrl) {
        // eslint-disable-next-line @next/next/no-img-element
        return <img src={row.driverAvatarUrl} alt="" className="h-7 w-7 rounded-full object-cover" />;
    }
    return <span className="grid h-7 w-7 place-content-center rounded-full bg-[#e0e6ed] text-[10px] font-bold text-[#3b3f5c] dark:bg-dark dark:text-white-dark">{initials || '—'}</span>;
}
