import type { AppRole } from '@/lib/auth/access';
import { buildRouteCompareDelta } from '@/lib/ifta/compare';
import { buildWaypointChain, directEndpoints, summarizeTrip, type FuelStopRow } from '@/lib/ifta/load-chain';
import { RouteCompareError } from '@/lib/ifta/errors';
import { calculateTruckRoute, openRouteServiceConfigError, readOpenRouteServiceApiKey, resolveCoordinates } from '@/lib/ifta/ors-routing';
import type { RouteCompareResult, RouteWaypoint, SavedTripSummary } from '@/lib/ifta/types';
import { OPENROUTESERVICE_CONFIG_CODE } from '@/lib/ifta/types';
import type { DispatchLoad } from '@/lib/loads/dispatch';
import { getLoadParsedPayload, getTenantLoad, listTenantLoads } from '@/lib/loads/queries';
import { createClient } from '@/lib/supabase/server';

export { RouteCompareError } from '@/lib/ifta/errors';

export function routeCompareFailureResponse(error: unknown): Response {
    if (error instanceof RouteCompareError) {
        return Response.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[ifta] route compare failed', error instanceof Error ? error.message : error);
    return Response.json({ error: 'Could not compare routes. Try again in a moment.' }, { status: 500 });
}

function isDraft(load: DispatchLoad): boolean {
    return load.status === 'draft';
}

function parseWaypointOverrides(body: unknown): RouteWaypoint[] | null {
    if (!body || typeof body !== 'object') {
        return null;
    }
    const waypoints = (body as { waypoints?: unknown }).waypoints;
    if (!Array.isArray(waypoints) || waypoints.length < 2) {
        return null;
    }
    const parsed: RouteWaypoint[] = [];
    for (let index = 0; index < waypoints.length; index += 1) {
        const entry = waypoints[index];
        if (!entry || typeof entry !== 'object') {
            continue;
        }
        const row = entry as Record<string, unknown>;
        const addressLine = typeof row.addressLine === 'string' ? row.addressLine.trim() : '';
        if (!addressLine) {
            continue;
        }
        const kindRaw = row.kind;
        const kind: RouteWaypoint['kind'] =
            kindRaw === 'origin' || kindRaw === 'destination' || kindRaw === 'fuel' || kindRaw === 'stop' ? kindRaw : index === 0 ? 'origin' : 'stop';
        parsed.push({
            id: typeof row.id === 'string' ? row.id : `wp-${index}`,
            kind,
            label: typeof row.label === 'string' && row.label.trim() ? row.label.trim() : addressLine,
            addressLine,
            city: typeof row.city === 'string' ? row.city : null,
            state: typeof row.state === 'string' ? row.state.toUpperCase() : null,
            lat: typeof row.lat === 'number' && Number.isFinite(row.lat) ? row.lat : null,
            lon: typeof row.lon === 'number' && Number.isFinite(row.lon) ? row.lon : null,
        });
    }
    return parsed.length >= 2 ? parsed : null;
}

async function fuelStopsForLoad(tenantId: string, load: DispatchLoad): Promise<FuelStopRow[]> {
    const startBound = load.pickupAt ?? (load.pickupDate ? `${load.pickupDate}T00:00:00.000Z` : null);
    const endBound = load.deliveryAt ?? (load.deliveryDate ? `${load.deliveryDate}T23:59:59.999Z` : null);
    if (!startBound) {
        return [];
    }
    try {
        const supabase = createClient();
        let query = supabase
            .from('fuel_purchases')
            .select('id, purchased_at, station_city, station_address, jurisdiction, gallons')
            .eq('tenant_id', tenantId)
            .gte('purchased_at', startBound)
            .order('purchased_at', { ascending: true });
        if (endBound) {
            query = query.lte('purchased_at', endBound);
        }
        const { data, error } = await query;
        if (error || !data) {
            return [];
        }
        return (data as Array<Record<string, unknown>>).map((row) => ({
            id: String(row.id),
            purchasedAt: String(row.purchased_at),
            stationCity: typeof row.station_city === 'string' ? row.station_city : null,
            stationAddress: typeof row.station_address === 'string' ? row.station_address : null,
            jurisdiction: typeof row.jurisdiction === 'string' ? row.jurisdiction : null,
            gallons: typeof row.gallons === 'number' && Number.isFinite(row.gallons) ? row.gallons : null,
        }));
    } catch {
        return [];
    }
}

async function loadTripBundle(tenantId: string, loadId: string, role: AppRole): Promise<{ load: DispatchLoad; payload: unknown }> {
    const scoped = await getTenantLoad(loadId, { role, tenantId });
    if (!scoped.load || scoped.tenantId !== tenantId) {
        throw new RouteCompareError('That saved trip was not found.', 404, 'load_not_found');
    }
    if (isDraft(scoped.load)) {
        throw new RouteCompareError('Draft loads cannot be compared yet.', 400, 'load_is_draft');
    }
    const payload = await getLoadParsedPayload(loadId, tenantId);
    return { load: scoped.load, payload };
}

export async function listSavedTrips(actor: IftaActorContext): Promise<{ trips: SavedTripSummary[]; orsConfigured: boolean }> {
    const { loads } = await listTenantLoads(actor.tenantId);
    const trips: SavedTripSummary[] = [];
    for (const load of loads) {
        if (isDraft(load)) {
            continue;
        }
        const payload = await getLoadParsedPayload(load.id, actor.tenantId);
        const fuelStops = await fuelStopsForLoad(actor.tenantId, load);
        const summary = summarizeTrip(load, payload, fuelStops);
        if (summary) {
            trips.push(summary);
        }
    }
    trips.sort((left, right) => (right.loadNumber ?? '').localeCompare(left.loadNumber ?? '') || left.label.localeCompare(right.label));
    return { trips, orsConfigured: Boolean(readOpenRouteServiceApiKey()) };
}

export type IftaActorContext = { tenantId: string; role: AppRole };

export async function compareRoutesForLoad(
    actor: IftaActorContext,
    body: unknown,
): Promise<RouteCompareResult & { orsConfigured: true }> {
    const apiKey = readOpenRouteServiceApiKey();
    if (!apiKey) {
        throw new RouteCompareError(OPENROUTESERVICE_CONFIG_CODE, 503, 'ors_not_configured');
    }

    const loadId = typeof (body as { loadId?: unknown })?.loadId === 'string' ? (body as { loadId: string }).loadId.trim() : '';
    if (!loadId) {
        throw new RouteCompareError('Choose a saved trip to compare.', 400, 'missing_load_id');
    }

    const { load, payload } = await loadTripBundle(actor.tenantId, loadId, actor.role);
    const fuelStops = await fuelStopsForLoad(actor.tenantId, load);
    const waypoints = parseWaypointOverrides(body) ?? buildWaypointChain(load, payload, fuelStops);
    if (waypoints.length < 2) {
        throw new RouteCompareError('This trip needs at least an origin and destination.', 400, 'insufficient_waypoints');
    }

    const directWaypoints = directEndpoints(waypoints);
    const directCoords = await resolveCoordinates(directWaypoints, apiKey);
    const multiCoords = await resolveCoordinates(waypoints, apiKey);
    const direct = await calculateTruckRoute(directCoords, apiKey);
    const multiStop = await calculateTruckRoute(multiCoords, apiKey);
    const delta = buildRouteCompareDelta(direct, multiStop);

    return {
        loadId,
        waypoints,
        direct,
        multiStop,
        delta,
        orsConfigured: true,
    };
}

export function orsStatusPayload(): Response {
    const configured = Boolean(readOpenRouteServiceApiKey());
    if (!configured) {
        return Response.json({ ...openRouteServiceConfigError(), orsConfigured: false }, { status: 503 });
    }
    return Response.json({ orsConfigured: true });
}