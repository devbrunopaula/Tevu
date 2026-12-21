'use client';

import IconMapPin from '@/components/icon/icon-map-pin';
import type { FleetOverviewMetrics } from '@/lib/fleet-overview/metrics';
import { FleetOutlineLink, FleetPeriodButton } from './fleet-shared';

type Point = [number, number];

const US_LONLAT: Point[] = [
    [-124.8, 48.4],
    [-124.6, 47.2],
    [-124.1, 46.2],
    [-124.1, 44.5],
    [-124.4, 42.0],
    [-124.3, 40.4],
    [-122.5, 37.7],
    [-121.9, 36.5],
    [-120.6, 34.4],
    [-118.4, 34.0],
    [-117.2, 32.6],
    [-114.6, 32.6],
    [-111.1, 31.3],
    [-108.2, 31.3],
    [-106.5, 31.8],
    [-103.2, 29.0],
    [-101.2, 29.7],
    [-99.2, 27.2],
    [-97.4, 25.9],
    [-94.0, 29.6],
    [-90.5, 29.2],
    [-88.8, 30.2],
    [-86.5, 30.4],
    [-84.8, 29.7],
    [-82.6, 27.8],
    [-81.7, 26.0],
    [-80.1, 25.2],
    [-81.2, 30.7],
    [-81.2, 31.9],
    [-79.2, 32.7],
    [-75.8, 34.7],
    [-75.4, 37.1],
    [-75.1, 38.6],
    [-74.0, 40.5],
    [-71.8, 41.3],
    [-70.0, 41.7],
    [-70.6, 43.0],
    [-67.0, 44.6],
    [-67.0, 45.3],
    [-69.0, 47.3],
    [-71.2, 45.2],
    [-76.2, 44.1],
    [-79.1, 43.3],
    [-82.4, 42.0],
    [-83.3, 42.0],
    [-84.8, 45.6],
    [-87.5, 46.0],
    [-89.5, 47.6],
    [-95.2, 49.0],
    [-104.0, 49.0],
    [-116.0, 49.0],
    [-123.0, 49.0],
];

const CITIES: Point[] = [
    [-87.6, 41.9],
    [-96.8, 32.8],
    [-84.4, 33.8],
    [-104.9, 39.7],
    [-118.2, 34.1],
    [-94.6, 39.1],
    [-93.2, 44.9],
    [-80.2, 25.8],
];

function project(lon: number, lat: number): Point {
    const x = ((lon + 125.2) / 59) * 560 + 20;
    const y = ((49.4 - lat) / 25.2) * 300 + 18;
    return [x, y];
}

function inside(polygon: Point[], x: number, y: number): boolean {
    let hit = false;
    for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
        const [xi, yi] = polygon[index];
        const [xj, yj] = polygon[previous];
        const crosses = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 0.00001) + xi;
        if (crosses) {
            hit = !hit;
        }
    }
    return hit;
}

const US_POLYGON = US_LONLAT.map(([lon, lat]) => project(lon, lat));

const US_DOTS: Point[] = [];
for (let y = 14; y <= 330; y += 9) {
    for (let x = 16; x <= 580; x += 9) {
        if (inside(US_POLYGON, x, y)) {
            US_DOTS.push([x, y]);
        }
    }
}

const PIN_SPOTS = CITIES.map(([lon, lat]) => project(lon, lat)).filter(([x, y]) => inside(US_POLYGON, x, y));

export default function FleetLiveTracking({ metrics }: { metrics: FleetOverviewMetrics }) {
    const showPins = metrics.liveTracking.hasLivePositions && metrics.liveTracking.inRouteCount > 0;
    const pins = showPins ? PIN_SPOTS.slice(0, Math.min(metrics.liveTracking.inRouteCount, PIN_SPOTS.length)) : [];

    return (
        <div className="panel flex h-full min-h-[280px] flex-col !rounded-2xl !p-0">
            <div className="flex items-center justify-between px-5 py-4">
                <div className="flex items-center gap-2">
                    <IconMapPin className="h-5 w-5 text-primary" />
                    <h5 className="text-base font-semibold text-black dark:text-white-light">Live Tracking</h5>
                </div>
                <FleetOutlineLink href="/loads">More</FleetOutlineLink>
            </div>
            <div className="relative min-h-[220px] flex-1 overflow-hidden">
                <svg viewBox="0 0 600 340" className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid meet" aria-hidden>
                    {US_DOTS.map(([x, y], index) => (
                        <circle key={index} cx={x} cy={y} r="1.7" className="fill-[#C9D4E8] dark:fill-[#2C3D5C]" />
                    ))}
                    {pins.map(([x, y], index) => (
                        <g key={`pin-${index}`}>
                            <circle cx={x} cy={y} r="10" fill="#4361EE" opacity="0.16">
                                <animate attributeName="r" values="6;13;6" dur="2.4s" repeatCount="indefinite" />
                                <animate attributeName="opacity" values="0.28;0.05;0.28" dur="2.4s" repeatCount="indefinite" />
                            </circle>
                            <circle cx={x} cy={y} r="6" fill="#4361EE" opacity="0.22" />
                            <circle cx={x} cy={y} r="3.2" fill="#4361EE" />
                        </g>
                    ))}
                </svg>
                {!showPins ? (
                    <div className="relative z-[1] flex h-full min-h-[220px] flex-col items-center justify-center px-6 text-center">
                        <p className="text-sm font-semibold text-black dark:text-white-light">No live truck positions yet</p>
                        <p className="mt-1 max-w-md text-xs text-white-dark">
                            GPS tracking will appear here when your ELD or telematics feed is connected. Loads in route: {metrics.liveTracking.inRouteCount}.
                        </p>
                    </div>
                ) : null}
                <div className="absolute bottom-3 left-4 z-[2]">
                    <FleetPeriodButton label="In Route" variant="pill" />
                </div>
                <div className="absolute bottom-3 right-4 z-[2] inline-flex overflow-hidden rounded-lg border border-[#E0E6ED] bg-white shadow-sm dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                    <button type="button" className="px-2.5 py-1 text-sm font-bold text-[#506690] hover:bg-[#F4F6FB] dark:hover:bg-[#1b2e4b]" aria-label="Zoom in">
                        +
                    </button>
                    <button
                        type="button"
                        className="border-l border-[#E0E6ED] px-2.5 py-1 text-sm font-bold text-[#506690] hover:bg-[#F4F6FB] dark:border-[#1b2e4b] dark:hover:bg-[#1b2e4b]"
                        aria-label="Zoom out"
                    >
                        −
                    </button>
                </div>
            </div>
        </div>
    );
}
