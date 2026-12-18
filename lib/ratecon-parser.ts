/**
 * Landstar-style rate confirmation text parser.
 *
 * Money is integer US cents. BCO gross is the carrier share of linehaul plus
 * 100% of fuel surcharge and 100% of accessorials:
 *
 *   bcoGrossCents = round(linehaulCents * bcoSharePercent / 100)
 *                   + (fscCents ?? 0)
 *                   + (accessorialsCents ?? 0)
 *   rpm           = round((bcoGrossCents / 100) / loadedMiles, 4)
 *
 * The same formula is enforced by public.set_load_pay_fields(). When the PDF
 * does not state a BCO share, the value is 65 and the source is "defaulted".
 * Missing fuel or accessorials stay null on the field and count as zero in
 * the gross. Missing linehaul leaves the gross and RPM null.
 */

export const DEFAULT_BCO_SHARE_PERCENT = 65;

export type FieldSource = 'extracted' | 'defaulted' | 'missing';

export type ParsedField<T> = {
    value: T | null;
    source: FieldSource;
};

export type ParsedRateConfirmation = {
    loadNumber: ParsedField<string>;
    originCity: ParsedField<string>;
    originState: ParsedField<string>;
    destinationCity: ParsedField<string>;
    destinationState: ParsedField<string>;
    pickupDate: ParsedField<string>;
    deliveryDate: ParsedField<string>;
    loadedMiles: ParsedField<number>;
    linehaulCents: ParsedField<number>;
    fscCents: ParsedField<number>;
    accessorialsCents: ParsedField<number>;
    bcoSharePercent: ParsedField<number>;
    brokerOrAgent: ParsedField<string>;
    bcoGrossCents: number | null;
    rpm: number | null;
    rawText: string;
    warnings: string[];
};

export type BcoPayInput = {
    linehaulCents: number | null;
    fscCents: number | null;
    accessorialsCents: number | null;
    bcoSharePercent: number | null;
    loadedMiles: number | null;
};

const MONTHS: Record<string, number> = {
    jan: 1,
    january: 1,
    feb: 2,
    february: 2,
    mar: 3,
    march: 3,
    apr: 4,
    april: 4,
    may: 5,
    jun: 6,
    june: 6,
    jul: 7,
    july: 7,
    aug: 8,
    august: 8,
    sep: 9,
    sept: 9,
    september: 9,
    oct: 10,
    october: 10,
    nov: 11,
    november: 11,
    dec: 12,
    december: 12,
};

const LOAD_NUMBER_PATTERNS = [/^(?:freight\s*bill(?:\s*(?:number|no\.?|#))?|fb\s*#)\s*[:#]?\s*(.*)$/i, /^(?:load\s*(?:number|no\.?|#))\s*[:#]?\s*(.*)$/i];

const ORIGIN_PATTERNS = [/^(?:origin(?:\s*city)?|pickup(?:\s*location)?|shipper|ship\s*from|from)\s*:\s*(.*)$/i];

const DESTINATION_PATTERNS = [/^(?:destination(?:\s*city)?|consignee|ship\s*to|delivery(?:\s*location)?|to)\s*:\s*(.*)$/i];

const ORIGIN_STATE_PATTERNS = [/^(?:origin|pickup)\s*state\s*:\s*(.*)$/i];

const DESTINATION_STATE_PATTERNS = [/^(?:destination|delivery)\s*state\s*:\s*(.*)$/i];

const PICKUP_DATE_PATTERNS = [/^(?:pickup\s*date|pick\s*up\s*date|pick-up\s*date|pu\s*date|ship\s*date)\s*:\s*(.*)$/i];

const DELIVERY_DATE_PATTERNS = [/^(?:delivery\s*date|del\s*date|drop\s*date)\s*:\s*(.*)$/i];

const MILES_PATTERNS = [/^(?:loaded\s*miles|loaded\s*mileage)\s*:\s*(.*)$/i, /^total\s*miles\s*:\s*(.*)$/i, /^miles\s*:\s*(.*)$/i];

const LINEHAUL_PATTERNS = [/^(?:line\s*-?\s*haul(?:\s*rate)?|lh)\s*:\s*(.*)$/i];

const FSC_PATTERNS = [/^(?:fuel\s*surcharge|fsc)\s*:\s*(.*)$/i];

const ACCESSORIAL_PATTERNS = [/^(?:accessorials?(?:\s*charges)?|lumper)\s*:\s*(.*)$/i];

const SHARE_PATTERNS = [/^(?:bco\s*share|bco\s*(?:%|percent(?:age)?)|carrier\s*(?:share|percent(?:age)?))\s*:\s*(.*)$/i];

const BROKER_PATTERNS = [/^(?:broker(?:\s*\/\s*agent)?)\s*:\s*(.*)$/i, /^agent\s*:\s*(.*)$/i];

export function computeBcoPay(input: BcoPayInput): { bcoGrossCents: number | null; rpm: number | null } {
    const { linehaulCents, bcoSharePercent, loadedMiles } = input;
    if (linehaulCents == null || bcoSharePercent == null || !Number.isFinite(linehaulCents) || !Number.isFinite(bcoSharePercent)) {
        return { bcoGrossCents: null, rpm: null };
    }
    if (linehaulCents < 0 || bcoSharePercent < 0 || bcoSharePercent > 100) {
        return { bcoGrossCents: null, rpm: null };
    }

    const fsc = input.fscCents ?? 0;
    const accessorials = input.accessorialsCents ?? 0;
    if (!Number.isFinite(fsc) || !Number.isFinite(accessorials) || fsc < 0 || accessorials < 0) {
        return { bcoGrossCents: null, rpm: null };
    }

    const shareCents = Math.round((linehaulCents * bcoSharePercent) / 100);
    const bcoGrossCents = shareCents + fsc + accessorials;
    if (!Number.isSafeInteger(bcoGrossCents)) {
        return { bcoGrossCents: null, rpm: null };
    }
    if (loadedMiles == null || !Number.isFinite(loadedMiles) || loadedMiles <= 0) {
        return { bcoGrossCents, rpm: null };
    }

    const rpm = Math.round((bcoGrossCents / 100 / loadedMiles) * 10000) / 10000;
    if (!Number.isFinite(rpm) || rpm < 0 || rpm > 9999.9999) {
        return { bcoGrossCents, rpm: null };
    }
    return { bcoGrossCents, rpm };
}

export function formatCents(cents: number | null): string {
    if (cents == null || !Number.isFinite(cents)) {
        return '—';
    }
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
}

export function formatRpm(rpm: number | null): string {
    if (rpm == null || !Number.isFinite(rpm)) {
        return '—';
    }
    return `$${rpm.toFixed(4)} / mi`;
}

export function formatIsoDate(value: string | null): string {
    if (!value) {
        return '—';
    }
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (!match) {
        return value;
    }
    return `${match[2]}/${match[3]}/${match[1]}`;
}

export function parseRateConfirmation(rawText: string): ParsedRateConfirmation {
    const original = typeof rawText === 'string' ? rawText : '';
    const normalized = original
        .replace(/\u00a0/g, ' ')
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n');
    const lines = normalized
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
    const warnings: string[] = [];

    if (!normalized.trim()) {
        warnings.push('No text was extracted.');
    }

    const loadRaw = takeFirst(lines, LOAD_NUMBER_PATTERNS);
    const loadNumber = cleanLoadNumber(loadRaw?.raw ?? null);
    if (loadRaw && !loadNumber) {
        warnings.push('Freight bill number was present but could not be read.');
    } else if (!loadNumber) {
        warnings.push('Freight bill number was not found.');
    }

    const originRaw = takeFirst(lines, ORIGIN_PATTERNS);
    const originParts = parseCityState(originRaw?.raw ?? null);
    const originStateLine = parseState(takeFirst(lines, ORIGIN_STATE_PATTERNS)?.raw ?? null);
    const originCity = originParts.city;
    const originState = originParts.state ?? originStateLine;

    const destinationRaw = takeFirst(lines, DESTINATION_PATTERNS);
    const destinationParts = parseCityState(destinationRaw?.raw ?? null);
    const destinationStateLine = parseState(takeFirst(lines, DESTINATION_STATE_PATTERNS)?.raw ?? null);
    const destinationCity = destinationParts.city;
    const destinationState = destinationParts.state ?? destinationStateLine;

    const pickupRaw = takeFirst(lines, PICKUP_DATE_PATTERNS);
    const pickupDate = parseDateToken(pickupRaw?.raw ?? null);
    if (pickupRaw && !pickupDate) {
        warnings.push('Pickup date was present but could not be read.');
    }

    const deliveryRaw = takeFirst(lines, DELIVERY_DATE_PATTERNS);
    const deliveryDate = parseDateToken(deliveryRaw?.raw ?? null);
    if (deliveryRaw && !deliveryDate) {
        warnings.push('Delivery date was present but could not be read.');
    }

    const milesRaw = takeFirst(lines, MILES_PATTERNS);
    const loadedMiles = parseMilesToken(milesRaw?.raw ?? null);
    if (milesRaw && loadedMiles == null) {
        warnings.push('Miles were present but could not be read.');
    } else if (loadedMiles == null) {
        warnings.push('Loaded miles were not found, so RPM stays blank.');
    }

    const linehaulRaw = takeFirst(lines, LINEHAUL_PATTERNS);
    const linehaulCents = parseMoneyToken(linehaulRaw?.raw ?? null);
    if (linehaulRaw && linehaulCents == null) {
        warnings.push('Linehaul was present but could not be read as dollars.');
    } else if (linehaulCents == null) {
        warnings.push('Linehaul was not found, so BCO gross stays blank.');
    }

    const fscRaw = takeFirst(lines, FSC_PATTERNS);
    const fscCents = parseMoneyToken(fscRaw?.raw ?? null);
    if (fscRaw && fscCents == null) {
        warnings.push('Fuel surcharge was present but could not be read as dollars.');
    }

    const accessorialRaw = takeFirst(lines, ACCESSORIAL_PATTERNS);
    const accessorialsCents = parseMoneyToken(accessorialRaw?.raw ?? null);
    if (accessorialRaw && accessorialsCents == null) {
        warnings.push('Accessorials were present but could not be read as dollars.');
    }

    const shareRaw = takeFirst(lines, SHARE_PATTERNS);
    const parsedShare = parsePercentToken(shareRaw?.raw ?? null);
    let bcoSharePercent: ParsedField<number>;
    if (shareRaw && parsedShare == null) {
        warnings.push('BCO share was present but could not be read. Using 65%.');
        bcoSharePercent = { value: DEFAULT_BCO_SHARE_PERCENT, source: 'defaulted' };
    } else if (parsedShare == null) {
        warnings.push('BCO share was not on the PDF. Using 65%.');
        bcoSharePercent = { value: DEFAULT_BCO_SHARE_PERCENT, source: 'defaulted' };
    } else {
        bcoSharePercent = { value: parsedShare, source: 'extracted' };
    }

    const brokerRaw = takeFirst(lines, BROKER_PATTERNS);
    const brokerOrAgent = cleanPlain(brokerRaw?.raw ?? null, 120);

    const pay = computeBcoPay({
        linehaulCents,
        fscCents,
        accessorialsCents,
        bcoSharePercent: bcoSharePercent.value,
        loadedMiles,
    });

    return {
        loadNumber: field(loadNumber),
        originCity: field(originCity),
        originState: field(originState),
        destinationCity: field(destinationCity),
        destinationState: field(destinationState),
        pickupDate: field(pickupDate),
        deliveryDate: field(deliveryDate),
        loadedMiles: field(loadedMiles),
        linehaulCents: field(linehaulCents),
        fscCents: field(fscCents),
        accessorialsCents: field(accessorialsCents),
        bcoSharePercent,
        brokerOrAgent: field(brokerOrAgent),
        bcoGrossCents: pay.bcoGrossCents,
        rpm: pay.rpm,
        rawText: original,
        warnings,
    };
}

function field<T>(value: T | null): ParsedField<T> {
    return value == null ? { value: null, source: 'missing' } : { value, source: 'extracted' };
}

function takeFirst(lines: string[], patterns: RegExp[]): { raw: string } | null {
    for (const pattern of patterns) {
        for (let index = 0; index < lines.length; index += 1) {
            const match = lines[index]?.match(pattern);
            if (!match) {
                continue;
            }
            const inline = (match[1] ?? '').trim();
            if (inline) {
                return { raw: inline };
            }
            const next = lines[index + 1]?.trim() ?? '';
            if (next && !/^[A-Za-z].{0,40}:/.test(next)) {
                return { raw: next };
            }
        }
    }
    return null;
}

function cleanPlain(value: string | null, max: number): string | null {
    if (!value) {
        return null;
    }
    const cleaned = value
        .replace(/[\u0000-\u001F\u007F]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!cleaned) {
        return null;
    }
    return cleaned.slice(0, max);
}

function cleanLoadNumber(value: string | null): string | null {
    const cleaned = cleanPlain(value, 64);
    if (!cleaned) {
        return null;
    }
    const token = cleaned.split(/\s+/)[0] ?? '';
    if (!/^[A-Za-z0-9][A-Za-z0-9-]{1,63}$/.test(token)) {
        return null;
    }
    return token;
}

function parseCityState(value: string | null): { city: string | null; state: string | null } {
    const cleaned = cleanPlain(value, 80);
    if (!cleaned) {
        return { city: null, state: null };
    }
    const match = cleaned.match(/^(.+?),\s*([A-Za-z]{2})\b/);
    if (!match) {
        return { city: cleaned, state: null };
    }
    const city = cleanPlain(match[1] ?? null, 80);
    return { city, state: (match[2] ?? '').toUpperCase() };
}

function parseState(value: string | null): string | null {
    const cleaned = cleanPlain(value, 8);
    if (!cleaned) {
        return null;
    }
    const match = cleaned.match(/\b([A-Za-z]{2})\b/);
    return match ? (match[1] ?? '').toUpperCase() : null;
}

function parseMoneyToken(value: string | null): number | null {
    if (!value) {
        return null;
    }
    const match = value.match(/\$?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\.([0-9]{1,2}))?/);
    if (!match) {
        return null;
    }
    const whole = Number((match[1] ?? '').replace(/,/g, ''));
    const fraction = Number((match[2] ?? '').padEnd(2, '0') || '0');
    if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(fraction)) {
        return null;
    }
    const cents = whole * 100 + fraction;
    if (!Number.isSafeInteger(cents) || cents < 0) {
        return null;
    }
    return cents;
}

function parseMilesToken(value: string | null): number | null {
    if (!value) {
        return null;
    }
    const match = value.match(/([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\.([0-9]{1,2}))?/);
    if (!match) {
        return null;
    }
    const miles = Number(`${(match[1] ?? '').replace(/,/g, '')}${match[2] ? `.${match[2]}` : ''}`);
    if (!Number.isFinite(miles) || miles < 0 || miles > 999999.99) {
        return null;
    }
    return miles;
}

function parsePercentToken(value: string | null): number | null {
    if (!value) {
        return null;
    }
    const match = value.match(/([0-9]+(?:\.[0-9]+)?)\s*%?/);
    if (!match) {
        return null;
    }
    let percent = Number(match[1]);
    if (!Number.isFinite(percent)) {
        return null;
    }
    if (!value.includes('%') && percent > 0 && percent <= 1) {
        percent *= 100;
    }
    percent = Math.round(percent * 100) / 100;
    if (percent < 0 || percent > 100) {
        return null;
    }
    return percent;
}

function parseDateToken(value: string | null): string | null {
    if (!value) {
        return null;
    }
    const iso = value.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
    if (iso) {
        return calendarDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    }
    const numeric = value.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/);
    if (numeric) {
        let year = Number(numeric[3]);
        if (year < 100) {
            year += year < 70 ? 2000 : 1900;
        }
        return calendarDate(year, Number(numeric[1]), Number(numeric[2]));
    }
    const named = value.match(
        /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2}),?\s+(\d{4})\b/i,
    );
    if (!named) {
        return null;
    }
    const month = MONTHS[(named[1] ?? '').toLowerCase()];
    if (!month) {
        return null;
    }
    return calendarDate(Number(named[3]), month, Number(named[2]));
}

function calendarDate(year: number, month: number, day: number): string | null {
    if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
        return null;
    }
    if (year < 1990 || year > 2100) {
        return null;
    }
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
        return null;
    }
    const monthText = String(month).padStart(2, '0');
    const dayText = String(day).padStart(2, '0');
    return `${year}-${monthText}-${dayText}`;
}
