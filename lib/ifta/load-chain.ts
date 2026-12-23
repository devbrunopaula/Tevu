import type { DispatchLoad } from '@/lib/loads/dispatch';
import { enrichFieldStopsWithCreateForm, readFieldStopsFromPayload, type PayloadFieldStop } from '@/lib/ifta/payload-stops';
import type { RouteWaypoint, SavedTripSummary } from '@/lib/ifta/types';

export type FuelStopRow = {
    id: string;
    purchasedAt: string;
    stationCity: string | null;
    stationAddress: string | null;
    jurisdiction: string | null;
};

function formatCityState(city: string | null, state: string | null): string {
    const parts = [city?.trim(), state?.trim().toUpperCase()].filter(Boolean);
    return parts.join(', ');
}

function addressFromFieldStop(stop: PayloadFieldStop): string {
    const street = stop.address?.trim() || stop.locationName?.trim() || '';
    const cityLine = [stop.city?.trim(), stop.state?.trim(), stop.zip?.trim()].filter(Boolean).join(', ');
    return [street, cityLine].filter(Boolean).join(', ') || cityLine || 'United States';
}

function waypointFromFieldStop(stop: PayloadFieldStop, kind: RouteWaypoint['kind'], id: string): RouteWaypoint {
    const cityState = formatCityState(stop.city, stop.state);
    const labelPrefix = kind === 'origin' ? 'Origin' : kind === 'destination' ? 'Destination' : stop.kind === 'pickup' ? 'Pickup' : 'Delivery';
    return {
        id,
        kind,
        label: `${labelPrefix}${cityState ? ` — ${cityState}` : ''}`,
        addressLine: addressFromFieldStop(stop),
        city: stop.city,
        state: stop.state,
        lat: null,
        lon: null,
    };
}

function fuelWaypoint(row: FuelStopRow): RouteWaypoint {
    const cityState = formatCityState(row.stationCity, row.jurisdiction);
    const addressLine = [row.stationAddress?.trim(), cityState].filter(Boolean).join(', ') || cityState || 'Fuel stop';
    return {
        id: `fuel-${row.id}`,
        kind: 'fuel',
        label: `Fuel — ${cityState || 'Stop'}`,
        addressLine,
        city: row.stationCity,
        state: row.jurisdiction,
        lat: null,
        lon: null,
    };
}

function chainFromPayloadFieldStops(payload: unknown, load: DispatchLoad): RouteWaypoint[] | null {
    const raw = readFieldStopsFromPayload(payload);
    const stops = enrichFieldStopsWithCreateForm(raw, payload);
    if (stops.length >= 2) {
        return stops.map((stop, index) => {
            const kind: RouteWaypoint['kind'] = index === 0 ? 'origin' : index === stops.length - 1 ? 'destination' : 'stop';
            return waypointFromFieldStop(stop, kind, `field-${index}`);
        });
    }
    if (stops.length === 1 && load.originCity && load.destinationCity) {
        return null;
    }
    return null;
}

function chainFromOriginDestination(load: DispatchLoad): RouteWaypoint[] {
    const origin = formatCityState(load.originCity, load.originState);
    const destination = formatCityState(load.destinationCity, load.destinationState);
    return [
        {
            id: 'origin',
            kind: 'origin',
            label: origin ? `Origin — ${origin}` : 'Origin',
            addressLine: origin || 'Origin',
            city: load.originCity,
            state: load.originState,
            lat: null,
            lon: null,
        },
        {
            id: 'destination',
            kind: 'destination',
            label: destination ? `Destination — ${destination}` : 'Destination',
            addressLine: destination || 'Destination',
            city: load.destinationCity,
            state: load.destinationState,
            lat: null,
            lon: null,
        },
    ];
}

export function mergeFuelStopsIntoChain(base: RouteWaypoint[], fuelStops: FuelStopRow[]): RouteWaypoint[] {
    if (fuelStops.length === 0 || base.length < 2) {
        return base;
    }
    const destination = base[base.length - 1];
    const middle = base.slice(1, -1);
    const fuels = fuelStops.map(fuelWaypoint);
    return [base[0], ...middle, ...fuels, destination];
}

export function buildWaypointChain(load: DispatchLoad, payload: unknown, fuelStops: FuelStopRow[] = []): RouteWaypoint[] {
    const fromFields = chainFromPayloadFieldStops(payload, load);
    const base = fromFields ?? chainFromOriginDestination(load);
    return mergeFuelStopsIntoChain(base, fuelStops);
}

export function directEndpoints(waypoints: RouteWaypoint[]): RouteWaypoint[] {
    if (waypoints.length < 2) {
        return waypoints;
    }
    return [
        { ...waypoints[0], kind: 'origin' },
        { ...waypoints[waypoints.length - 1], kind: 'destination' },
    ];
}

export function summarizeTrip(load: DispatchLoad, payload: unknown, fuelStops: FuelStopRow[] = []): SavedTripSummary | null {
    const waypoints = buildWaypointChain(load, payload, fuelStops);
    if (waypoints.length < 2) {
        return null;
    }
    const origin = waypoints[0];
    const destination = waypoints[waypoints.length - 1];
    const originLabel = formatCityState(origin.city, origin.state) || 'Origin';
    const destinationLabel = formatCityState(destination.city, destination.state) || 'Destination';
    const intermediate = Math.max(0, waypoints.length - 2);
    return {
        loadId: load.id,
        loadNumber: load.loadNumber,
        label: `${load.loadNumber ? `#${load.loadNumber}` : 'Load'}: ${originLabel} → ${destinationLabel}`,
        stopCount: intermediate,
        waypoints,
    };
}