import type { ParsedStop } from '@/lib/ratecon-parser';
import type { CreateLoadStop } from '@/lib/loads/create-form';
import { formFromPayload } from '@/lib/loads/create-form';

export type PayloadFieldStop = ParsedStop & {
    address?: string | null;
    zip?: string | null;
    locationName?: string | null;
};

function asText(value: unknown, max: number): string | null {
    if (typeof value !== 'string') {
        return null;
    }
    const cleaned = value.replace(/\s+/g, ' ').trim();
    return cleaned ? cleaned.slice(0, max) : null;
}

function asState(value: unknown): string | null {
    if (typeof value !== 'string' || !/^[A-Za-z]{2}$/.test(value)) {
        return null;
    }
    return value.toUpperCase();
}

/** Reads the ordered stop chain saved on the load row at `loads.parsed_payload.fields.stops`. */
export function readFieldStopsFromPayload(payload: unknown): PayloadFieldStop[] {
    if (!payload || typeof payload !== 'object') {
        return [];
    }
    const fields = (payload as { fields?: unknown }).fields;
    if (!fields || typeof fields !== 'object' || !Array.isArray((fields as { stops?: unknown }).stops)) {
        return [];
    }
    const stops: PayloadFieldStop[] = [];
    for (const entry of (fields as { stops: unknown[] }).stops) {
        if (!entry || typeof entry !== 'object') {
            continue;
        }
        const stop = entry as Record<string, unknown>;
        if (stop.kind !== 'pickup' && stop.kind !== 'drop') {
            continue;
        }
        stops.push({
            kind: stop.kind,
            city: asText(stop.city, 80),
            state: asState(stop.state),
            date: typeof stop.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(stop.date) ? stop.date : null,
            time: typeof stop.time === 'string' && /^\d{2}:\d{2}$/.test(stop.time) ? stop.time : null,
            address: asText(stop.address, 200),
            zip: asText(stop.zip, 16),
            locationName: asText(stop.locationName, 120),
        });
    }
    return stops;
}

export function createFormStopsFromPayload(payload: unknown): CreateLoadStop[] {
    return formFromPayload(payload).stops;
}

export function enrichFieldStopsWithCreateForm(fieldStops: PayloadFieldStop[], payload: unknown): PayloadFieldStop[] {
    const formStops = createFormStopsFromPayload(payload);
    if (formStops.length === 0) {
        return fieldStops;
    }
    return fieldStops.map((stop, index) => {
        const form = formStops[index] ?? formStops.find((entry) => entry.city === stop.city && entry.state?.toUpperCase() === stop.state);
        if (!form) {
            return stop;
        }
        return {
            ...stop,
            address: stop.address ?? form.address ?? null,
            zip: stop.zip ?? form.zip ?? null,
            locationName: stop.locationName ?? form.locationName ?? null,
            city: stop.city ?? form.city ?? null,
            state: stop.state ?? (form.state ? form.state.toUpperCase() : null),
        };
    });
}