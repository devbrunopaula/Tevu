import { apiError, validationError } from '@/lib/api/v1/errors';
import { completeGuarded, guardApiRequest } from '@/lib/api/v1-guard';
import type { ApiV1Store } from '@/lib/api/v1/store';
import type { ApiScope } from '@/lib/api/v1/types';
import { stateMileageFromBreadcrumbs } from '@/lib/ifta/gps-mileage';
import { parseSmartOptimizeRequest, runSmartOptimize } from '@/lib/ifta/smart-optimize';
import { RouteCompareError } from '@/lib/ifta/errors';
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
