'use client';

import IconBox from '@/components/icon/icon-box';
import IconCaretDown from '@/components/icon/icon-caret-down';
import Link from 'next/link';
import type { FleetLatestLoadRow, FleetOverviewMetrics } from '@/lib/fleet-overview/metrics';
import { FleetDotsMenu, FleetOutlineLink, LoadStatusBadge, loadStatusAccent } from './fleet-shared';

const COLUMNS = ['Load #', 'Route', 'Status', 'Agent', 'Delivery', 'Truck', 'Driver'] as const;

export default function FleetLatestLoads({ metrics }: { metrics: FleetOverviewMetrics }) {
    return (
        <div className="panel !rounded-2xl !p-0">
            <div className="flex items-center justify-between px-5 py-4">
                <div className="flex items-center gap-2">
                    <IconBox className="h-5 w-5 text-primary" />
                    <h5 className="text-base font-semibold text-black dark:text-white-light">Latest Loads</h5>
                </div>
                <div className="flex items-center gap-1.5">
                    <FleetOutlineLink href="/loads">View All</FleetOutlineLink>
                    <FleetDotsMenu items={['Sort by delivery', 'Sort by status']} />
                </div>
            </div>

            {metrics.latestLoads.length === 0 ? (
                <LatestLoadsEmpty />
            ) : (
                <>
                    <div className="hidden lg:block">
                        <LatestLoadsDesktopTable rows={metrics.latestLoads} />
                    </div>
                    <div className="lg:hidden">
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

function ColumnLabel({ label, align = 'left' }: { label: string; align?: 'left' | 'center' | 'right' }) {
    const alignClass = align === 'center' ? 'justify-center' : align === 'right' ? 'justify-end' : 'justify-start';
    return (
        <span className={`inline-flex items-center gap-1 ${alignClass}`}>
            {label}
            <IconCaretDown className="h-3 w-3 opacity-60" />
        </span>
    );
}

function LatestLoadsDesktopTable({ rows }: { rows: FleetLatestLoadRow[] }) {
    return (
        <div className="table-responsive">
            <table className="table-hover w-full text-[13px]">
                <thead>
                    <tr className="!bg-transparent text-xs font-semibold text-[#888ea8]">
                        <th className="!bg-transparent !pl-5">
                            <ColumnLabel label={COLUMNS[0]} />
                        </th>
                        <th className="!bg-transparent">
                            <ColumnLabel label={COLUMNS[1]} />
                        </th>
                        <th className="!bg-transparent text-center">
                            <ColumnLabel label={COLUMNS[2]} align="center" />
                        </th>
                        <th className="!bg-transparent text-center">
                            <ColumnLabel label={COLUMNS[3]} align="center" />
                        </th>
                        <th className="!bg-transparent">
                            <ColumnLabel label={COLUMNS[4]} />
                        </th>
                        <th className="!bg-transparent">
                            <ColumnLabel label={COLUMNS[5]} />
                        </th>
                        <th className="!bg-transparent !pr-5 text-right">
                            <ColumnLabel label={COLUMNS[6]} align="right" />
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr key={row.id} className="text-black dark:text-white-dark">
                            <td className="relative !pl-5 font-bold">
                                <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full" style={{ background: loadStatusAccent(row.status) }} />
                                <Link href={`/loads/${row.id}`} className="hover:text-primary hover:underline">
                                    {row.loadNumber}
                                </Link>
                            </td>
                            <td className="whitespace-nowrap font-semibold text-[#3b3f5c] dark:text-white-dark">{row.route}</td>
                            <td className="text-center">
                                <LoadStatusBadge status={row.status} />
                            </td>
                            <td className="text-center font-semibold">{row.agent}</td>
                            <td className="whitespace-nowrap text-[#506690]">{row.deliveryLabel}</td>
                            <td className="font-semibold text-primary">{row.truckLabel}</td>
                            <td className="!pr-5">
                                <div className="flex justify-end">
                                    <DriverAvatar row={row} />
                                </div>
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
        <ul className="space-y-2.5 px-3 pb-3">
            {rows.map((row) => (
                <li key={row.id} className="relative overflow-hidden rounded-xl border border-[#EEF1F6] bg-white px-3 py-3 dark:border-[#1b2e4b] dark:bg-black">
                    <span className="absolute inset-y-0 left-0 w-[3px]" style={{ background: loadStatusAccent(row.status) }} />
                    <div className="flex items-center justify-between gap-2 pl-1.5">
                        <div className="flex min-w-0 items-center gap-2">
                            <Link href={`/loads/${row.id}`} className="text-sm font-bold text-black dark:text-white-light">
                                {row.loadNumber}
                            </Link>
                            <LoadStatusBadge status={row.status} />
                        </div>
                        <DriverAvatar row={row} />
                    </div>
                    <p className="mt-1.5 pl-1.5 text-sm font-semibold text-black dark:text-white-light">{row.route}</p>
                    <p className="mt-1 pl-1.5 text-xs text-[#888ea8]">
                        {row.agent} · {row.deliveryLabel} · <span className="font-semibold text-primary">{row.truckLabel}</span>
                    </p>
                </li>
            ))}
        </ul>
    );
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
        return <img src={row.driverAvatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" />;
    }
    return <span className="grid h-8 w-8 place-content-center rounded-full bg-[#EEF1F6] text-[11px] font-bold text-[#506690] dark:bg-dark">{initials || '—'}</span>;
}
