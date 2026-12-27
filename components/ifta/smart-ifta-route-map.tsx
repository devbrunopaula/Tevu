'use client';

import { UsStateChoroplethMap } from '@/components/maps/UsStateChoroplethMap';
import type { SmartOptimizeResult } from '@/lib/ifta/smart-optimize';
import type { IRootState } from '@/store';
import { useSelector } from 'react-redux';

const STATE_STROKES = ['#4361ee', '#00ab55', '#e2a03f', '#e7515a', '#2196f3', '#805dca', '#3b3f5c'];

function strokeFor(stateCode: string): string {
    let hash = 0;
    for (const char of stateCode) {
        hash = (hash + char.charCodeAt(0)) % STATE_STROKES.length;
    }
    return STATE_STROKES[hash] ?? '#4361ee';
}

type Props = {
    result: SmartOptimizeResult | null;
};

export function SmartIftaRouteMap({ result }: Props) {
    const isDark = useSelector((state: IRootState) => state.themeConfig.isDarkMode);
    const fills: Record<string, { value: number | null; fill?: string }> = {};
    if (result) {
        for (const row of result.plan.states) {
            fills[row.stateCode] = { value: row.netPricePerGallon, fill: isDark ? '#1b3a4b' : '#eaf1ff' };
        }
    }
    const emptyFill = isDark ? '#1b2e4b' : '#e0e6ed';
    const idleFill = isDark ? '#253554' : '#eef1f6';

    return (
        <div className="overflow-hidden rounded-md border border-[#e0e6ed] bg-[#f8f9fb] dark:border-[#1b2e4b] dark:bg-[#0e1726]">
            <div className="relative h-[280px] w-full sm:h-[340px] lg:h-[420px]">
                <UsStateChoroplethMap
                    stateData={fills}
                    getFillColor={(stateCode, metric) => metric?.fill ?? (result ? idleFill : emptyFill)}
                    showLabels
                    ariaLabel="Smart IFTA route map"
                    emptyFill={emptyFill}
                />
                {result ? (
                    <svg viewBox="0 0 672 403" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
                        {result.map.segments.map((segment, index) => (
                            <polyline
                                key={`${segment.stateCode}-${index}`}
                                fill="none"
                                stroke={isDark ? '#0e1726' : '#ffffff'}
                                strokeWidth="6.2"
                                strokeLinejoin="round"
                                strokeLinecap="round"
                                points={segment.points.map((point) => `${point.x},${point.y}`).join(' ')}
                            />
                        ))}
                        {result.map.segments.map((segment, index) => (
                            <polyline
                                key={`${segment.stateCode}-color-${index}`}
                                fill="none"
                                stroke={strokeFor(segment.stateCode)}
                                strokeWidth="3.8"
                                strokeLinejoin="round"
                                strokeLinecap="round"
                                points={segment.points.map((point) => `${point.x},${point.y}`).join(' ')}
                            />
                        ))}
                        {result.map.crossings.map((crossing, index) => (
                            <g key={`${crossing.stateCode}-x-${index}`}>
                                <circle cx={crossing.x} cy={crossing.y} r="4.5" fill="#0e1726" stroke="#ffffff" strokeWidth="1.4" />
                            </g>
                        ))}
                        {result.map.fuelStops.map((stop, index) => (
                            <g key={`${stop.stateCode}-fuel-${index}`}>
                                <circle cx={stop.x} cy={stop.y} r="7" fill="#00ab55" stroke="#ffffff" strokeWidth="1.6" />
                            </g>
                        ))}
                        <circle cx={result.map.origin.x} cy={result.map.origin.y} r="5.5" fill="#4361ee" stroke="#ffffff" strokeWidth="1.6" />
                        <circle cx={result.map.destination.x} cy={result.map.destination.y} r="5.5" fill="#e7515a" stroke="#ffffff" strokeWidth="1.6" />
                    </svg>
                ) : null}
            </div>
            <div className="flex flex-wrap gap-3 border-t border-[#e0e6ed] px-3 py-2 text-[12px] text-[#888ea8] dark:border-[#1b2e4b] dark:text-[#a0a8c0]">
                <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-primary" /> Origin
                </span>
                <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-danger" /> Destination
                </span>
                <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-success" /> Smart Fuel Stop
                </span>
                <span>Route colors change at each state line.</span>
            </div>
        </div>
    );
}
