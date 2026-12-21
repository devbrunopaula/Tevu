'use client';

import IconMapPin from '@/components/icon/icon-map-pin';
import type { FleetOverviewMetrics } from '@/lib/fleet-overview/metrics';
import { useState } from 'react';
import FleetProfitMap from './fleet-profit-map';
import { FleetOutlineLink, FleetPeriodButton } from './fleet-shared';

export default function FleetLiveTracking({ metrics }: { metrics: FleetOverviewMetrics }) {
    const [zoom, setZoom] = useState(1);
    const hasProfit = metrics.stateProfit.some((row) => row.loadCount > 0);

    return (
        <div className="panel flex h-full min-h-[280px] flex-col !rounded-2xl !p-0">
            <div className="flex items-center justify-between px-5 py-4">
                <div className="flex items-center gap-2">
                    <IconMapPin className="h-5 w-5 text-primary" />
                    <h5 className="text-base font-semibold text-black dark:text-white-light">Profit Map</h5>
                </div>
                <FleetOutlineLink href="/profit-map">More</FleetOutlineLink>
            </div>
            <div className="relative min-h-[220px] flex-1 overflow-hidden">
                <div className="absolute inset-0 px-3 pb-12 pt-1" style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}>
                    <FleetProfitMap stateProfit={metrics.stateProfit} />
                </div>
                {!hasProfit ? <p className="pointer-events-none absolute left-4 top-2 z-[1] text-xs font-semibold text-[#888ea8]">No load profit by state this month</p> : null}
                <div className="absolute bottom-3 left-4 z-[2]">
                    <FleetPeriodButton label="This month" variant="pill" />
                </div>
                <div className="absolute bottom-3 right-4 z-[2] inline-flex overflow-hidden rounded-lg border border-[#E0E6ED] bg-white shadow-sm dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                    <button
                        type="button"
                        className="px-2.5 py-1 text-sm font-bold text-[#506690] hover:bg-[#F4F6FB] dark:hover:bg-[#1b2e4b]"
                        aria-label="Zoom in"
                        onClick={() => setZoom((value) => Math.min(2.2, Number((value + 0.25).toFixed(2))))}
                    >
                        +
                    </button>
                    <button
                        type="button"
                        className="border-l border-[#E0E6ED] px-2.5 py-1 text-sm font-bold text-[#506690] hover:bg-[#F4F6FB] dark:border-[#1b2e4b] dark:hover:bg-[#1b2e4b]"
                        aria-label="Zoom out"
                        onClick={() => setZoom((value) => Math.max(1, Number((value - 0.25).toFixed(2))))}
                    >
                        −
                    </button>
                </div>
            </div>
        </div>
    );
}
