import { roundMiles } from '@/lib/ifta/state-mileage';
import type { ComputedTruckRoute, RouteCompareDelta } from '@/lib/ifta/types';

const STATE_NAME: Record<string, string> = {
    AL: 'Alabama',
    AR: 'Arkansas',
    AZ: 'Arizona',
    CA: 'California',
    CO: 'Colorado',
    CT: 'Connecticut',
    DC: 'District of Columbia',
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

function statesWithMiles(route: ComputedTruckRoute): Set<string> {
    return new Set(route.stateMileage.filter((row) => row.miles > 0.05).map((row) => row.stateCode));
}

export function buildRouteCompareDelta(direct: ComputedTruckRoute, multiStop: ComputedTruckRoute): RouteCompareDelta {
    const codes = new Set<string>([...direct.stateMileage.map((row) => row.stateCode), ...multiStop.stateMileage.map((row) => row.stateCode)]);
    const directMap = new Map(direct.stateMileage.map((row) => [row.stateCode, row]));
    const multiMap = new Map(multiStop.stateMileage.map((row) => [row.stateCode, row]));
    const stateMileage = Array.from(codes)
        .map((stateCode) => {
            const directMiles = roundMiles(directMap.get(stateCode)?.miles ?? 0);
            const multiStopMiles = roundMiles(multiMap.get(stateCode)?.miles ?? 0);
            const stateName = directMap.get(stateCode)?.stateName ?? multiMap.get(stateCode)?.stateName ?? STATE_NAME[stateCode] ?? stateCode;
            return {
                stateCode,
                stateName,
                directMiles,
                multiStopMiles,
                difference: roundMiles(multiStopMiles - directMiles),
            };
        })
        .sort((left, right) => Math.abs(right.difference) - Math.abs(left.difference) || right.multiStopMiles - left.multiStopMiles);

    const directStates = statesWithMiles(direct);
    const multiStates = statesWithMiles(multiStop);
    let extraStatesCrossed = 0;
    for (const code of Array.from(multiStates)) {
        if (!directStates.has(code)) {
            extraStatesCrossed += 1;
        }
    }

    return {
        totalMiles: roundMiles(multiStop.totalMiles - direct.totalMiles),
        durationSeconds: Math.round(multiStop.durationSeconds - direct.durationSeconds),
        extraStatesCrossed,
        stateMileage,
    };
}
