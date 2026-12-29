export type IftaTripMiles = {
    id: string;
    date: string;
    miles: number;
    vehicleId: string | null;
};

export type LoadWindow = {
    loadId: string;
    vehicleId: string | null;
    start: string;
    end: string;
};

export type IftaAllocation = {
    loadMiles: Record<string, number>;
    tripLoadIds: Record<string, string | null>;
    unassignedMiles: number;
    allocatedMiles: number;
    tripMiles: number;
    summaryMiles: number;
    reconciles: boolean;
};

function day(value: string): string {
    return value.slice(0, 10);
}

function overlaps(tripDate: string, load: LoadWindow): boolean {
    const date = day(tripDate);
    return date >= day(load.start) && date <= day(load.end);
}

/** Assign each trip to the single load whose window contains the trip date. Ties stay unassigned. */
export function allocateIftaTrips(trips: IftaTripMiles[], loads: LoadWindow[], summaryMiles: number): IftaAllocation {
    const loadMiles: Record<string, number> = {};
    const tripLoadIds: Record<string, string | null> = {};
    let unassignedMiles = 0;
    let tripMiles = 0;
    for (const trip of trips) {
        const miles = Number.isFinite(trip.miles) ? trip.miles : 0;
        tripMiles += miles;
        const matches = loads.filter((load) => overlaps(trip.date, load) && (!trip.vehicleId || !load.vehicleId || load.vehicleId === trip.vehicleId));
        if (matches.length === 1) {
            const loadId = matches[0]!.loadId;
            loadMiles[loadId] = (loadMiles[loadId] ?? 0) + miles;
            tripLoadIds[trip.id] = loadId;
        } else {
            unassignedMiles += miles;
            tripLoadIds[trip.id] = null;
        }
    }
    const allocatedMiles = Object.values(loadMiles).reduce((sum, miles) => sum + miles, 0);
    const quarterTotal = allocatedMiles + unassignedMiles;
    const summary = Math.round(summaryMiles * 10) / 10;
    const total = Math.round(quarterTotal * 10) / 10;
    return {
        loadMiles,
        tripLoadIds,
        unassignedMiles: Math.round(unassignedMiles * 10) / 10,
        allocatedMiles: Math.round(allocatedMiles * 10) / 10,
        tripMiles: Math.round(tripMiles * 10) / 10,
        summaryMiles: summary,
        reconciles: total === summary && Math.round(tripMiles * 10) / 10 === summary,
    };
}
