import { RouteCompareError } from '@/lib/ifta/errors';
import { buildWaypointChain } from '@/lib/ifta/load-chain';
import { calculateTruckRoute, readOpenRouteServiceApiKey, resolveCoordinates } from '@/lib/ifta/ors-routing';
import { SAMPLE_PUMP_PRICES, SAMPLE_ROUTE_DESTINATION, SAMPLE_ROUTE_ORIGIN, buildSampleTruckRoute } from '@/lib/ifta/sample-route';
import { projectLonLatToMap, projectRouteCoordinates } from '@/lib/ifta/map-projection';
import {
    buildSmartFuelPlan,
    orderedLegsFromMileage,
    parseSmartFuelInputs,
    type SmartFuelPlan,
} from '@/lib/ifta/smart-ifta-helper';
import { segmentRouteByState } from '@/lib/ifta/state-mileage';
import type { ComputedTruckRoute, RouteWaypoint } from '@/lib/ifta/types';
import { loadDieselPriceSnapshot } from '@/lib/fuel/sync-state-diesel';
import { getLoadParsedPayload, getTenantLoad } from '@/lib/loads/queries';
import type { AppRole } from '@/lib/auth/access';
import { createClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { BillingConfigError } from '@/lib/stripe/errors';

export type SmartOptimizeRequest = {
    loadId?: string | null;
    origin?: string | null;
    destination?: string | null;
    waypoints?: string[] | null;
    sample?: boolean;
    mpg?: number;
    tankCapacityGal?: number;
    currentFuelGal?: number;
    reservePercent?: number;
    pumpPrices?: Record<string, number> | null;
};

export type SmartMapSegment = {
    stateCode: string;
    stateName: string;
    points: Array<{ x: number; y: number }>;
};

export type SmartOptimizeResult = {
    usedSampleRoute: boolean;
    orsConfigured: boolean;
    origin: string;
    destination: string;
    route: ComputedTruckRoute;
    travelOrder: string[];
    plan: SmartFuelPlan;
    map: {
        segments: SmartMapSegment[];
        crossings: Array<{ stateCode: string; x: number; y: number }>;
        fuelStops: Array<{ stateCode: string; gallons: number; x: number; y: number }>;
        origin: { x: number; y: number };
        destination: { x: number; y: number };
    };
};

function asRecord(body: unknown): Record<string, unknown> {
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
}

export function parseSmartOptimizeRequest(body: unknown): SmartOptimizeRequest {
    const row = asRecord(body);
    const waypoints = Array.isArray(row.waypoints)
        ? row.waypoints.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim())
        : null;
    const pumpPrices =
        row.pumpPrices && typeof row.pumpPrices === 'object'
            ? Object.fromEntries(
                  Object.entries(row.pumpPrices as Record<string, unknown>)
                      .filter(([, value]) => typeof value === 'number' && Number.isFinite(value))
                      .map(([key, value]) => [key.toUpperCase(), value as number]),
              )
            : row.pump_prices && typeof row.pump_prices === 'object'
              ? Object.fromEntries(
                    Object.entries(row.pump_prices as Record<string, unknown>)
                        .filter(([, value]) => typeof value === 'number' && Number.isFinite(value))
                        .map(([key, value]) => [key.toUpperCase(), value as number]),
                )
              : null;
    return {
        loadId: typeof row.loadId === 'string' ? row.loadId : typeof row.load_id === 'string' ? row.load_id : null,
        origin: typeof row.origin === 'string' ? row.origin : null,
        destination: typeof row.destination === 'string' ? row.destination : null,
        waypoints,
        sample: row.sample === true || row.load_sample === true,
        mpg: typeof row.mpg === 'number' ? row.mpg : undefined,
        tankCapacityGal: typeof row.tankCapacityGal === 'number' ? row.tankCapacityGal : typeof row.tank_capacity_gal === 'number' ? row.tank_capacity_gal : undefined,
        currentFuelGal: typeof row.currentFuelGal === 'number' ? row.currentFuelGal : typeof row.current_fuel_gal === 'number' ? row.current_fuel_gal : undefined,
        reservePercent: typeof row.reservePercent === 'number' ? row.reservePercent : typeof row.reserve_percent === 'number' ? row.reserve_percent : undefined,
        pumpPrices,
    };
}

async function defaultPumpPrices(): Promise<Record<string, number>> {
    const prices = { ...SAMPLE_PUMP_PRICES };
    try {
        let reader = null;
        let admin = null;
        try {
            reader = createClient();
        } catch {
            reader = null;
        }
        try {
            admin = createServiceRoleClient();
        } catch (error) {
            if (!(error instanceof BillingConfigError)) {
                throw error;
            }
        }
        const loaded = await loadDieselPriceSnapshot(reader, admin);
        if (loaded.ok) {
            for (const row of loaded.snapshot.states) {
                prices[row.stateCode] = row.pumpPrice;
            }
        }
    } catch {
        // Keep sample defaults when live diesel prices are unavailable.
    }
    return prices;
}

async function routeFromLoad(tenantId: string, role: AppRole, loadId: string, apiKey: string): Promise<{ route: ComputedTruckRoute; origin: string; destination: string }> {
    const scoped = await getTenantLoad(loadId, { role, tenantId });
    if (!scoped.load || scoped.tenantId !== tenantId) {
        throw new RouteCompareError('That saved trip was not found.', 404, 'load_not_found');
    }
    const payload = await getLoadParsedPayload(loadId, tenantId);
    const waypoints: RouteWaypoint[] = buildWaypointChain(scoped.load, payload, []);
    if (waypoints.length < 2) {
        throw new RouteCompareError('This trip needs at least an origin and destination.', 400, 'insufficient_waypoints');
    }
    const coords = await resolveCoordinates(waypoints, apiKey);
    const route = await calculateTruckRoute(coords, apiKey);
    return {
        route,
        origin: waypoints[0]?.label ?? SAMPLE_ROUTE_ORIGIN,
        destination: waypoints[waypoints.length - 1]?.label ?? SAMPLE_ROUTE_DESTINATION,
    };
}

async function routeFromAddresses(origin: string, destination: string, waypoints: string[], apiKey: string): Promise<ComputedTruckRoute> {
    const chain = [
        { label: origin, addressLine: origin, lat: null, lon: null },
        ...waypoints.map((stop) => ({ label: stop, addressLine: stop, lat: null, lon: null })),
        { label: destination, addressLine: destination, lat: null, lon: null },
    ];
    const coords = await resolveCoordinates(chain, apiKey);
    return calculateTruckRoute(coords, apiKey);
}

function travelOrderFromRoute(route: ComputedTruckRoute): string[] {
    const segments = segmentRouteByState(route.geometry);
    const order: string[] = [];
    for (const segment of segments) {
        if (order[order.length - 1] !== segment.stateCode) {
            order.push(segment.stateCode);
        }
    }
    return order;
}

function buildMapPayload(route: ComputedTruckRoute, plan: SmartFuelPlan): SmartOptimizeResult['map'] {
    const segments = segmentRouteByState(route.geometry).map((segment) => ({
        stateCode: segment.stateCode,
        stateName: segment.stateName,
        points: projectRouteCoordinates(segment.coordinates),
    }));
    const crossings = segments.slice(1).map((segment) => {
        const point = segment.points[0] ?? { x: 0, y: 0 };
        return { stateCode: segment.stateCode, x: point.x, y: point.y };
    });
    const fuelStops = plan.recommendedPlan.map((stop) => {
        const segment = segments.find((entry) => entry.stateCode === stop.stateCode);
        const point = segment?.points[Math.floor((segment.points.length - 1) / 2)] ?? projectLonLatToMap(route.waypoints[0]?.lon ?? -96.8, route.waypoints[0]?.lat ?? 32.8);
        return { stateCode: stop.stateCode, gallons: stop.gallons, x: point.x, y: point.y };
    });
    const first = route.geometry[0];
    const last = route.geometry[route.geometry.length - 1];
    return {
        segments,
        crossings,
        fuelStops,
        origin: first ? projectLonLatToMap(first[0], first[1]) : { x: 40, y: 200 },
        destination: last ? projectLonLatToMap(last[0], last[1]) : { x: 500, y: 260 },
    };
}

export async function runSmartOptimize(input: {
    tenantId: string;
    role: AppRole;
    body: unknown;
}): Promise<SmartOptimizeResult> {
    const request = parseSmartOptimizeRequest(input.body);
    const fuelInputs = parseSmartFuelInputs({
        mpg: request.mpg,
        tankCapacityGal: request.tankCapacityGal,
        currentFuelGal: request.currentFuelGal,
        reservePercent: request.reservePercent,
        ...(asRecord(input.body) as Record<string, unknown>),
    });
    const apiKey = readOpenRouteServiceApiKey();
    const orsConfigured = Boolean(apiKey);
    let usedSampleRoute = Boolean(request.sample) || !apiKey;
    let origin = request.origin?.trim() || SAMPLE_ROUTE_ORIGIN;
    let destination = request.destination?.trim() || SAMPLE_ROUTE_DESTINATION;
    let route = buildSampleTruckRoute();

    if (!usedSampleRoute && apiKey) {
        try {
            if (request.loadId) {
                const loaded = await routeFromLoad(input.tenantId, input.role, request.loadId, apiKey);
                route = loaded.route;
                origin = loaded.origin;
                destination = loaded.destination;
            } else if (request.origin && request.destination) {
                route = await routeFromAddresses(request.origin, request.destination, request.waypoints ?? [], apiKey);
            } else {
                usedSampleRoute = true;
            }
        } catch (error) {
            if (request.sample || !request.loadId) {
                usedSampleRoute = true;
                route = buildSampleTruckRoute();
            } else {
                throw error;
            }
        }
    }

    if (usedSampleRoute) {
        origin = SAMPLE_ROUTE_ORIGIN;
        destination = SAMPLE_ROUTE_DESTINATION;
        route = buildSampleTruckRoute();
    }

    const travelOrder = travelOrderFromRoute(route);
    const pumpPrices = { ...(await defaultPumpPrices()), ...(request.pumpPrices ?? {}) };
    const plan = buildSmartFuelPlan({
        legs: orderedLegsFromMileage(route.stateMileage, travelOrder),
        pumpPrices,
        mpg: fuelInputs.mpg,
        tankCapacityGal: fuelInputs.tankCapacityGal,
        currentFuelGal: fuelInputs.currentFuelGal,
        reservePercent: fuelInputs.reservePercent,
    });

    return {
        usedSampleRoute,
        orsConfigured,
        origin,
        destination,
        route,
        travelOrder,
        plan,
        map: buildMapPayload(route, plan),
    };
}
