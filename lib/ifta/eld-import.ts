import { extractPdfText } from '@/lib/ratecon-pdf';
import { matchMotiveStopsToLoads, parseMotiveEldText, SYNTHETIC_MOTIVE_ELD_TEXT, type MotiveLoadMatchCandidate, type MotiveMatchedStop, type MotiveEldParseResult } from '@/lib/ifta/motive-eld-pdf';
import { listTenantLoads } from '@/lib/loads/queries';
import { createClient } from '@/lib/supabase/server';
import { RouteCompareError } from '@/lib/ifta/errors';

export type EldImportPreview = MotiveEldParseResult & {
    matches: MotiveMatchedStop[];
};

function toIsoDate(value: string | null): string | null {
    if (!value) {
        return null;
    }
    const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
    if (us) {
        return `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}`;
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
        return value.slice(0, 10);
    }
    return null;
}

async function matchParsedEldToLoads(tenantId: string, parsed: MotiveEldParseResult): Promise<EldImportPreview> {
    const { loads } = await listTenantLoads(tenantId);
    const candidates: MotiveLoadMatchCandidate[] = loads.map((load) => ({
        loadId: load.id,
        loadNumber: load.loadNumber,
        originCity: load.originCity,
        originState: load.originState,
        destinationCity: load.destinationCity,
        destinationState: load.destinationState,
        pickupDate: load.pickupDate,
        deliveryDate: load.deliveryDate,
    }));
    return { ...parsed, matches: matchMotiveStopsToLoads(parsed, candidates) };
}

export async function previewMotiveEldPdf(tenantId: string, bytes: Uint8Array): Promise<EldImportPreview> {
    const text = await extractPdfText(bytes);
    if (!text.trim()) {
        throw new RouteCompareError('That PDF did not contain readable ELD log text.', 422, 'eld_pdf_empty');
    }
    const parsed = parseMotiveEldText(text);
    if (parsed.days.length === 0) {
        throw new RouteCompareError('Could not find a Motive-style 9-column ELD table in that PDF.', 422, 'eld_pdf_unparsed');
    }
    return matchParsedEldToLoads(tenantId, parsed);
}

export async function previewSampleMotiveEld(tenantId: string): Promise<EldImportPreview> {
    return matchParsedEldToLoads(tenantId, parseMotiveEldText(SYNTHETIC_MOTIVE_ELD_TEXT));
}

export async function applyMotiveEldImport(input: {
    tenantId: string;
    preview: EldImportPreview;
    gallonsByStop?: Record<string, number>;
}): Promise<{ fuelStopsSaved: number; odometerDaysSaved: number }> {
    const supabase = createClient();
    let fuelStopsSaved = 0;
    for (let index = 0; index < input.preview.matches.length; index += 1) {
        const stop = input.preview.matches[index];
        if (!stop) {
            continue;
        }
        const gallons = input.gallonsByStop?.[String(index)] ?? 50;
        if (!(gallons > 0)) {
            continue;
        }
        const purchasedAt = stop.timestamp && !Number.isNaN(Date.parse(stop.timestamp)) ? new Date(stop.timestamp).toISOString() : new Date().toISOString();
        const jurisdiction = stop.state && /^[A-Z]{2}$/.test(stop.state) ? stop.state : null;
        const { error } = await supabase.from('fuel_purchases').insert({
            tenant_id: input.tenantId,
            purchased_at: purchasedAt,
            gallons,
            total_cents: 0,
            fuel_type: 'diesel',
            jurisdiction,
            station_city: stop.city ? stop.city.slice(0, 100) : null,
            station_address: stop.location ? stop.location.slice(0, 200) : null,
            odometer: stop.odometer != null ? Math.round(stop.odometer) : null,
            vendor: 'ELD fuel stop',
        });
        if (!error) {
            fuelStopsSaved += 1;
        }
    }

    let odometerDaysSaved = 0;
    for (const day of input.preview.days) {
        const logDate = toIsoDate(day.header.logDate);
        if (!logDate) {
            continue;
        }
        const { error } = await supabase.from('ifta_trip_odometers').insert({
            tenant_id: input.tenantId,
            log_date: logDate,
            start_odometer: day.header.startOdometer,
            end_odometer: day.header.endOdometer,
            distance_miles: day.header.distanceMiles,
            shipping_docs: day.header.shippingDocs,
            source: 'motive_eld_pdf',
        });
        if (!error) {
            odometerDaysSaved += 1;
        }
    }
    return { fuelStopsSaved, odometerDaysSaved };
}
