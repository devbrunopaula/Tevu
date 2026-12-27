import type { LoadRecord, LoadWrite } from '@/lib/api/v1/types';

export function applyLoadPay(record: LoadRecord): LoadRecord {
    if (record.linehaulCents == null || record.bcoSharePercent == null) {
        return { ...record, bcoGrossCents: null, rpm: null };
    }
    const share = Math.round((record.linehaulCents * record.bcoSharePercent) / 100);
    const gross = share + (record.fscCents ?? 0) + (record.accessorialsCents ?? 0);
    const rpm = record.loadedMiles && record.loadedMiles > 0 ? Math.round((gross / 100 / record.loadedMiles) * 10000) / 10000 : null;
    return { ...record, bcoGrossCents: gross, rpm };
}

export function mergeLoad(current: LoadRecord, patch: LoadWrite, now: Date): LoadRecord {
    const next: LoadRecord = {
        ...current,
        loadNumber: patch.loadNumber !== undefined ? patch.loadNumber : current.loadNumber,
        status: patch.status ?? current.status,
        originCity: patch.originCity !== undefined ? patch.originCity : current.originCity,
        originState: patch.originState !== undefined ? patch.originState : current.originState,
        destinationCity: patch.destinationCity !== undefined ? patch.destinationCity : current.destinationCity,
        destinationState: patch.destinationState !== undefined ? patch.destinationState : current.destinationState,
        pickupDate: patch.pickupDate !== undefined ? patch.pickupDate : current.pickupDate,
        deliveryDate: patch.deliveryDate !== undefined ? patch.deliveryDate : current.deliveryDate,
        brokerOrAgent: patch.brokerOrAgent !== undefined ? patch.brokerOrAgent : current.brokerOrAgent,
        loadedMiles: patch.loadedMiles !== undefined ? patch.loadedMiles : current.loadedMiles,
        linehaulCents: patch.linehaulCents !== undefined ? patch.linehaulCents : current.linehaulCents,
        fscCents: patch.fscCents !== undefined ? patch.fscCents : current.fscCents,
        accessorialsCents: patch.accessorialsCents !== undefined ? patch.accessorialsCents : current.accessorialsCents,
        bcoSharePercent: patch.bcoSharePercent !== undefined ? patch.bcoSharePercent : current.bcoSharePercent,
        updatedAt: now.toISOString(),
    };
    return applyLoadPay(next);
}

export function loadFromWrite(tenantId: string, id: string, patch: LoadWrite, now: Date): LoadRecord {
    return mergeLoad(
        {
            id,
            tenantId,
            loadNumber: null,
            status: 'booked',
            originCity: null,
            originState: null,
            destinationCity: null,
            destinationState: null,
            pickupDate: null,
            deliveryDate: null,
            brokerOrAgent: null,
            loadedMiles: null,
            linehaulCents: null,
            fscCents: null,
            accessorialsCents: null,
            bcoSharePercent: null,
            bcoGrossCents: null,
            rpm: null,
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
        },
        patch,
        now,
    );
}

export function writeFromBody(body: {
    load_number?: string | null;
    status?: LoadRecord['status'];
    origin_city?: string | null;
    origin_state?: string | null;
    destination_city?: string | null;
    destination_state?: string | null;
    pickup_date?: string | null;
    delivery_date?: string | null;
    broker_or_agent?: string | null;
    loaded_miles?: number | null;
    linehaul_cents?: number | null;
    fsc_cents?: number | null;
    accessorials_cents?: number | null;
    bco_share_percent?: number | null;
}): LoadWrite {
    const write: LoadWrite = {};
    if ('load_number' in body) write.loadNumber = body.load_number ?? null;
    if ('status' in body && body.status) write.status = body.status;
    if ('origin_city' in body) write.originCity = body.origin_city ?? null;
    if ('origin_state' in body) write.originState = body.origin_state ?? null;
    if ('destination_city' in body) write.destinationCity = body.destination_city ?? null;
    if ('destination_state' in body) write.destinationState = body.destination_state ?? null;
    if ('pickup_date' in body) write.pickupDate = body.pickup_date ?? null;
    if ('delivery_date' in body) write.deliveryDate = body.delivery_date ?? null;
    if ('broker_or_agent' in body) write.brokerOrAgent = body.broker_or_agent ?? null;
    if ('loaded_miles' in body) write.loadedMiles = body.loaded_miles ?? null;
    if ('linehaul_cents' in body) write.linehaulCents = body.linehaul_cents ?? null;
    if ('fsc_cents' in body) write.fscCents = body.fsc_cents ?? null;
    if ('accessorials_cents' in body) write.accessorialsCents = body.accessorials_cents ?? null;
    if ('bco_share_percent' in body) write.bcoSharePercent = body.bco_share_percent ?? null;
    return write;
}
