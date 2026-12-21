'use client';

import IconCaretDown from '@/components/icon/icon-caret-down';
import IconMapPin from '@/components/icon/icon-map-pin';
import Link from 'next/link';
import { useState } from 'react';
import { stateProfitTone, type FleetStateProfit, type FleetStateProfitTone } from '@/lib/fleet-overview/metrics';
import { US_CONTIGUOUS_STATE_PATHS, US_MAP_VIEW_BOX } from './us-state-paths';

const TONE_FILL: Record<Exclude<FleetStateProfitTone, 'empty'>, string> = {
    strong: '#00AB55',
    average: '#E2A03F',
    weak: '#E7515A',
};

const STATE_NAMES: Record<string, string> = {
    AL: 'Alabama',
    AZ: 'Arizona',
    AR: 'Arkansas',
    CA: 'California',
    CO: 'Colorado',
    CT: 'Connecticut',
    DE: 'Delaware',
    FL: 'Florida',
    GA: 'Georgia',
    IA: 'Iowa',
    ID: 'Idaho',
    IL: 'Illinois',
    IN: 'Indiana',
    KS: 'Kansas',
    KY: 'Kentucky',
    LA: 'Louisiana',
    MA: 'Massachusetts',
    MD: 'Maryland',
    ME: 'Maine',
    MI: 'Michigan',
    MN: 'Minnesota',
    MO: 'Missouri',
    MS: 'Mississippi',
    MT: 'Montana',
    NC: 'North Carolina',
    ND: 'North Dakota',
    NE: 'Nebraska',
    NH: 'New Hampshire',
    NJ: 'New Jersey',
    NM: 'New Mexico',
    NV: 'Nevada',
    NY: 'New York',
    OH: 'Ohio',
    OK: 'Oklahoma',
    OR: 'Oregon',
    PA: 'Pennsylvania',
    RI: 'Rhode Island',
    SC: 'South Carolina',
    SD: 'South Dakota',
    TN: 'Tennessee',
    TX: 'Texas',
    UT: 'Utah',
    VA: 'Virginia',
    VT: 'Vermont',
    WA: 'Washington',
    WI: 'Wisconsin',
    WV: 'West Virginia',
    WY: 'Wyoming',
};

export default function FleetMiniProfitMap({ states }: { states: FleetStateProfit[] }) {
    const byCode = new Map(states.map((state) => [state.code, state]));
    const [zoom, setZoom] = useState(1);

    return (
        <div className="panel flex h-full min-h-[240px] flex-col border border-[#e0e6ed] !p-0 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b]">
            <div className="flex items-center justify-between border-b border-[#e0e6ed] px-4 py-3 dark:border-[#1b2e4b]">
                <div className="flex items-center gap-2">
                    <IconMapPin className="h-5 w-5 text-primary" />
                    <h5 className="text-lg font-semibold text-black dark:text-white-light">Profit Map</h5>
                </div>
                <Link href="/profit-map" className="btn btn-outline-primary btn-sm">
                    More
                </Link>
            </div>
            <div className="relative flex flex-1 flex-col bg-[#fbfcff] px-3 pb-12 pt-2 dark:bg-[#0e1726]/40">
                <div className="overflow-hidden">
                <svg viewBox={US_MAP_VIEW_BOX} className="mx-auto h-[148px] w-full origin-center lg:h-[168px]" style={{ transform: `scale(${zoom})` }} role="img" aria-label="United States profit map">
                    {US_CONTIGUOUS_STATE_PATHS.map((state) => {
                        const profit = byCode.get(state.code);
                        const tone = stateProfitTone(profit?.avgRpm ?? null);
                        const name = STATE_NAMES[state.code] ?? state.code;
                        const fill = tone === 'empty' ? undefined : TONE_FILL[tone];
                        return (
                            <a key={state.code} href={`/profit-map?state=${state.code}`} aria-label={`${name} (${state.code})`}>
                                <path
                                    d={state.d}
                                    fill={fill}
                                    className={tone === 'empty' ? 'fill-[#E0E6ED] dark:fill-[#253554]' : undefined}
                                    stroke="#ffffff"
                                    strokeWidth={1.2}
                                    strokeLinejoin="round"
                                />
                            </a>
                        );
                    })}
                </svg>
                </div>
                <ul className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-semibold text-[#64748b]">
                    <LegendDot className="bg-[#00AB55]" label="Strong" />
                    <LegendDot className="bg-[#E2A03F]" label="Average" />
                    <LegendDot className="bg-[#E7515A]" label="Weak" />
                    <LegendDot className="bg-[#E0E6ED]" label="No loads" />
                </ul>
                <div className="absolute bottom-3 left-3">
                    <button
                        type="button"
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E0E6ED] bg-white px-2.5 py-1 text-xs font-semibold text-[#506690] shadow-sm dark:border-[#1b2e4b] dark:bg-[#0e1726]"
                    >
                        This month
                        <IconCaretDown className="h-3.5 w-3.5 opacity-70" />
                    </button>
                </div>
                <div className="absolute bottom-3 right-3 inline-flex overflow-hidden rounded-lg border border-[#E0E6ED] bg-white shadow-sm dark:border-[#1b2e4b] dark:bg-[#0e1726]">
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

function LegendDot({ className, label }: { className: string; label: string }) {
    return (
        <li className="inline-flex items-center gap-1">
            <span className={`h-2 w-2 rounded-full ${className}`} />
            {label}
        </li>
    );
}
