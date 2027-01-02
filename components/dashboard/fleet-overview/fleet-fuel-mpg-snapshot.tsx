'use client';

import { useFleetDashboardPeriod } from '@/components/dashboard/fleet-overview/fleet-dashboard-period';
import { FleetPeriodNote } from '@/components/dashboard/fleet-overview/fleet-period-note';
import FuelPriceSparkline from '@/components/dashboard/fleet-overview/fuel-price-sparkline';
import IconDroplet from '@/components/icon/icon-droplet';
import IconTrendingUp from '@/components/icon/icon-trending-up';
import { formatNationalPeriodChangeLabel } from '@/lib/fuel/calculations';
import { formatKpiGallons } from '@/lib/fleet-overview/empty-period';
import { fuelCostShareHeadline, formatAvgPriceLabel, formatMpgLabel, formatNationalPriceLabel, vsNationalBadgeForSlice } from '@/lib/fuel/format';
import { FUEL_MPG_SNAPSHOT_TITLE, type FuelMpgSnapshot, type FuelSnapshotPeriod } from '@/lib/fuel/types';
import type { FleetDashboardPeriod } from '@/lib/time/tenant-timezone';
import Link from 'next/link';
import { useMemo } from 'react';

function FuelStatTile({ value, label, valueClassName }: { value: string; label: string; valueClassName?: string }) {
    return (
        <div className="flex min-h-[64px] min-w-0 flex-col items-center justify-center rounded-md border border-[#e0e6ed] bg-[#f6f8fa] px-1 py-2 text-center dark:border-[#1b2e4b] dark:bg-[#1b2e4b]/40 lg:min-h-[70px]">
            <div className={`truncate text-[15px] font-extrabold tabular-nums leading-none lg:text-lg ${valueClassName ?? 'text-black dark:text-white-light'}`}>{value}</div>
            <div className="mt-1.5 text-[11px] font-semibold text-[#888ea8] lg:text-xs">{label}</div>
        </div>
    );
}

function dashboardPeriodToFuelSlice(period: FleetDashboardPeriod): FuelSnapshotPeriod {
    return period;
}

export default function FleetFuelMpgSnapshot({ snapshot }: { snapshot: FuelMpgSnapshot }) {
    const { period } = useFleetDashboardPeriod();
    const fuelPeriod = dashboardPeriodToFuelSlice(period);
    const slice = snapshot.byPeriod[fuelPeriod] ?? snapshot.byPeriod.ytd;
    const badge = useMemo(() => vsNationalBadgeForSlice(slice), [slice]);
    const periodChange = formatNationalPeriodChangeLabel(slice.nationalPeriodDeltaCents, period);

    const badgeClass =
        badge.tone === 'below'
            ? 'bg-success-light text-success'
            : badge.tone === 'above'
              ? 'bg-danger-light text-danger'
              : 'bg-white-dark/10 text-white-dark';

    const trendClass = periodChange.tone === 'success' ? 'text-success' : periodChange.tone === 'danger' ? 'text-danger' : 'text-white-dark';
    const trendDown = slice.nationalTrend === 'down';

    return (
        <section className="min-w-0" aria-label="Fuel and MPG snapshot">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                    <IconDroplet className="h-[18px] w-[18px] shrink-0 text-primary lg:h-5 lg:w-5" />
                    <h6 className="text-[15px] font-bold text-black dark:text-white-light lg:text-base">{FUEL_MPG_SNAPSHOT_TITLE}</h6>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                    <Link href="/fuel" className="text-xs font-semibold text-primary hover:underline">
                        View Fuel
                    </Link>
                </div>
            </div>

            <FleetPeriodNote text={slice.emptyNote} />

            <div className="grid grid-cols-3 gap-2.5">
                <FuelStatTile value={formatKpiGallons(slice.gallons)} label="Diesel gallons" />
                <FuelStatTile value={formatAvgPriceLabel(slice.avgPricePerGallon)} label="Avg Price" valueClassName="text-primary" />
                <FuelStatTile value={formatMpgLabel(slice.mpg)} label="MPG" valueClassName="text-success" />
            </div>

            <div className="mt-3 grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,88px)] items-center gap-2 rounded-md bg-[#f8f9fa] px-3 py-2 dark:bg-[#1b2e4b]/40 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,96px)]">
                <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-[#888ea8]">U.S. National Avg</p>
                    <p className="text-[13px] font-bold tabular-nums text-black dark:text-white-light">{formatNationalPriceLabel(slice.nationalAvgPerGallon)}</p>
                    <span className={`mt-1.5 inline-flex h-5 max-w-full items-center rounded px-1.5 text-[11px] font-semibold tabular-nums ${badgeClass}`}>{badge.label}</span>
                </div>
                <div className="flex min-w-0 flex-col items-center justify-center">
                    <FuelPriceSparkline national={slice.sparklineNational} company={slice.sparklineCompany} />
                    <div className="mt-1 flex items-center gap-3 text-[9px] font-semibold lg:text-[10px]">
                        <span className="inline-flex items-center gap-1 text-primary">
                            <span className="inline-block h-0 w-3 border-t-2 border-primary" />
                            You
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#888ea8]">
                            <span className="inline-block h-0 w-3 border-t border-dashed border-[#888ea8]" />
                            Nat&apos;l
                        </span>
                    </div>
                </div>
                <div className="flex items-center justify-end gap-1 text-right">
                    <IconTrendingUp className={`h-5 w-5 shrink-0 ${trendClass} ${trendDown ? 'rotate-180 scale-x-[-1]' : ''}`} />
                    <span className={`text-[11px] font-bold tabular-nums leading-tight ${trendClass}`}>{periodChange.label}</span>
                </div>
            </div>

            <div className="mt-3 min-w-0">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#3b3f5c] dark:text-white-dark">Fuel Cost Share</span>
                    <span className="font-bold tabular-nums text-black dark:text-white-light">{fuelCostShareHeadline(slice)}</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#eef0f6] dark:bg-white-dark/15">
                    <div className="h-full rounded-full bg-[#e2a03f] transition-[width]" style={{ width: `${Math.min(100, Math.max(0, slice.fuelCostSharePct))}%` }} />
                </div>
            </div>
        </section>
    );
}