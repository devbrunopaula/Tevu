export type ResolvedCoordinate = {
    label: string;
    lat: number;
    lon: number;
};

export type RouteWaypointKind = 'origin' | 'stop' | 'fuel' | 'destination';

export type RouteWaypoint = {
    id: string;
    kind: RouteWaypointKind;
    label: string;
    addressLine: string;
    city: string | null;
    state: string | null;
    lat: number | null;
    lon: number | null;
};

export type StateMileageRow = {
    stateCode: string;
    stateName: string;
    miles: number;
    percentOfTotal: number;
};

export type ComputedTruckRoute = {
    totalMiles: number;
    durationSeconds: number;
    waypoints: Array<{ label: string; lat: number; lon: number }>;
    stateMileage: StateMileageRow[];
    geometry: [number, number][];
};

export type RouteCompareDelta = {
    totalMiles: number;
    durationSeconds: number;
    extraStatesCrossed: number;
    stateMileage: Array<{
        stateCode: string;
        stateName: string;
        directMiles: number;
        multiStopMiles: number;
        difference: number;
    }>;
};

export type SavedTripSummary = {
    loadId: string;
    loadNumber: string | null;
    label: string;
    stopCount: number;
    waypoints: RouteWaypoint[];
};

export type RouteCompareResult = {
    loadId: string | null;
    waypoints: RouteWaypoint[];
    direct: ComputedTruckRoute;
    multiStop: ComputedTruckRoute;
    delta: RouteCompareDelta;
};

export const OPENROUTESERVICE_CONFIG_CODE = 'OPENROUTESERVICE_API_KEY is not configured';