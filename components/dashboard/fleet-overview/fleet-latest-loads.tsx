'use client';

import IconBox from '@/components/icon/icon-box';
import Link from 'next/link';
import type { FleetLatestLoadRow, FleetOverviewMetrics } from '@/lib/fleet-overview/metrics';
import { FleetDotsMenu, LoadStatusBadge } from './fleet-shared';

const STATUS_BORDER: Record<string, string> = {
    booked: 'border-l-warning',
    picked_up: 'border-l-info',
    in_route: 'border-l-primary',
    delivered: 'border-l-success',
    settled: 'border-l-secondary',
};

export default function FleetLatestLoads({ metrics }: { metrics: FleetOverviewMetrics }) {
    return (
        <div className="panel !p-0">
            <div className="flex items-center justify-between border-b border-white-light px-5 py-4 dark:border-[#1b2e4b]">
                <div className="flex items-center gap-2">
                    <IconBox className="h-5 w-5 text-primary" />
                    <h5 className="text-lg font-semibold text-black dark:text-white-light">Latest Loads</h5>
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

function LatestLoadsDesktopTable({ rows }: { rows: FleetLatestLoadRow[] }) {
    return (
        <div className="table-responsive">
            <table className="table-hover w-full text-sm">
                <thead>
                    <tr className="text-white-dark">
                        <th className="!pl-5">Load #</th>
                        <th>Route</th>
                        <th className="text-center">Status</th>
                        <th className="text-center">Agent</th>
                        <th>Delivery</th>
                        <th>Truck</th>
                        <th className="!pr-5">Driver</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr key={row.id} className="text-black dark:text-white-dark">
                            <td className={`!pl-5 border-l-4 ${STATUS_BORDER[row.status] ?? 'border-l-white-light'}`}>
                                <Link href={`/loads/${row.id}`} className="font-bold text-primary hover:underline">
                                    {row.loadNumber}
                                </Link>
                            </td>
                            <td className="min-w-[220px] font-semibold">{row.route}</td>
                            <td className="text-center">
                                <LoadStatusBadge status={row.status} />
                            </td>
                            <td className="text-center font-semibold">{row.agent}</td>
                            <td className="whitespace-nowrap">{row.deliveryLabel}</td>
                            <td>
                                <span className="font-semibold text-primary">{row.truckLabel}</span>
                            </td>
                            <td className="!pr-5">
                                <DriverChip row={row} />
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
        <ul className="divide-y divide-white-light dark:divide-[#1b2e4b]">
            {rows.map((row) => (
                <li key={row.id} className="px-4 py-4">
                    <div className="mb-2 flex items-start justify-between gap-3">
                        <Link href={`/loads/${row.id}`} className="text-base font-bold text-primary">
                            {row.loadNumber}
                        </Link>
                        <LoadStatusBadge status={row.status} />
                    </div>
                    <p className="text-sm font-semibold text-black dark:text-white-light">{row.route}</p>
                    <LatestLoadMeta row={row} />
                </li>
            ))}
        </ul>
    );
}

function LatestLoadMeta({ row }: { row: FleetLatestLoadRow }) {
    return (
        <div className="mt-3 flex items-center justify-between gap-3">
            <div className="text-xs text-white-dark">
                <div>
                    Agent {row.agent} · {row.deliveryLabel}
                </div>
                <div className="mt-0.5 font-semibold text-primary">{row.truckLabel}</div>
            </div>
            <DriverChip row={row} />
        </div>
    );
}

function DriverChip({ row }: { row: FleetLatestLoadRow }) {
    const initials = row.driverName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('');
    return (
        <div className="flex items-center gap-2">
            {row.driverAvatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={row.driverAvatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
            ) : (
                <span className="grid h-8 w-8 place-content-center rounded-full bg-white-light text-xs font-bold text-white-dark dark:bg-dark">{initials || '—'}</span>
            )}
            <span className="hidden text-sm font-semibold xl:inline">{row.driverName}</span>
        </div>
    );
}