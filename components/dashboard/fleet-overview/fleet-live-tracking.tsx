'use client';

import IconMapPin from '@/components/icon/icon-map-pin';
import Link from 'next/link';
import type { FleetOverviewMetrics } from '@/lib/fleet-overview/metrics';
import { FleetPeriodButton } from './fleet-shared';

export default function FleetLiveTracking({ metrics }: { metrics: FleetOverviewMetrics }) {
    return (
        <div className="panel h-full !p-0">
            <div className="flex items-center justify-between border-b border-white-light px-5 py-4 dark:border-[#1b2e4b]">
                <div className="flex items-center gap-2">
                    <IconMapPin className="h-5 w-5 text-primary" />
                    <h5 className="text-lg font-semibold text-black dark:text-white-light">Live Tracking</h5>
                </div>
                <Link href="/loads" className="btn btn-outline-primary btn-sm">
                    More
                </Link>
            </div>
            <div className="relative min-h-[280px] bg-[#f9fbff] dark:bg-[#0e1726]/40">
                <div className="absolute inset-0 overflow-hidden">
                    <div className="absolute inset-0 opacity-60 dark:opacity-30" aria-hidden>
                        <svg viewBox="0 0 960 520" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
                            <defs>
                                <pattern id="fleet-map-dots" width="12" height="12" patternUnits="userSpaceOnUse">
                                    <circle cx="2" cy="2" r="1.5" className="fill-[#d8e2f2] dark:fill-[#253554]" />
                                </pattern>
                            </defs>
                            <rect width="100%" height="100%" fill="url(#fleet-map-dots)" />
                            <path
                                d="M120 190c70-40 160-50 240-30s150 80 210 40 120-30 200 10 170 30 250-10"
                                className="fill-none stroke-[#c9d7ef] dark:stroke-[#2a3f66]"
                                strokeWidth="2"
                                strokeDasharray="6 6"
                            />
                        </svg>
                    </div>
                    {!metrics.liveTracking.hasLivePositions ? (
                        <div className="relative z-[1] flex h-full min-h-[280px] flex-col items-center justify-center px-6 text-center">
                            <p className="text-sm font-semibold text-black dark:text-white-light">No live truck positions yet</p>
                            <p className="mt-1 max-w-md text-xs text-white-dark">
                                GPS tracking will appear here when your ELD or telematics feed is connected. Loads in route: {metrics.liveTracking.inRouteCount}.
                            </p>
                        </div>
                    ) : null}
                </div>
                <div className="absolute bottom-4 left-4 z-[2] flex items-center gap-3">
                    <FleetPeriodButton label="In Route" />
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-white-dark">
                        <span className="h-2 w-2 rounded-full bg-primary" />
                        In Route
                    </span>
                </div>
                <div className="absolute bottom-4 right-4 z-[2] inline-flex overflow-hidden rounded-md border border-white-light bg-white shadow-sm dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                    <button type="button" className="px-2.5 py-1 text-sm font-bold text-white-dark hover:bg-white-light/60 dark:hover:bg-[#1b2e4b]" aria-label="Zoom in">
                        +
                    </button>
                    <button type="button" className="border-l border-white-light px-2.5 py-1 text-sm font-bold text-white-dark hover:bg-white-light/60 dark:border-[#1b2e4b] dark:hover:bg-[#1b2e4b]" aria-label="Zoom out">
                        −
                    </button>
                </div>
            </div>
        </div>
    );
}