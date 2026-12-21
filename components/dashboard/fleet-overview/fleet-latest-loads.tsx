'use client';

import IconBox from '@/components/icon/icon-box';
import IconCaretDown from '@/components/icon/icon-caret-down';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { FleetLatestLoadRow, FleetOverviewMetrics } from '@/lib/fleet-overview/metrics';
import type { LoadStatus } from '@/lib/loads/dispatch';
import type { KeyboardEvent, ReactNode } from 'react';
import { FleetDotsMenu, LoadStatusBadge, loadStatusBarClass } from './fleet-shared';

function openLoad(router: ReturnType<typeof useRouter>, id: string) {
    router.push(`/loads/${id}`);
}

function loadKeyDown(event: KeyboardEvent<HTMLElement>, router: ReturnType<typeof useRouter>, id: string) {
    if (event.key !== 'Enter' && event.key !== ' ') {
        return;
    }
    event.preventDefault();
    openLoad(router, id);
}

export default function FleetLatestLoads({ metrics }: { metrics: FleetOverviewMetrics }) {
    return (
        <div className="fleet-loads panel border border-[#e0e6ed] !p-0 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b]">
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
                    <div className="fleet-loads-table px-4 pb-4">
                        <LatestLoadsDesktopTable rows={metrics.latestLoads} />
                    </div>
                    <div className="fleet-loads-cards px-3 pb-3">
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
            <Link href="/loads/create" className="btn btn-primary btn-sm mt-4">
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
    const router = useRouter();
    return (
        <div className="min-w-0 overflow-x-auto">
            <table className="table-hover w-full min-w-[17.5rem] table-fixed text-[13px] [&_td]:!px-1.5 [&_td]:!py-3 [&_th]:!px-1.5 [&_th]:!py-3 [&_th]:whitespace-nowrap">
                <thead>
                    <tr>
                        <th className="w-[5.5rem] !bg-[#f6f8fa] !pl-3 dark:!bg-[#1a2941]">
                            <HeaderLabel>Load #</HeaderLabel>
                        </th>
                        <th className="fleet-loads-route w-[38%] min-w-[6.5rem] !bg-[#f6f8fa] dark:!bg-[#1a2941]">
                            <HeaderLabel>Route</HeaderLabel>
                        </th>
                        <th className="w-[6.75rem] !bg-[#f6f8fa] dark:!bg-[#1a2941]">
                            <HeaderLabel>Status</HeaderLabel>
                        </th>
                        <th className="fleet-loads-optional w-[3.5rem] !bg-[#f6f8fa] dark:!bg-[#1a2941]">
                            <HeaderLabel>Agent</HeaderLabel>
                        </th>
                        <th className="w-[7rem] !bg-[#f6f8fa] dark:!bg-[#1a2941]">
                            <HeaderLabel>Delivery</HeaderLabel>
                        </th>
                        <th className="fleet-loads-optional w-[3.75rem] !bg-[#f6f8fa] dark:!bg-[#1a2941]">
                            <HeaderLabel>Truck</HeaderLabel>
                        </th>
                        <th className="w-[4.75rem] whitespace-nowrap !bg-[#f6f8fa] !pr-3 dark:!bg-[#1a2941]">
                            <HeaderLabel>Driver</HeaderLabel>
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr
                            key={row.id}
                            className="cursor-pointer text-black dark:text-white-dark"
                            tabIndex={0}
                            role="link"
                            onClick={() => openLoad(router, row.id)}
                            onKeyDown={(event) => loadKeyDown(event, router, row.id)}
                        >
                            <td className="relative !pl-3">
                                <StatusTick status={row.status} />
                                <Link
                                    href={`/loads/${row.id}`}
                                    className="font-semibold text-black hover:text-primary hover:underline dark:text-white-light"
                                    onClick={(event) => event.stopPropagation()}
                                >
                                    {row.loadNumber}
                                </Link>
                            </td>
                            <td className="fleet-loads-route max-w-0 truncate whitespace-nowrap font-semibold text-[#3b3f5c] dark:text-white-dark">{row.route}</td>
                            <td className="overflow-hidden whitespace-nowrap">
                                <LoadStatusBadge status={row.status} />
                            </td>
                            <td className="fleet-loads-optional truncate font-semibold text-[#3b3f5c] dark:text-white-dark">{row.agent}</td>
                            <td className="truncate font-normal text-[#888ea8]">{row.deliveryLabel}</td>
                            <td className="fleet-loads-optional">
                                <span className="font-semibold text-primary">{row.truckLabel}</span>
                            </td>
                            <td className="!pr-3">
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
    const router = useRouter();
    return (
        <ul className="space-y-2.5">
            {rows.map((row) => (
                <li
                    key={row.id}
                    className="relative cursor-pointer overflow-hidden rounded-md bg-[#fbfcff] py-3 pl-4 pr-3 dark:bg-[#0e1726]/40"
                    tabIndex={0}
                    role="link"
                    onClick={() => openLoad(router, row.id)}
                    onKeyDown={(event) => loadKeyDown(event, router, row.id)}
                >
                    <span className={`absolute inset-y-0 left-0 w-1 ${loadStatusBarClass(row.status)}`} />
                    <div className="flex items-center gap-2">
                        <Link
                            href={`/loads/${row.id}`}
                            className="text-[15px] font-bold text-black dark:text-white-light"
                            onClick={(event) => event.stopPropagation()}
                        >
                            {row.loadNumber}
                        </Link>
                        <LoadStatusBadge status={row.status} />
                        <span className="ml-auto">
                            <DriverAvatar row={row} />
                        </span>
                    </div>
                    <p className="mt-1.5 whitespace-nowrap text-[13px] font-semibold text-[#3b3f5c] dark:text-white-dark">{row.route}</p>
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
