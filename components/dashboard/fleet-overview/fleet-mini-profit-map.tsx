'use client';

import IconMapPin from '@/components/icon/icon-map-pin';
import Link from 'next/link';
import { useState } from 'react';
import { useFleetDashboardPeriod } from '@/components/dashboard/fleet-overview/fleet-dashboard-period';
import { stateProfitTone, type FleetStateProfit, type FleetStateProfitTone, type FleetOverviewMetrics } from '@/lib/fleet-overview/metrics';
import { US_CONTIGUOUS_STATE_PATHS, US_MAP_VIEW_BOX } from './us-state-paths';

const TONE_FILL: Record<Exclude<FleetStateProfitTone, 'empty'>, string> = {
    strong: '#00AB55',
    average: '#E2A03F',
    weak: '#E7515A',
};

const TONE_LABEL: Record<FleetStateProfitTone, string> = {
    strong: 'Strong',
    average: 'Average',
    weak: 'Weak',
    empty: 'No loads',
};

const TONE_BADGE_CLASS: Record<FleetStateProfitTone, string> = {
    strong: 'bg-[#00AB55]/15 text-[#00AB55]',
    average: 'bg-[#E2A03F]/15 text-[#B45309] dark:text-[#E2A03F]',
    weak: 'bg-[#E7515A]/15 text-[#E7515A]',
    empty: 'bg-[#E0E6ED] text-[#64748b] dark:bg-[#253554] dark:text-[#94a3b8]',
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

export default function FleetMiniProfitMap({ metrics }: { metrics: FleetOverviewMetrics }) {
    const { period } = useFleetDashboardPeriod();
    const states = metrics.stateProfitsByPeriod?.[period] ?? metrics.stateProfits;
    const byCode = new Map(states.map((state) => [state.code, state]));
    const [hoveredCode, setHoveredCode] = useState<string | null>(null);

    const hoveredProfit = hoveredCode ? byCode.get(hoveredCode) : undefined;
    const hoveredTone: FleetStateProfitTone = hoveredCode ? stateProfitTone(hoveredProfit?.avgRpm ?? null) : 'empty';
    const hoveredName = hoveredCode ? STATE_NAMES[hoveredCode] ?? hoveredCode : null;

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
            <div
                className="relative flex flex-1 flex-col justify-between bg-[#fbfcff] px-3 pb-3 pt-2 dark:bg-[#0e1726]/40"
                onMouseLeave={() => setHoveredCode(null)}
            >
                {hoveredCode && hoveredName ? (
                    <div
                        role="status"
                        className="pointer-events-none absolute right-3 top-2.5 z-10 rounded-lg border border-[#e0e6ed] bg-white/95 px-2.5 py-1.5 shadow-md backdrop-blur-sm dark:border-[#1b2e4b] dark:bg-[#0e1726]/95"
                    >
                        <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-[#0e1726] dark:text-white-light">
                                {hoveredName} ({hoveredCode})
                            </span>
                            <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold leading-none ${TONE_BADGE_CLASS[hoveredTone]}`}>
                                {TONE_LABEL[hoveredTone]}
                            </span>
                        </div>
                        <p className="mt-0.5 text-[11px] font-semibold tabular-nums text-[#506690] dark:text-[#888ea8]">
                            {hoveredProfit && hoveredProfit.loadCount > 0 ? (
                                <>
                                    {hoveredProfit.avgRpm != null ? `$${hoveredProfit.avgRpm.toFixed(2)}/mi avg` : 'No RPM'}
                                    {' · '}
                                    {hoveredProfit.loadCount} {hoveredProfit.loadCount === 1 ? 'load' : 'loads'}
                                </>
                            ) : (
                                'No loads in this period'
                            )}
                        </p>
                    </div>
                ) : null}

                <div className="flex flex-1 items-center justify-center py-1">
                    <svg viewBox={US_MAP_VIEW_BOX} preserveAspectRatio="xMidYMid meet" className="h-auto max-h-[210px] w-full" role="img" aria-label="United States profit map">
                        {US_CONTIGUOUS_STATE_PATHS.map((state) => {
                            const profit = byCode.get(state.code);
                            const tone = stateProfitTone(profit?.avgRpm ?? null);
                            const name = STATE_NAMES[state.code] ?? state.code;
                            const fill = tone === 'empty' ? undefined : TONE_FILL[tone];
                            const isHovered = hoveredCode === state.code;
                            return (
                                <a
                                    key={state.code}
                                    href={`/profit-map?state=${state.code}`}
                                    aria-label={`${name} (${state.code})`}
                                    onMouseEnter={() => setHoveredCode(state.code)}
                                    onFocus={() => setHoveredCode(state.code)}
                                    onBlur={() => setHoveredCode((cur) => (cur === state.code ? null : cur))}
                                >
                                    <path
                                        d={state.d}
                                        fill={fill}
                                        className={`cursor-pointer transition-opacity duration-150 ${tone === 'empty' ? 'fill-[#E0E6ED] hover:fill-[#cbd5e1] dark:fill-[#253554] dark:hover:fill-[#33486f]' : 'hover:opacity-85'}`}
                                        stroke={isHovered ? '#001C56' : '#ffffff'}
                                        strokeWidth={isHovered ? 2 : 1.2}
                                        strokeLinejoin="round"
                                    />
                                </a>
                            );
                        })}
                    </svg>
                </div>
                <ul className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-semibold text-[#64748b]">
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
