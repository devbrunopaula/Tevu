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
 * The database keeps four decimal places. Screens show that rate rounded to
 * two decimals as `$3.06 / mi`. The same formula is enforced by
 * public.set_load_pay_fields(). When the PDF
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

export type ParsedStop = {
    kind: 'pickup' | 'drop';
    city: string | null;
    state: string | null;
    date: string | null;
    time: string | null;
};

export type ParsedRateConfirmation = {
    loadNumber: ParsedField<string>;
    originCity: ParsedField<string>;
    originState: ParsedField<string>;
    destinationCity: ParsedField<string>;
    destinationState: ParsedField<string>;
    pickupDate: ParsedField<string>;
    deliveryDate: ParsedField<string>;
    pickupAt: ParsedField<string>;
    deliveryAt: ParsedField<string>;
    loadedMiles: ParsedField<number>;
    linehaulCents: ParsedField<number>;
    fscCents: ParsedField<number>;
    accessorialsCents: ParsedField<number>;
    bcoSharePercent: ParsedField<number>;
    brokerOrAgent: ParsedField<string>;
    agentCode: ParsedField<string>;
    stopCount: number | null;
    stops: ParsedStop[];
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

/** Matches grouped thousands or plain integers; keep in sync with parseMilesToken. */
const MILES_NUMBER_CAPTURE = '(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\\.[0-9]{1,2})?';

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

/** Display rounding. The stored rpm value stays at 4 decimal places. */
export function roundRpm(rpm: number): number {
    return Number(rpm.toFixed(2));
}

export function formatRpm(rpm: number | null): string {
    if (rpm == null || !Number.isFinite(rpm)) {
        return '—';
    }
    return `$${roundRpm(rpm).toFixed(2)} / mi`;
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
    const normalized = normalizeRateconText(original);
    if (detectLandstarBcoLoadDetail(normalized)) {
        return parseLandstarBcoLoadDetail(original, normalized);
    }
    if (detectLandstarCustomerAgreement(normalized)) {
        return parseLandstarCustomerAgreement(original, normalized);
    }
    return parseGenericRateConfirmation(original, normalized);
}

function normalizeRateconText(original: string): string {
    return original
        .replace(/\u00a0/g, ' ')
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n');
}

function parseGenericRateConfirmation(original: string, normalized: string): ParsedRateConfirmation {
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
    const pickupTime = parseClock(pickupRaw?.raw ?? null);
    if (pickupRaw && !pickupDate) {
        warnings.push('Pickup date was present but could not be read.');
    }

    const deliveryRaw = takeFirst(lines, DELIVERY_DATE_PATTERNS);
    const deliveryDate = parseDateToken(deliveryRaw?.raw ?? null);
    const deliveryTime = parseClock(deliveryRaw?.raw ?? null);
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
    const agentCode = extractAgencyCode(normalized, brokerOrAgent);
    const stops = buildLaneStops({
        originCity,
        originState,
        destinationCity,
        destinationState,
        pickupDate,
        pickupTime,
        deliveryDate,
        deliveryTime,
    });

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
        pickupAt: field(appointmentTimestamp(pickupDate, pickupTime)),
        deliveryAt: field(appointmentTimestamp(deliveryDate, deliveryTime)),
        loadedMiles: field(loadedMiles),
        linehaulCents: field(linehaulCents),
        fscCents: field(fscCents),
        accessorialsCents: field(accessorialsCents),
        bcoSharePercent,
        brokerOrAgent: field(brokerOrAgent),
        agentCode: field(agentCode),
        stopCount: stops.length > 0 ? stops.length : null,
        stops,
        bcoGrossCents: pay.bcoGrossCents,
        rpm: pay.rpm,
        rawText: original,
        warnings,
    };
}

function field<T>(value: T | null): ParsedField<T> {
    return value == null ? { value: null, source: 'missing' } : { value, source: 'extracted' };
}

const POSTING_CODE = /\bposting\s+code\s*[:#-]?\s*([A-Za-z]{3})\b/i;
const LABELED_AGENCY_CODE = /(?:agency|agent)\s+code\s*[:#-]?\s*([A-Za-z]{3})\b/i;

/**
 * Landstar agency codes are three letters (KCH, BDR, SBL). Priority:
 * labeled "Posting Code", then "Agency Code" / "Agent Code", then the agency
 * name itself (bare three letters, leading code before the name, or suffix after a dash).
 */
export function extractAgencyCode(documentText: string | null | undefined, agencyName: string | null | undefined): string | null {
    const doc = documentText ?? '';
    const posting = doc.match(POSTING_CODE);
    if (posting?.[1]) {
        return posting[1].toUpperCase();
    }
    const labeled = `${doc}\n${agencyName ?? ''}`.match(LABELED_AGENCY_CODE);
    if (labeled?.[1]) {
        return labeled[1].toUpperCase();
    }
    if (!agencyName) {
        return null;
    }
    const trimmed = agencyName.trim();
    const exact = trimmed.match(/^([A-Za-z]{3})$/);
    if (exact?.[1]) {
        return exact[1].toUpperCase();
    }
    const lead = trimmed.match(/^([A-Z]{3})(?:\s*[-–—/|]\s*|\s+)(?=\S)/);
    if (lead?.[1]) {
        return lead[1];
    }
    const trail = trimmed.match(/[-–—]\s*([A-Za-z]{3})\s*$/);
    if (trail?.[1]) {
        return trail[1].toUpperCase();
    }
    return null;
}

export function buildLaneStops(input: {
    originCity: string | null;
    originState: string | null;
    destinationCity: string | null;
    destinationState: string | null;
    pickupDate: string | null;
    pickupTime: string | null;
    deliveryDate: string | null;
    deliveryTime: string | null;
}): ParsedStop[] {
    const stops: ParsedStop[] = [];
    if (input.originCity || input.originState || input.pickupDate) {
        stops.push({
            kind: 'pickup',
            city: input.originCity,
            state: input.originState,
            date: input.pickupDate,
            time: input.pickupTime,
        });
    }
    if (input.destinationCity || input.destinationState || input.deliveryDate) {
        stops.push({
            kind: 'drop',
            city: input.destinationCity,
            state: input.destinationState,
            date: input.deliveryDate,
            time: input.deliveryTime,
        });
    }
    return stops;
}

function parseClock(value: string | null | undefined): string | null {
    if (!value) {
        return null;
    }
    const match = value.match(/\b(\d{1,2}):(\d{2})\b/);
    if (!match) {
        return null;
    }
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour > 23 || minute > 59) {
        return null;
    }
    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function appointmentTimestamp(date: string | null, time: string | null): string | null {
    if (!date || !time) {
        return null;
    }
    return `${date}T${time}:00`;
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

function detectLandstarBcoLoadDetail(text: string): boolean {
    const flat = text.replace(/\s+/g, ' ');
    return /BCO\s+Load\s+Detail/i.test(flat) || /Capacity\s+Line\s+Haul/i.test(flat) || (/Stop\s*#\s*\d+/i.test(flat) && /Actual\s+Customer\s+Charges/i.test(flat));
}

function detectLandstarCustomerAgreement(text: string): boolean {
    const flat = text.replace(/\s+/g, ' ');
    return (
        /Customer\s+Rate\s+Confirmation\s+Agreement/i.test(flat) ||
        (/Agency\s+Information/i.test(flat) && /Rate\s+Summary/i.test(flat)) ||
        (/Load\s+Origin/i.test(flat) && /Load\s+Destination/i.test(flat))
    );
}

function titleCaseCityName(raw: string | null): string | null {
    const cleaned = cleanPlain(raw, 80);
    if (!cleaned) {
        return null;
    }
    return cleaned
        .split(/\s+/)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
        .join(' ');
}

function parseCityStZipBlock(block: string): { city: string | null; state: string | null } {
    const match = block.match(/City\s*ST\s*Zip\s+([^,]+),\s*([A-Za-z]{2})\b/i);
    if (!match) {
        return { city: null, state: null };
    }
    return { city: titleCaseCityName(match[1] ?? null), state: (match[2] ?? '').toUpperCase() };
}

function parseStopSchedule(block: string): { date: string | null; time: string | null } {
    const appointment = block.match(/Appointment(?:\s*Time)?(?:\s*-\s*Appointment\s*#)?\s*(\d{1,2}\/\d{1,2}\/\d{4})(?:[ T]+(\d{1,2}:\d{2}))?/i);
    if (appointment?.[1]) {
        return { date: parseDateToken(appointment[1]), time: parseClock(appointment[2] ?? null) };
    }
    const target = block.match(/Target(?:\s*Time)?(?:\s*-\s*Target\s*#)?\s*(\d{1,2}\/\d{1,2}\/\d{4})(?:[ T]+(\d{1,2}:\d{2}))?/i);
    if (target?.[1]) {
        return { date: parseDateToken(target[1]), time: parseClock(target[2] ?? null) };
    }
    return { date: null, time: null };
}

function stopFromBco(stop: BcoStop): ParsedStop {
    const place = parseCityStZipBlock(stop.body);
    const schedule = parseStopSchedule(stop.body);
    return { kind: stop.kind, city: place.city, state: place.state, date: schedule.date, time: schedule.time };
}

type BcoStop = { kind: 'pickup' | 'drop'; body: string };

function splitBcoStops(text: string): BcoStop[] {
    const pattern = /Stop\s*#\s*\d+\s*(Pickup|Drop)\b/gi;
    const anchors: { kind: 'pickup' | 'drop'; contentStart: number; index: number }[] = [];
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
        anchors.push({
            kind: (match[1] ?? '').toLowerCase() === 'pickup' ? 'pickup' : 'drop',
            contentStart: match.index + match[0].length,
            index: match.index,
        });
    }
    const stops: BcoStop[] = [];
    for (let i = 0; i < anchors.length; i += 1) {
        const end = i + 1 < anchors.length ? anchors[i + 1].index : text.length;
        stops.push({ kind: anchors[i].kind, body: text.slice(anchors[i].contentStart, end) });
    }
    return stops;
}

function lastDollarOnLineHaulSegment(segment: string): number | null {
    const amounts = Array.from(segment.matchAll(/\$([0-9]{1,3}(?:,[0-9]{3})*\.[0-9]{2})/g));
    const last = amounts.at(-1);
    return last?.[1] ? parseMoneyToken(`$${last[1]}`) : null;
}

function parseBcoLinehaulCents(text: string): number | null {
    const section = text.match(/Capacity\s+Line\s+Haul([\s\S]*?)(?:Capacity\s+Accessorials|Vendor\s+Charges|Actual\s+Customer\s+Charges|$)/i);
    const chunk = section?.[1] ?? '';
    const totalLh = chunk.match(/Total\s+Line\s+Haul\s*\$([0-9]{1,3}(?:,[0-9]{3})*\.[0-9]{2})/i);
    if (totalLh?.[1]) {
        return parseMoneyToken(`$${totalLh[1]}`);
    }
    const lineHaulSegments = Array.from(chunk.matchAll(/Line\s+Haul[\s\S]*?(?=Line\s+Haul|Capacity\s+Accessorials|Vendor\s+Charges|$)/gi));
    for (const segment of lineHaulSegments) {
        const value = lastDollarOnLineHaulSegment(segment[0]);
        if (value != null) {
            return value;
        }
    }
    const flatLineHaul = chunk.match(/Line\s+Haul[\s\S]*/i);
    if (flatLineHaul?.[0]) {
        const value = lastDollarOnLineHaulSegment(flatLineHaul[0]);
        if (value != null) {
            return value;
        }
    }

    const customer = text.match(/Actual\s+Customer\s+Charges([\s\S]*?)(?:Capacity\s+Accessorials|Vendor\s+Charges|$)/i);
    if (customer?.[1]) {
        for (const line of customer[1].split('\n')) {
            if (!/Line\s+Haul/i.test(line)) {
                continue;
            }
            const amounts = Array.from(line.matchAll(/\$([0-9]{1,3}(?:,[0-9]{3})*\.[0-9]{2})/g));
            const last = amounts.at(-1);
            if (last?.[1]) {
                return parseMoneyToken(`$${last[1]}`);
            }
        }
        const flatLine = customer[1].replace(/\s+/g, ' ');
        if (/Line\s+Haul/i.test(flatLine)) {
            const amounts = Array.from(flatLine.matchAll(/\$([0-9]{1,3}(?:,[0-9]{3})*\.[0-9]{2})/g));
            const last = amounts.at(-1);
            if (last?.[1]) {
                return parseMoneyToken(`$${last[1]}`);
            }
        }
    }
    return null;
}

function stripLandstarTableHeaders(fragment: string): string {
    return fragment
        .replace(/Description\s+(?:Charge|Quantity\s+Revenue)/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function parseBcoAccessorials(text: string): { fscCents: number | null; accessorialsCents: number | null; accessorialsIsZero: boolean } {
    const section = text.match(/Capacity\s+Accessorials([\s\S]*?)(?:Vendor\s+Charges|Total\s+Price|$)/i);
    if (!section?.[1]) {
        return { fscCents: null, accessorialsCents: null, accessorialsIsZero: false };
    }
    const body = stripLandstarTableHeaders(section[1]);
    let fscCents: number | null = null;
    let otherCents = 0;
    let hasOther = false;

    const chargePattern = /([^\n$]+?)\s+\$([0-9]{1,3}(?:,[0-9]{3})*\.[0-9]{2})/g;
    let chargeMatch: RegExpExecArray | null;
    while ((chargeMatch = chargePattern.exec(body)) !== null) {
        const label = stripLandstarTableHeaders(chargeMatch[1] ?? '');
        const cents = parseMoneyToken(`$${chargeMatch[2]}`);
        if (cents == null || /^(Total|Vendor)\b/i.test(label)) {
            continue;
        }
        if (/\bFuel\s+Surcharge\b/i.test(label)) {
            fscCents = cents;
            continue;
        }
        hasOther = true;
        otherCents += cents;
    }

    const totalPrice = text.match(/Total\s+Price\s*\$([0-9]{1,3}(?:,[0-9]{3})*\.[0-9]{2})/i);
    const totalPriceCents = totalPrice?.[1] ? parseMoneyToken(`$${totalPrice[1]}`) : null;
    if (totalPriceCents != null && fscCents != null && !hasOther) {
        const impliedOther = totalPriceCents - fscCents;
        if (impliedOther === 0) {
            return { fscCents, accessorialsCents: 0, accessorialsIsZero: true };
        }
    }

    if (!hasOther && fscCents != null) {
        return { fscCents, accessorialsCents: 0, accessorialsIsZero: true };
    }
    if (hasOther) {
        return { fscCents, accessorialsCents: otherCents, accessorialsIsZero: otherCents === 0 };
    }
    return { fscCents, accessorialsCents: null, accessorialsIsZero: false };
}

function parseLandstarBcoLoadDetail(original: string, normalized: string): ParsedRateConfirmation {
    const warnings: string[] = [];
    const flat = normalized.replace(/\s+/g, ' ');

    const freightBill = flat.match(/Freight\s+Bill\s*#\s*(\d+)/i);
    const loadAlt = flat.match(/Load\s*#\s*([A-Za-z0-9]+)/i);
    const loadNumber = cleanLoadNumber(freightBill?.[1] ?? loadAlt?.[1] ?? null);
    if (!loadNumber) {
        warnings.push('Freight bill number was not found.');
    }

    const agency = normalized.match(/Agency\s+Name:\s*(.+?)(?=\s+Contact\s+Name:|\s+Stop\s*#|\n|$)/i);
    const brokerOrAgent = cleanPlain(agency?.[1] ?? null, 120);
    const agentCode = extractAgencyCode(normalized, brokerOrAgent);

    const bcoStops = splitBcoStops(normalized).map(stopFromBco);
    const pickups = bcoStops.filter((stop) => stop.kind === 'pickup');
    const drops = bcoStops.filter((stop) => stop.kind === 'drop');
    const firstPickup = pickups[0];
    const lastDrop = drops.at(-1);

    const originParts = { city: firstPickup?.city ?? null, state: firstPickup?.state ?? null };
    const destinationParts = { city: lastDrop?.city ?? null, state: lastDrop?.state ?? null };
    const pickupDate = firstPickup?.date ?? null;
    const deliveryDate = lastDrop?.date ?? null;
    const pickupTime = firstPickup?.time ?? null;
    const deliveryTime = lastDrop?.time ?? null;

    const milesMatch = flat.match(new RegExp(`Total\\s+Distance:\\s*(${MILES_NUMBER_CAPTURE})\\s*Miles`, 'i'));
    const loadedMiles = milesMatch?.[1] ? parseMilesToken(milesMatch[1]) : null;
    if (loadedMiles == null) {
        warnings.push('Loaded miles were not found, so RPM stays blank.');
    }

    const linehaulCents = parseBcoLinehaulCents(normalized);
    if (linehaulCents == null) {
        warnings.push('Linehaul was not found, so BCO gross stays blank.');
    }

    const { fscCents, accessorialsCents, accessorialsIsZero } = parseBcoAccessorials(normalized);
    const bcoSharePercent: ParsedField<number> = { value: DEFAULT_BCO_SHARE_PERCENT, source: 'defaulted' };
    warnings.push('BCO share was not on the PDF. Using 65%.');

    const pay = computeBcoPay({
        linehaulCents,
        fscCents,
        accessorialsCents: accessorialsIsZero ? 0 : accessorialsCents,
        bcoSharePercent: bcoSharePercent.value,
        loadedMiles,
    });

    return {
        loadNumber: field(loadNumber),
        originCity: field(originParts.city),
        originState: field(originParts.state),
        destinationCity: field(destinationParts.city),
        destinationState: field(destinationParts.state),
        pickupDate: field(pickupDate),
        deliveryDate: field(deliveryDate),
        pickupAt: field(appointmentTimestamp(pickupDate, pickupTime)),
        deliveryAt: field(appointmentTimestamp(deliveryDate, deliveryTime)),
        loadedMiles: field(loadedMiles),
        linehaulCents: field(linehaulCents),
        fscCents: field(fscCents),
        accessorialsCents: accessorialsIsZero ? { value: 0, source: 'extracted' } : field(accessorialsCents),
        bcoSharePercent,
        brokerOrAgent: field(brokerOrAgent),
        agentCode: field(agentCode),
        stopCount: bcoStops.length > 0 ? bcoStops.length : null,
        stops: bcoStops,
        bcoGrossCents: pay.bcoGrossCents,
        rpm: pay.rpm,
        rawText: original,
        warnings,
    };
}

function parseLandstarCustomerAgreement(original: string, normalized: string): ParsedRateConfirmation {
    const warnings: string[] = [];
    const flat = normalized.replace(/\s+/g, ' ');

    const footerBill = flat.match(/FREIGHT\s+BILL\s+NUMBER:\s*(\d+)/i);
    const headerBill = flat.match(/Load\s+Number:\s*(\d+)/i);
    const loadNumber = cleanLoadNumber(footerBill?.[1] ?? headerBill?.[1] ?? null);
    if (!loadNumber) {
        warnings.push('Freight bill number was not found.');
    }

    const agency = normalized.match(/Agency\s+Information[\s\S]*?Name:\s*([^\n:]+?)(?=\s+Address:|\n|$)/i);
    const brokerOrAgent = cleanPlain(agency?.[1] ?? null, 120);
    const agentCode = extractAgencyCode(normalized, brokerOrAgent);

    let originCity: string | null = null;
    let originState: string | null = null;
    let destinationCity: string | null = null;
    let destinationState: string | null = null;

    const twoColumn = flat.match(/City,\s*State\s+ZIP:\s*([^,]+),\s*([A-Za-z]{2})\s+\d{5}(?:-\d{4})?\s+City,\s*State\s+ZIP:\s*([^,]+),\s*([A-Za-z]{2})\s+\d{5}/i);
    if (twoColumn) {
        originCity = titleCaseCityName(twoColumn[1] ?? null);
        originState = (twoColumn[2] ?? '').toUpperCase();
        destinationCity = titleCaseCityName(twoColumn[3] ?? null);
        destinationState = (twoColumn[4] ?? '').toUpperCase();
    } else {
        const originRow = normalized.match(/Load\s+Origin[\s\S]*?City,\s*State\s+ZIP:\s*([^,]+),\s*([A-Za-z]{2})/i);
        const destRow = normalized.match(/Load\s+Destination[\s\S]*?City,\s*State\s+ZIP:\s*([^,]+),\s*([A-Za-z]{2})/i);
        if (originRow) {
            originCity = titleCaseCityName(originRow[1] ?? null);
            originState = (originRow[2] ?? '').toUpperCase();
        }
        if (destRow) {
            destinationCity = titleCaseCityName(destRow[1] ?? null);
            destinationState = (destRow[2] ?? '').toUpperCase();
        }
        const stopTableOrigin = normalized.match(/Stops[\s\S]*?Pick\s*[- ]?up[\s\S]*?([^,\n]+),\s*([A-Za-z]{2})\s+\d{5}/i);
        const stopTableDest = Array.from(normalized.matchAll(/Stops[\s\S]*?Deliver[y]?[\s\S]*?([^,\n]+),\s*([A-Za-z]{2})\s+\d{5}/gi)).at(-1);
        if (!originCity && stopTableOrigin) {
            originCity = titleCaseCityName(stopTableOrigin[1] ?? null);
            originState = (stopTableOrigin[2] ?? '').toUpperCase();
        }
        if (!destinationCity && stopTableDest) {
            destinationCity = titleCaseCityName(stopTableDest[1] ?? null);
            destinationState = (stopTableDest[2] ?? '').toUpperCase();
        }
    }

    const schedule = flat.match(/Pickup\s+Date\/Time:\s*(\d{1,2}\/\d{1,2}\/\d{4})(?:\s+(\d{1,2}:\d{2}))?[\s\S]*?Dropoff\s+Date\/Time:?\s*(\d{1,2}\/\d{1,2}\/\d{4})(?:\s+(\d{1,2}:\d{2}))?/i);
    const pickupDate = schedule?.[1] ? parseDateToken(schedule[1]) : null;
    const deliveryDate = schedule?.[3] ? parseDateToken(schedule[3]) : null;
    const pickupTime = parseClock(schedule?.[2] ?? null);
    const deliveryTime = parseClock(schedule?.[4] ?? null);
    const agreementStops = buildLaneStops({
        originCity,
        originState,
        destinationCity,
        destinationState,
        pickupDate,
        pickupTime,
        deliveryDate,
        deliveryTime,
    });

    const milesMatch = flat.match(new RegExp(`Total\\s+Miles:\\s*(${MILES_NUMBER_CAPTURE})`, 'i'));
    const loadedMiles = milesMatch?.[1] ? parseMilesToken(milesMatch[1]) : null;
    if (loadedMiles == null) {
        warnings.push('Loaded miles were not found, so RPM stays blank.');
    }

    let linehaulCents: number | null = null;
    let invoiceAccessorialCents: number | null = null;
    const rateSummary = flat.match(/Invoice\s+Line\s+Haul\s+Invoice\s+Accessorial\s+Total\s+Revenue\s*\$([0-9]{1,3}(?:,[0-9]{3})*\.[0-9]{2})\s*\$([0-9]{1,3}(?:,[0-9]{3})*\.[0-9]{2})/i);
    if (rateSummary?.[1]) {
        linehaulCents = parseMoneyToken(`$${rateSummary[1]}`);
        invoiceAccessorialCents = rateSummary[2] ? parseMoneyToken(`$${rateSummary[2]}`) : null;
    }
    if (linehaulCents == null) {
        warnings.push('Linehaul was not found, so BCO gross stays blank.');
    }

    let fscCents: number | null = null;
    const fscRow = normalized.match(/FUEL\s+SURCHARGE\s+[\d.,]+\s*\$([0-9]{1,3}(?:,[0-9]{3})*\.[0-9]{2})/i);
    if (fscRow?.[1]) {
        fscCents = parseMoneyToken(`$${fscRow[1]}`);
    }

    let accessorialsCents: number | null = null;
    let accessorialsIsZero = false;
    let otherAccessorialSum = 0;
    let hasOtherAccessorial = false;
    const accessorialSection = normalized.match(/Accessorials([\s\S]*?)(?:Rate\s+Summary|Total\s+Miles|$)/i);
    if (accessorialSection?.[1]) {
        const accessorialBody = stripLandstarTableHeaders(accessorialSection[1]);
        const rows = Array.from(accessorialBody.matchAll(/([A-Z][A-Z\s]+?)\s+[\d.,]+\s*\$([0-9]{1,3}(?:,[0-9]{3})*\.[0-9]{2})/g));
        for (const row of rows) {
            const label = stripLandstarTableHeaders(row[1] ?? '');
            const cents = parseMoneyToken(`$${row[2]}`);
            if (cents == null) {
                continue;
            }
            if (/\bFUEL\s+SURCHARGE\b/i.test(label)) {
                fscCents = cents;
                continue;
            }
            hasOtherAccessorial = true;
            otherAccessorialSum += cents;
        }
    }

    if (invoiceAccessorialCents != null && fscCents != null) {
        const derived = invoiceAccessorialCents - fscCents;
        if (derived >= 0) {
            if (!hasOtherAccessorial) {
                accessorialsCents = derived;
                accessorialsIsZero = derived === 0;
            } else {
                accessorialsCents = Math.max(derived, otherAccessorialSum);
                accessorialsIsZero = accessorialsCents === 0;
            }
        }
    } else if (hasOtherAccessorial) {
        accessorialsCents = otherAccessorialSum;
        accessorialsIsZero = otherAccessorialSum === 0;
    } else if (fscCents != null && invoiceAccessorialCents != null && invoiceAccessorialCents === fscCents) {
        accessorialsCents = 0;
        accessorialsIsZero = true;
    }

    const bcoSharePercent: ParsedField<number> = { value: DEFAULT_BCO_SHARE_PERCENT, source: 'defaulted' };
    warnings.push('BCO share was not on the PDF. Using 65%.');

    const pay = computeBcoPay({
        linehaulCents,
        fscCents,
        accessorialsCents: accessorialsIsZero ? 0 : accessorialsCents,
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
        pickupAt: field(appointmentTimestamp(pickupDate, pickupTime)),
        deliveryAt: field(appointmentTimestamp(deliveryDate, deliveryTime)),
        loadedMiles: field(loadedMiles),
        linehaulCents: field(linehaulCents),
        fscCents: field(fscCents),
        accessorialsCents: accessorialsIsZero ? { value: 0, source: 'extracted' } : field(accessorialsCents),
        bcoSharePercent,
        brokerOrAgent: field(brokerOrAgent),
        agentCode: field(agentCode),
        stopCount: agreementStops.length > 0 ? agreementStops.length : null,
        stops: agreementStops,
        bcoGrossCents: pay.bcoGrossCents,
        rpm: pay.rpm,
        rawText: original,
        warnings,
    };
}
