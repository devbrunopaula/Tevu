import { apiError, validationError } from '@/lib/api/v1/errors';
import { completeGuarded, guardApiRequest } from '@/lib/api/v1-guard';
import type { ApiV1Store } from '@/lib/api/v1/store';
import type { ApiScope } from '@/lib/api/v1/types';
import { stateMileageFromBreadcrumbs } from '@/lib/ifta/gps-mileage';
import { parseSmartOptimizeRequest, runSmartOptimize } from '@/lib/ifta/smart-optimize';
import { RouteCompareError } from '@/lib/ifta/errors';
import { loadIftaQuarterReport } from '@/lib/ifta/reports';
import { quarterForDate } from '@/lib/ifta/quarters';
import { parseOperatingMode } from '@/lib/integrations/operating-mode';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { z } from 'zod';

const gpsSchema = z
    .object({
        vehicle_id: z.string().trim().min(1).max(80),
        lat: z.number().gte(-90).lte(90),
        lng: z.number().gte(-180).lte(180),
        timestamp: z.string().min(1),
        speed_mph: z.number().nonnegative().optional(),
        heading: z.number().gte(0).lte(360).optional(),
        odometer: z.number().nonnegative().optional(),
        ignition: z.boolean().optional(),
        source: z.string().trim().max(40).optional(),
    })
    .strict();

async function guarded(request: Request, store: ApiV1Store, scope: ApiScope, now: Date, run: (tenantId: string) => Promise<Response>) {
    const auth = await guardApiRequest(request, store, scope, now);
    if (!auth.ok) {
        return auth.response;
    }
    const response = await run(auth.tenantId);
    return completeGuarded(request, store, auth, response, now);
}

async function readJson(request: Request): Promise<unknown> {
    try {
        return await request.json();
    } catch {
        return null;
    }
}

export async function handleSmartOptimize(request: Request, store: ApiV1Store, now = new Date()) {
    return guarded(request, store, 'ifta:read', now, async (tenantId) => {
        const body = await readJson(request);
        try {
            const result = await runSmartOptimize({ tenantId, role: 'tenant_owner', body: parseSmartOptimizeRequest(body) });
            return Response.json({
                data: {
                    used_sample_route: result.usedSampleRoute,
                    origin: result.origin,
                    destination: result.destination,
                    total_miles: result.plan.totalMiles,
                    states: result.plan.states.map((row) => ({
                        state_code: row.stateCode,
                        miles: row.miles,
                        percent_of_total: row.percentOfTotal,
                        gallons_burned: row.gallonsBurned,
                        pump_price: row.pumpPrice,
                        ifta_tax_rate: row.iftaTaxRate,
                        net_price_per_gallon: row.netPricePerGallon,
                    })),
                    recommended_plan: result.plan.recommendedPlan.map((row) => ({
                        state_code: row.stateCode,
                        gallons: row.gallons,
                        net_price_per_gallon: row.netPricePerGallon,
                    })),
                    estimated_savings: result.plan.comparison.estimatedSavings,
                    ifta: {
                        tax_owed: result.plan.ifta.taxOwed,
                        tax_paid_at_pump: result.plan.ifta.taxPaidAtPump,
                        net_credit_or_due: result.plan.ifta.netCreditOrDue,
                        status: result.plan.ifta.status,
                    },
                },
            });
        } catch (error) {
            if (error instanceof RouteCompareError) {
                return apiError(error.status, error.code, error.message);
            }
            return apiError(500, 'internal_error', 'Could not optimize this route.');
        }
    });
}

export async function handleGpsWebhook(request: Request, store: ApiV1Store, now = new Date()) {
    return guarded(request, store, 'telematics:write', now, async (tenantId) => {
        const body = await readJson(request);
        const parsed = gpsSchema.safeParse(body);
        if (!parsed.success) {
            return validationError(parsed.error);
        }
        const recordedAt = new Date(parsed.data.timestamp);
        if (Number.isNaN(recordedAt.getTime())) {
            return apiError(400, 'invalid_request', 'timestamp must be an ISO-8601 date.');
        }
        try {
            const admin = createServiceRoleClient();
            const { data, error } = await admin
                .from('gps_breadcrumbs')
                .insert({
                    tenant_id: tenantId,
                    vehicle_id: parsed.data.vehicle_id,
                    lat: parsed.data.lat,
                    lng: parsed.data.lng,
                    recorded_at: recordedAt.toISOString(),
                    speed_mph: parsed.data.speed_mph ?? null,
                    heading: parsed.data.heading ?? null,
                    odometer: parsed.data.odometer ?? null,
                    ignition: parsed.data.ignition ?? null,
                    source: parsed.data.source ?? null,
                })
                .select('id, vehicle_id, lat, lng, recorded_at')
                .single();
            if (error || !data) {
                return apiError(503, 'unavailable', 'Could not store the GPS breadcrumb.');
            }
            const { data: recent } = await admin
                .from('gps_breadcrumbs')
                .select('lat, lng, recorded_at')
                .eq('tenant_id', tenantId)
                .eq('vehicle_id', parsed.data.vehicle_id)
                .order('recorded_at', { ascending: true })
                .limit(500);
            const mileage = stateMileageFromBreadcrumbs(
                ((recent as Array<{ lat: number; lng: number; recorded_at: string }> | null) ?? []).map((row) => ({
                    lat: Number(row.lat),
                    lng: Number(row.lng),
                    timestamp: row.recorded_at,
                })),
            );
            return Response.json(
                {
                    data: {
                        id: data.id,
                        vehicle_id: data.vehicle_id,
                        lat: data.lat,
                        lng: data.lng,
                        timestamp: data.recorded_at,
                        state_mileage: mileage.map((row) => ({
                            state_code: row.stateCode,
                            miles: row.miles,
                            percent_of_total: row.percentOfTotal,
                        })),
                    },
                },
                { status: 201 },
            );
        } catch {
            return apiError(503, 'unavailable', 'Could not store the GPS breadcrumb.');
        }
    });
}

async function requireOwnAuthorityIfta(tenantId: string): Promise<Response | null> {
    const admin = createServiceRoleClient();
    const tenant = await admin.from('tenants').select('operating_mode').eq('id', tenantId).maybeSingle();
    if (parseOperatingMode(tenant.data?.operating_mode) !== 'own_authority') {
        return apiError(404, 'not_found', 'IFTA report not found.');
    }
    return null;
}

export async function handleIftaReports(request: Request, store: ApiV1Store, now = new Date()) {
    return guarded(request, store, 'ifta:read', now, async (tenantId) => {
        const denied = await requireOwnAuthorityIfta(tenantId);
        if (denied) {
            return denied;
        }
        const current = quarterForDate(new Date());
        const previousMonth = current.quarter === 1 ? `${current.year - 1}-10-01` : `${current.year}-${String((current.quarter - 2) * 3 + 1).padStart(2, '0')}-01`;
        const previous = quarterForDate(previousMonth);
        const [currentReport, previousReport] = await Promise.all([loadIftaQuarterReport(tenantId, current.key), loadIftaQuarterReport(tenantId, previous.key)]);
        return Response.json({
            data: [currentReport, previousReport].map((report) => ({
                quarter: report.quarter.key,
                miles: report.trips.reduce((sum, trip) => sum + trip.miles, 0),
                states: report.milesByState.length,
            })),
        });
    });
}

export async function handleIftaReport(request: Request, store: ApiV1Store, quarter: string, now = new Date()) {
    return guarded(request, store, 'ifta:read', now, async (tenantId) => {
        const denied = await requireOwnAuthorityIfta(tenantId);
        if (denied) {
            return denied;
        }
        if (!/^\d{4}-Q[1-4]$/.test(quarter)) {
            return apiError(400, 'invalid_request', 'Use a quarter like 2026-Q4.');
        }
        const report = await loadIftaQuarterReport(tenantId, quarter);
        return Response.json({
            data: {
                quarter: report.quarter.key,
                miles_by_state: report.milesByState,
                miles_by_truck: report.milesByTruck,
                fuel_by_state: report.fuelByState,
                filing: report.filing,
                trips: report.trips,
            },
        });
    });
}

export async function handleFuelPurchases(request: Request, store: ApiV1Store, now = new Date()) {
    return guarded(request, store, 'ifta:read', now, async (tenantId) => {
        const denied = await requireOwnAuthorityIfta(tenantId);
        if (denied) {
            return denied;
        }
        const admin = createServiceRoleClient();
        const { data, error } = await admin
            .from('fuel_purchases')
            .select('id, purchased_at, gallons, total_cents, jurisdiction, vendor, station_city, odometer, source, external_id, notes')
            .eq('tenant_id', tenantId)
            .order('purchased_at', { ascending: false })
            .limit(200);
        if (error) {
            return apiError(503, 'unavailable', 'Fuel purchases are temporarily unavailable.');
        }
        return Response.json({ data: data ?? [] });
    });
}
