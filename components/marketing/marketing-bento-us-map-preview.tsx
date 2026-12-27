'use client';

import { UsStateChoroplethMap } from '@/components/maps/UsStateChoroplethMap';
import { DEFAULT_PROFIT_MAP_TIERS, toneFill, toneForRpm } from '@/lib/profit-map/tiers';
import type { StateMetric } from '@/components/maps/UsStateChoroplethMap';
import { useMemo } from 'react';

const SAMPLE_STATES: Record<string, number> = {
    TX: 4.12,
    GA: 3.55,
    FL: 3.82,
    IL: 2.88,
    CA: 3.41,
    NY: 2.35,
    WA: 3.9,
    AZ: 2.62,
    TN: 3.18,
    CO: 3.05,
    OH: 2.44,
    NC: 3.22,
    PA: 2.71,
    MI: 2.58,
    MN: 3.02,
};

export function MarketingBentoUsMapPreview() {
    const stateData = useMemo(() => {
        const data: Record<string, StateMetric> = {};
        for (const [code, value] of Object.entries(SAMPLE_STATES)) {
            data[code] = { value };
        }
        return data;
    }, []);

    return (
        <div className="w-full max-w-[240px]">
            <div className="h-[118px] w-full">
                <UsStateChoroplethMap
                    stateData={stateData}
                    showLabels={false}
                    showSelectedPin={false}
                    emptyFill="#e0e6ed"
                    ariaLabel="United States profit map preview"
                    getFillColor={(code, metric) => {
                        const loadCount = metric?.value != null ? 3 : 0;
                        const tone = toneForRpm(metric?.value ?? null, loadCount, DEFAULT_PROFIT_MAP_TIERS);
                        return toneFill(tone, false);
                    }}
                    onSelectState={() => undefined}
                    onHoverState={() => undefined}
                />
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[9px] font-semibold text-[#888ea8]">
                <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-[#00ab55]" />
                    Strong
                </span>
                <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-[#e2a03f]" />
                    Average
                </span>
                <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-[#e7515a]" />
                    Weak
                </span>
            </div>
        </div>
    );
}