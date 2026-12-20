'use client';

import IconMapPin from '@/components/icon/icon-map-pin';
import Link from 'next/link';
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
            <div className="flex flex-1 flex-col bg-[#fbfcff] px-3 pb-3 pt-2 dark:bg-[#0e1726]/40">
                <svg viewBox={US_MAP_VIEW_BOX} className="mx-auto h-[148px] w-full lg:h-[168px]" role="img" aria-label="United States profit map">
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
                <ul className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-semibold text-[#64748b]">
                    <LegendDot className="bg-[#00AB55]" label="Strong" />
                    <LegendDot className="bg-[#E2A03F]" label="Average" />
                    <LegendDot className="bg-[#E7515A]" label="Weak" />
                    <LegendDot className="bg-[#E0E6ED]" label="No loads" />
                </ul>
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
