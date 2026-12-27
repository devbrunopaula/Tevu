import { apiError, validationError } from '@/lib/api/v1/errors';
import { completeGuarded, guardApiRequest, type GuardSuccess } from '@/lib/api/v1-guard';
import { calculateLoad, ratesFromCostProfile } from '@/lib/freight-intel/calculator';
import { buildInOutSnapshot } from '@/lib/freight-intel/in-out';
import { resolveLocationLabel } from '@/lib/freight-intel/location-resolve';
import { buildFreightRoute } from '@/lib/freight-intel/routing';
import { buildMarketSnapshot } from '@/lib/freight-intel/market';
import { calculateCostProfileMetrics } from '@/lib/cost-profile/calculations';
import type { ApiV1Store } from '@/lib/api/v1/store';
import type { ApiScope } from '@/lib/api/v1/types';
import { z } from 'zod';

const calculateSchema = z
    .object({
        pickup: z.string().trim().min(1).max(80),
        dropoff: z.string().trim().min(1).max(80),
        deadhead_from: z.string().trim().min(1).max(80).optional(),
        offer: z.number().finite().nonnegative(),
        loaded_miles: z.number().finite().nonnegative(),
        deadhead_miles: z.number().finite().nonnegative().optional(),
        trip_days: z.number().finite().positive().default(1),
    })
    .strict();

async function guarded(
    request: Request,
    store: ApiV1Store,
    scope: ApiScope,
    now: Date,
    run: (auth: GuardSuccess) => Promise<Response>,
): Promise<Response> {
    const auth = await guardApiRequest(request, store, scope, now);
    if (!auth.ok) {
        return auth.response;
    }
    const response = await run(auth);
    return completeGuarded(request, store, auth, response, now);
}

async function tenantRates(store: ApiV1Store, tenantId: string) {
    const cost = await store.getProfitMapCostProfile(tenantId);
    const metrics = calculateCostProfileMetrics(cost.profile);
    return ratesFromCostProfile({
        breakEvenPerMile: metrics.breakEvenPerMile,
        fuelPricePerGallon: cost.profile.fuelPricePerGallon,
        fuelMpg: cost.profile.fuelMpg,
        targetRatePerMile: metrics.targetRatePerMile,
    });
}

export async function handleCalculateFreightIntel(request: Request, store: ApiV1Store, now = new Date()): Promise<Response> {
    return guarded(request, store, 'freight_intel:write', now, async (auth) => {
        let body: unknown = null;
        try {
            body = await request.json();
        } catch {
            return apiError(400, 'invalid_json', 'Send a JSON body.');
        }
        const parsed = calculateSchema.safeParse(body);
        if (!parsed.success) {
            return validationError(parsed.error);
        }
        const rates = await tenantRates(store, auth.tenantId);
        const loads = (await store.listFreightIntelLoads(auth.tenantId)).filter((load) => load.tenantId === auth.tenantId);
        const [pickupResolved, dropoffResolved] = await Promise.all([
            resolveLocationLabel(parsed.data.pickup),
            resolveLocationLabel(parsed.data.dropoff),
        ]);
        const dropState = dropoffResolved?.state ?? parsed.data.dropoff.match(/([A-Za-z]{2})\s*$/)?.[1]?.toUpperCase() ?? null;
        const snapshot = buildInOutSnapshot({
            companyName: (await store.getCompanyName(auth.tenantId)) ?? 'Your company',
            loads,
            selectedState: dropState,
            cpm: rates.cpm,
            targetRpm: rates.targetRatePerMile,
        });
        const live = dropState ? snapshot.states.find((row) => row.code === dropState) : undefined;
        let deadheadMiles = parsed.data.deadhead_miles ?? 0;
        const deadheadFrom = parsed.data.deadhead_from?.trim() ?? '';
        if (deadheadFrom && parsed.data.deadhead_miles === undefined) {
            const route = await buildFreightRoute({
                pickup: parsed.data.pickup,
                deadheadFrom,
            });
            if (route) deadheadMiles = route.deadheadMiles;
        }
        const result = calculateLoad(
            {
                pickup: parsed.data.pickup,
                dropoff: parsed.data.dropoff,
                offer: parsed.data.offer,
                loadedMiles: parsed.data.loaded_miles,
                deadheadMiles,
                tripDays: parsed.data.trip_days,
            },
            rates,
            live && live.dropCount > 0 ? { bailOut: live.bailOutRate, exitDh: live.avgExitDeadhead } : undefined,
            {
                pickupState: pickupResolved?.state ?? null,
                dropoffState: dropState,
            },
        );
        return Response.json({ data: result });
    });
}

export async function handleGetFreightIntelInOut(request: Request, store: ApiV1Store, now = new Date()): Promise<Response> {
    return guarded(request, store, 'freight_intel:read', now, async (auth) => {
        const url = new URL(request.url);
        const state = url.searchParams.get('state');
        if (state && !/^[A-Za-z]{2}$/.test(state)) {
            return apiError(400, 'validation_error', 'state must be a two-letter code.');
        }
        const rates = await tenantRates(store, auth.tenantId);
        const loads = (await store.listFreightIntelLoads(auth.tenantId)).filter((load) => load.tenantId === auth.tenantId);
        const snapshot = buildInOutSnapshot({
            companyName: (await store.getCompanyName(auth.tenantId)) ?? 'Your company',
            loads,
            selectedState: state,
            cpm: rates.cpm,
            targetRpm: rates.targetRatePerMile,
        });
        return Response.json({ data: snapshot });
    });
}

export async function handleGetFreightIntelMarket(request: Request, store: ApiV1Store, now = new Date()): Promise<Response> {
    return guarded(request, store, 'freight_intel:read', now, async (auth) => {
        const url = new URL(request.url);
        const loads = (await store.listFreightIntelLoads(auth.tenantId)).filter((load) => load.tenantId === auth.tenantId);
        const snapshot = buildMarketSnapshot({
            loads,
            equipment: url.searchParams.get('equipment'),
            selectedState: url.searchParams.get('state'),
        });
        return Response.json({ data: snapshot });
    });
}
