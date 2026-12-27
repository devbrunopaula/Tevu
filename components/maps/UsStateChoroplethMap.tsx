'use client';

import { US_CONTIGUOUS_STATE_PATHS, US_MAP_VIEW_BOX } from '@/components/dashboard/fleet-overview/us-state-paths';
import { US_STATE_DISPLAY_NAMES, US_STATE_LABEL_ANCHORS } from '@/lib/maps/us-state-labels';
import { labelInkForFill } from '@/lib/fuel/diesel-price-math';
import { useMemo, useState, type MouseEvent } from 'react';

export type StateMetric = {
    value: number | null;
    fill?: string;
};

export type UsStateChoroplethMapProps = {
    stateData: Record<string, StateMetric>;
    getFillColor: (stateCode: string, metric: StateMetric | undefined) => string;
    selectedState?: string | null;
    hoveredState?: string | null;
    onSelectState?: (stateCode: string | null) => void;
    onHoverState?: (stateCode: string | null, event?: MouseEvent<SVGPathElement>) => void;
    showLabels?: boolean;
    className?: string;
    ariaLabel?: string;
    emptyFill?: string;
    showSelectedPin?: boolean;
};

export function UsStateChoroplethMap({
    stateData,
    getFillColor,
    selectedState = null,
    hoveredState = null,
    onSelectState,
    onHoverState,
    showLabels = true,
    className = '',
    ariaLabel = 'United States map',
    emptyFill = '#e0e6ed',
    showSelectedPin = false,
}: UsStateChoroplethMapProps) {
    const [internalHover, setInternalHover] = useState<string | null>(null);
    const activeHover = hoveredState ?? internalHover;

    const fills = useMemo(() => {
        const next: Record<string, string> = {};
        for (const state of US_CONTIGUOUS_STATE_PATHS) {
            next[state.code] = getFillColor(state.code, stateData[state.code]) || emptyFill;
        }
        return next;
    }, [emptyFill, getFillColor, stateData]);

    return (
        <svg viewBox={US_MAP_VIEW_BOX} className={`h-full w-full ${className}`.trim()} role="img" aria-label={ariaLabel}>
            {US_CONTIGUOUS_STATE_PATHS.map((state) => {
                const fill = fills[state.code] ?? emptyFill;
                const selected = selectedState === state.code;
                const hovered = activeHover === state.code;
                const name = US_STATE_DISPLAY_NAMES[state.code] ?? state.code;
                return (
                    <path
                        key={state.code}
                        d={state.d}
                        fill={fill}
                        stroke={selected ? '#4361ee' : '#ffffff'}
                        strokeWidth={selected ? 3.2 : 1.2}
                        strokeLinejoin="round"
                        className={`cursor-pointer outline-none ${hovered && !selected ? 'brightness-95' : ''}`}
                        tabIndex={0}
                        role="button"
                        aria-label={`${name} (${state.code})`}
                        aria-pressed={selected}
                        onMouseEnter={(event) => {
                            setInternalHover(state.code);
                            onHoverState?.(state.code, event);
                        }}
                        onMouseMove={(event) => onHoverState?.(state.code, event)}
                        onMouseLeave={() => {
                            setInternalHover(null);
                            onHoverState?.(null);
                        }}
                        onClick={() => onSelectState?.(selected ? null : state.code)}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault();
                                onSelectState?.(state.code);
                            }
                        }}
                    />
                );
            })}
            {selectedState
                ? US_CONTIGUOUS_STATE_PATHS.filter((state) => state.code === selectedState).map((state) => (
                      <path
                          key={`${state.code}-ring`}
                          d={state.d}
                          fill="none"
                          stroke="#4361ee"
                          strokeWidth={3.4}
                          strokeLinejoin="round"
                          pointerEvents="none"
                      />
                  ))
                : null}
            {showSelectedPin && selectedState
                ? (() => {
                      const anchor = US_STATE_LABEL_ANCHORS[selectedState];
                      if (!anchor) return null;
                      const [x, y] = anchor;
                      return (
                          <g pointerEvents="none">
                              <circle cx={x} cy={y - 18} r={8} fill="#ffffff" stroke="#4361ee" strokeWidth={2} />
                              <circle cx={x} cy={y - 18} r={3.5} fill="#4361ee" />
                          </g>
                      );
                  })()
                : null}
            {showLabels
                ? Object.entries(US_STATE_LABEL_ANCHORS).map(([code, [x, y]]) => {
                      const fill = fills[code] ?? emptyFill;
                      return (
                          <text
                              key={`${code}-label`}
                              x={x}
                              y={y}
                              textAnchor="middle"
                              dominantBaseline="middle"
                              fill={labelInkForFill(fill)}
                              fontSize={code === 'FL' ? 11 : code === 'NJ' ? 9 : 10}
                              fontWeight={['WA', 'CA', 'NV', 'AZ', 'CO', 'TX', 'MO', 'AR', 'IL', 'IN', 'OH', 'TN', 'AL', 'GA', 'FL', 'NC', 'PA', 'NY', 'NJ'].includes(code) ? 800 : 600}
                              className="pointer-events-none select-none font-nunito"
                          >
                              {code}
                          </text>
                      );
                  })
                : null}
        </svg>
    );
}
