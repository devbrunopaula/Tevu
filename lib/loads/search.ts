import { cityState, type DispatchLoad } from '@/lib/loads/dispatch';

export const LOADS_SEARCH_PLACEHOLDER =
    'Search Load #, Agency #, Truck #, Trailer #, City, Agent, Driver...';

export type LoadSearchExtras = {
    referenceNumber: string | null;
    poNumber: string | null;
    truckNumber: string | null;
    trailerNumber: string | null;
    customerName: string | null;
};

export type DispatchLoadSearchable = DispatchLoad & LoadSearchExtras;

function includesNeedle(haystack: string | null | undefined, needle: string): boolean {
    if (!haystack) {
        return false;
    }
    return haystack.toLowerCase().includes(needle);
}

function collectStopText(load: DispatchLoad): string[] {
    const parts: string[] = [];
    for (const stop of load.stops) {
        parts.push(cityState(stop.city, stop.state));
        if (stop.city) {
            parts.push(stop.city);
        }
        if (stop.state) {
            parts.push(stop.state);
        }
    }
    return parts;
}

/** Case-insensitive match across load table search fields (client-side list filter). */
export function loadMatchesExpandedSearch(load: DispatchLoadSearchable, query: string): boolean {
    const needle = query.trim().toLowerCase();
    if (!needle) {
        return true;
    }
    const extras = load;
    const candidates = [
        load.loadNumber,
        extras.referenceNumber,
        extras.poNumber,
        extras.truckNumber,
        extras.trailerNumber,
        extras.customerName,
        load.brokerOrAgent,
        load.agentCode,
        load.driverName,
        load.originCity,
        load.originState,
        load.destinationCity,
        load.destinationState,
        cityState(load.originCity, load.originState),
        cityState(load.destinationCity, load.destinationState),
        ...collectStopText(load),
    ];
    return candidates.some((value) => includesNeedle(value, needle));
}

const STRING_KEYS = [
    'referenceNumber',
    'reference',
    'refNumber',
    'referenceNo',
    'poNumber',
    'po',
    'purchaseOrder',
    'truckNumber',
    'truck',
    'unitNumber',
    'trailerNumber',
    'trailer',
    'customerName',
    'customer',
] as const;

function pickPayloadString(source: Record<string, unknown> | null, keys: readonly string[]): string | null {
    if (!source) {
        return null;
    }
    for (const key of keys) {
        const raw = source[key];
        if (typeof raw === 'string' && raw.trim()) {
            return raw.trim();
        }
        if (raw && typeof raw === 'object' && 'value' in raw) {
            const value = (raw as { value?: unknown }).value;
            if (typeof value === 'string' && value.trim()) {
                return value.trim();
            }
        }
    }
    return null;
}

/** Pull optional search-only fields from a load's parsed_payload snapshot. */
export function searchExtrasFromPayload(payload: unknown): LoadSearchExtras {
    if (!payload || typeof payload !== 'object') {
        return { referenceNumber: null, poNumber: null, truckNumber: null, trailerNumber: null, customerName: null };
    }
    const root = payload as Record<string, unknown>;
    const fields = (root.fields && typeof root.fields === 'object' ? root.fields : null) as Record<string, unknown> | null;
    const submitted = (root.submitted && typeof root.submitted === 'object' ? root.submitted : null) as Record<string, unknown> | null;
    const merged = { ...fields, ...submitted };
    return {
        referenceNumber: pickPayloadString(merged, ['referenceNumber', 'reference', 'refNumber', 'referenceNo']),
        poNumber: pickPayloadString(merged, ['poNumber', 'po', 'purchaseOrder']),
        truckNumber: pickPayloadString(merged, ['truckNumber', 'truck', 'unitNumber', 'truckUnitNumber']),
        trailerNumber: pickPayloadString(merged, ['trailerNumber', 'trailer']),
        customerName: pickPayloadString(merged, ['customerName', 'customer']),
    };
}