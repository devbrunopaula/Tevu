import { cityStateLabel } from '@/lib/freight-intel/format';
import type { FreightIntelLoad } from '@/lib/freight-intel/types';

const FINISHED = new Set(['delivered', 'settled']);

function finishedAt(load: FreightIntelLoad): string {
    return load.deliveryDate || load.createdAt || '';
}

/** Most recent delivered or settled drop-off for the signed-in company. */
export function lastDeliveredDropoff(loads: readonly FreightIntelLoad[]): string | null {
    const finished = loads
        .filter((load) => FINISHED.has(load.status) && load.destinationCity && load.destinationState)
        .sort((left, right) => finishedAt(right).localeCompare(finishedAt(left)));
    const latest = finished[0];
    if (!latest) return null;
    const label = cityStateLabel(latest.destinationCity, latest.destinationState);
    return label || null;
}
