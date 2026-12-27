import { computeBcoPay, type ParsedRateConfirmation } from '@/lib/ratecon-parser';

export type ReviewedLoadFields = {
    loadNumber: string | null;
    originCity: string | null;
    originState: string | null;
    destinationCity: string | null;
    destinationState: string | null;
    pickupDate: string | null;
    deliveryDate: string | null;
    loadedMiles: number | null;
    linehaulCents: number | null;
    fscCents: number | null;
    accessorialsCents: number | null;
    bcoSharePercent: number;
    brokerOrAgent: string | null;
};

export type FieldParseResult = { ok: true; fields: ReviewedLoadFields } | { ok: false; error: string };

const TEXT_LIMITS = {
    loadNumber: 64,
    city: 80,
    broker: 120,
} as const;

export function parseReviewedFields(input: {
    loadNumber: string;
    originCity: string;
    originState: string;
    destinationCity: string;
    destinationState: string;
    pickupDate: string;
    deliveryDate: string;
    loadedMiles: string;
    linehaulDollars: string;
    fscDollars: string;
    accessorialsDollars: string;
    bcoSharePercent: string;
    brokerOrAgent: string;
}): FieldParseResult {
    const loadNumber = cleanToken(input.loadNumber, TEXT_LIMITS.loadNumber);
    if (!loadNumber || !/^[A-Za-z0-9][A-Za-z0-9-]{1,63}$/.test(loadNumber)) {
        return { ok: false, error: 'Enter a freight bill number.' };
    }

    const originCity = cleanText(input.originCity, TEXT_LIMITS.city);
    const destinationCity = cleanText(input.destinationCity, TEXT_LIMITS.city);
    if (!originCity || !destinationCity) {
        return { ok: false, error: 'Enter the origin and destination cities.' };
    }

    const originState = cleanState(input.originState);
    const destinationState = cleanState(input.destinationState);
    if (!originState || !destinationState) {
        return { ok: false, error: 'Enter two-letter origin and destination states.' };
    }

    const pickupDate = cleanDate(input.pickupDate);
    if (!pickupDate.ok) {
        return { ok: false, error: 'Pickup date must be a real date.' };
    }
    const deliveryDate = cleanDate(input.deliveryDate);
    if (!deliveryDate.ok) {
        return { ok: false, error: 'Delivery date must be a real date.' };
    }

    const loadedMiles = parseMiles(input.loadedMiles);
    if (!loadedMiles.ok) {
        return { ok: false, error: 'Miles must be a number, like 918 or 1,004.5.' };
    }

    const linehaul = parseDollars(input.linehaulDollars);
    if (!linehaul.ok || linehaul.cents == null) {
        return { ok: false, error: 'Enter the linehaul in dollars.' };
    }
    const fsc = parseDollars(input.fscDollars);
    if (!fsc.ok) {
        return { ok: false, error: 'Fuel surcharge must be a dollar amount or blank.' };
    }
    const accessorials = parseDollars(input.accessorialsDollars);
    if (!accessorials.ok) {
        return { ok: false, error: 'Accessorials must be a dollar amount or blank.' };
    }

    const share = parseShare(input.bcoSharePercent);
    if (!share.ok) {
        return { ok: false, error: 'BCO share must be a percent from 0 to 100.' };
    }

    const pay = computeBcoPay({
        linehaulCents: linehaul.cents,
        fscCents: fsc.cents,
        accessorialsCents: accessorials.cents,
        bcoSharePercent: share.percent,
        loadedMiles: loadedMiles.miles,
    });
    if (pay.bcoGrossCents == null) {
        return { ok: false, error: 'BCO gross could not be calculated from those amounts.' };
    }
    if (loadedMiles.miles != null && loadedMiles.miles > 0 && pay.rpm == null) {
        return { ok: false, error: 'Those amounts make the rate per mile too large to store.' };
    }

    return {
        ok: true,
        fields: {
            loadNumber,
            originCity,
            originState,
            destinationCity,
            destinationState,
            pickupDate: pickupDate.date,
            deliveryDate: deliveryDate.date,
            loadedMiles: loadedMiles.miles,
            linehaulCents: linehaul.cents,
            fscCents: fsc.cents,
            accessorialsCents: accessorials.cents,
            bcoSharePercent: share.percent,
            brokerOrAgent: cleanText(input.brokerOrAgent, TEXT_LIMITS.broker),
        },
    };
}

export function dollarsFromCents(cents: number | null): string {
    if (cents == null) {
        return '';
    }
    return (cents / 100).toFixed(2);
}

export function parserPayload(parsed: ParsedRateConfirmation, submitted: ReviewedLoadFields, source: 'pdf' | 'sample' | 'email_inbound', fileName: string | null) {
    return {
        source,
        fileName,
        fields: {
            loadNumber: parsed.loadNumber,
            originCity: parsed.originCity,
            originState: parsed.originState,
            destinationCity: parsed.destinationCity,
            destinationState: parsed.destinationState,
            pickupDate: parsed.pickupDate,
            deliveryDate: parsed.deliveryDate,
            loadedMiles: parsed.loadedMiles,
            linehaulCents: parsed.linehaulCents,
            fscCents: parsed.fscCents,
            accessorialsCents: parsed.accessorialsCents,
            bcoSharePercent: parsed.bcoSharePercent,
            brokerOrAgent: parsed.brokerOrAgent,
            agentCode: parsed.agentCode,
            pickupAt: parsed.pickupAt,
            deliveryAt: parsed.deliveryAt,
            stopCount: parsed.stopCount,
            stops: parsed.stops,
            bcoGrossCents: parsed.bcoGrossCents,
            rpm: parsed.rpm,
            warnings: parsed.warnings,
        },
        submitted,
    };
}

function cleanText(value: string, max: number): string | null {
    const cleaned = value
        .replace(/[\u0000-\u001F\u007F]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!cleaned) {
        return null;
    }
    return cleaned.slice(0, max);
}

function cleanToken(value: string, max: number): string | null {
    const cleaned = cleanText(value, max);
    if (!cleaned) {
        return null;
    }
    return cleaned.split(/\s+/)[0] ?? null;
}

function cleanState(value: string): string | null {
    const cleaned = value.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(cleaned)) {
        return null;
    }
    return cleaned;
}

function cleanDate(value: string): { ok: true; date: string | null } | { ok: false } {
    const trimmed = value.trim();
    if (!trimmed) {
        return { ok: true, date: null };
    }
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (!match) {
        return { ok: false };
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year < 1990 || year > 2100) {
        return { ok: false };
    }
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
        return { ok: false };
    }
    return { ok: true, date: trimmed };
}

export function parseDollars(value: string): { ok: true; cents: number | null } | { ok: false } {
    const trimmed = value.trim();
    if (!trimmed) {
        return { ok: true, cents: null };
    }
    if (!/^\$?\s*(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\.[0-9]{1,2})?$/.test(trimmed)) {
        return { ok: false };
    }
    const normalized = trimmed.replace(/[$,\s]/g, '');
    const [whole, fraction = ''] = normalized.split('.');
    const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    if (!Number.isSafeInteger(cents) || cents < 0) {
        return { ok: false };
    }
    return { ok: true, cents };
}

export function parseMiles(value: string): { ok: true; miles: number | null } | { ok: false } {
    const trimmed = value.trim();
    if (!trimmed) {
        return { ok: true, miles: null };
    }
    const normalized = trimmed.replace(/,/g, '');
    if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(normalized)) {
        return { ok: false };
    }
    const miles = Number(normalized);
    if (!Number.isFinite(miles) || miles < 0 || miles > 999999.99) {
        return { ok: false };
    }
    return { ok: true, miles };
}

export function parseShare(value: string): { ok: true; percent: number } | { ok: false } {
    const trimmed = value.trim().replace(/%$/, '').trim();
    if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(trimmed)) {
        return { ok: false };
    }
    const percent = Number(trimmed);
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
        return { ok: false };
    }
    return { ok: true, percent: Math.round(percent * 100) / 100 };
}
