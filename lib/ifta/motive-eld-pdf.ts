export type MotiveEldHeader = {
    logDate: string | null;
    distanceMiles: number | null;
    startOdometer: number | null;
    endOdometer: number | null;
    engineHours: number | null;
    shippingDocs: string | null;
};

export type MotiveEldEvent = {
    no: number | null;
    status: string;
    start: string | null;
    duration: string | null;
    location: string | null;
    city: string | null;
    state: string | null;
    engine: string | null;
    odometer: number | null;
    cmv: string | null;
    notes: string | null;
};

export type MotiveFuelStop = {
    timestamp: string | null;
    city: string | null;
    state: string | null;
    location: string | null;
    odometer: number | null;
    notes: string;
};

export type MotiveHourlyLocation = {
    timestamp: string | null;
    city: string | null;
    state: string | null;
    location: string | null;
    odometer: number | null;
};

export type MotiveDailyLog = {
    header: MotiveEldHeader;
    events: MotiveEldEvent[];
    hourlyLocations: MotiveHourlyLocation[];
    fuelStops: MotiveFuelStop[];
};

export type MotiveEldParseResult = {
    days: MotiveDailyLog[];
    fuelStops: MotiveFuelStop[];
    shippingDocs: string[];
    startOdometer: number | null;
    endOdometer: number | null;
    totalDistanceMiles: number | null;
};

export type MotiveLoadMatchCandidate = {
    loadId: string;
    loadNumber: string | null;
    originCity: string | null;
    originState: string | null;
    destinationCity: string | null;
    destinationState: string | null;
    pickupDate: string | null;
    deliveryDate: string | null;
};

export type MotiveMatchedStop = MotiveFuelStop & {
    matchedLoadId: string | null;
    matchedLoadNumber: string | null;
    matchReason: string | null;
};

const STATE_RE = /\b([A-Z]{2})\b/;
const CITY_STATE_RE = /([A-Za-z .'-]+),\s*([A-Z]{2})\b/;

function parseNumber(value: string | null | undefined): number | null {
    if (!value) {
        return null;
    }
    const cleaned = value.replace(/,/g, '').replace(/[^\d.]/g, '');
    if (!cleaned) {
        return null;
    }
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
}

function parseCityState(location: string | null): { city: string | null; state: string | null } {
    if (!location) {
        return { city: null, state: null };
    }
    const match = CITY_STATE_RE.exec(location);
    if (match) {
        return { city: match[1].trim(), state: match[2] };
    }
    const state = STATE_RE.exec(location);
    return { city: location.trim() || null, state: state?.[1] ?? null };
}

function headerValue(block: string, label: string): string | null {
    const pattern = new RegExp(`${label}\\s*[:\\-]?\\s*([^\\n]+)`, 'i');
    const match = pattern.exec(block);
    return match?.[1]?.trim() || null;
}

function parseOdometerPair(raw: string | null): { start: number | null; end: number | null } {
    if (!raw) {
        return { start: null, end: null };
    }
    const numbers = raw.match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
    return {
        start: parseNumber(numbers[0] ?? null),
        end: parseNumber(numbers[1] ?? numbers[0] ?? null),
    };
}

function splitDayBlocks(text: string): string[] {
    const normalized = text.replace(/\r/g, '\n');
    const parts = normalized.split(/(?=Log Date\s*[:\-])/i).map((part) => part.trim()).filter(Boolean);
    return parts.length > 0 ? parts : [normalized];
}

function parseEventLine(line: string): MotiveEldEvent | null {
    const trimmed = line.trim();
    if (!trimmed || /^No\.\s+Status/i.test(trimmed) || /^Log Date/i.test(trimmed)) {
        return null;
    }
    const numbered = /^(\d+)\s+(.+)$/.exec(trimmed);
    const body = numbered ? numbered[2] : trimmed;
    const statusMatch = /^(Off Duty|On Duty|Driving|Sleeper|Int Location|Yard Move|Personal Conveyance|PC|YM)\b/i.exec(body);
    if (!statusMatch && !numbered) {
        return null;
    }
    const status = statusMatch?.[1] ?? 'Unknown';
    const rest = statusMatch ? body.slice(statusMatch[0].length).trim() : body;
    const timeMatch = /^(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)\s+/i.exec(rest);
    const start = timeMatch?.[1] ?? null;
    const afterTime = timeMatch ? rest.slice(timeMatch[0].length).trim() : rest;
    const durationMatch = /^(\d+h(?:\s*\d+m)?|\d+m|\d+:\d{2})\s+/i.exec(afterTime);
    const duration = durationMatch?.[1] ?? null;
    const afterDuration = durationMatch ? afterTime.slice(durationMatch[0].length).trim() : afterTime;
    const odoMatch = /(\d[\d,]{2,}(?:\.\d+)?)/.exec(afterDuration);
    const odometer = parseNumber(odoMatch?.[1] ?? null);
    const notesFuel = /\bFuel\b/i.test(afterDuration) ? afterDuration.slice(afterDuration.toLowerCase().lastIndexOf('fuel')).trim() : null;
    const locationChunk = odoMatch ? afterDuration.slice(0, odoMatch.index).trim() : afterDuration;
    const location = locationChunk.replace(/\s+(On|Off)\s*$/i, '').trim() || null;
    const engineMatch = /\b(On|Off)\b/i.exec(locationChunk);
    const { city, state } = parseCityState(location);
    return {
        no: numbered ? Number(numbered[1]) : null,
        status,
        start,
        duration,
        location,
        city,
        state,
        engine: engineMatch?.[1] ?? null,
        odometer,
        cmv: null,
        notes: notesFuel,
    };
}

function parseDay(block: string): MotiveDailyLog {
    const odo = parseOdometerPair(headerValue(block, 'Odometers'));
    const header: MotiveEldHeader = {
        logDate: headerValue(block, 'Log Date'),
        distanceMiles: parseNumber(headerValue(block, 'Distance')),
        startOdometer: odo.start,
        endOdometer: odo.end,
        engineHours: parseNumber(headerValue(block, 'Engine Hours')),
        shippingDocs: headerValue(block, 'Shipping Docs'),
    };
    const events: MotiveEldEvent[] = [];
    for (const line of block.split('\n')) {
        const event = parseEventLine(line);
        if (event) {
            events.push(event);
        }
    }
    if (header.startOdometer == null) {
        header.startOdometer = events.find((event) => event.odometer != null)?.odometer ?? null;
    }
    if (header.endOdometer == null) {
        header.endOdometer = [...events].reverse().find((event) => event.odometer != null)?.odometer ?? null;
    }
    if (header.distanceMiles == null && header.startOdometer != null && header.endOdometer != null) {
        header.distanceMiles = Math.max(0, header.endOdometer - header.startOdometer);
    }
    const hourlyLocations = events
        .filter((event) => /int location/i.test(event.status))
        .map((event) => ({
            timestamp: event.start,
            city: event.city,
            state: event.state,
            location: event.location,
            odometer: event.odometer,
        }));
    const fuelStops = events
        .filter((event) => event.notes && /\bFuel\b/i.test(event.notes))
        .map((event) => ({
            timestamp: [header.logDate, event.start].filter(Boolean).join(' ') || event.start,
            city: event.city,
            state: event.state,
            location: event.location,
            odometer: event.odometer,
            notes: event.notes ?? 'Fuel',
        }));
    return { header, events, hourlyLocations, fuelStops };
}

export function parseMotiveEldText(text: string): MotiveEldParseResult {
    const days = splitDayBlocks(text).map(parseDay).filter((day) => day.events.length > 0 || day.header.logDate);
    const fuelStops = days.flatMap((day) => day.fuelStops);
    const shippingDocs = Array.from(new Set(days.map((day) => day.header.shippingDocs).filter((value): value is string => Boolean(value))));
    const startOdometer = days[0]?.header.startOdometer ?? null;
    const endOdometer = days[days.length - 1]?.header.endOdometer ?? null;
    const totalDistanceMiles = days.reduce((sum, day) => sum + (day.header.distanceMiles ?? 0), 0) || (startOdometer != null && endOdometer != null ? endOdometer - startOdometer : null);
    return { days, fuelStops, shippingDocs, startOdometer, endOdometer, totalDistanceMiles };
}

function normalize(value: string | null | undefined): string {
    return (value ?? '').trim().toLowerCase();
}

function datesOverlap(logDate: string | null, pickup: string | null, delivery: string | null): boolean {
    if (!logDate) {
        return false;
    }
    const day = logDate.slice(0, 10);
    const iso = /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : toIsoDate(logDate);
    if (!iso) {
        return false;
    }
    if (pickup && iso < pickup) {
        return false;
    }
    if (delivery && iso > delivery) {
        return false;
    }
    return Boolean(pickup || delivery);
}

function toIsoDate(value: string): string | null {
    const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
    if (us) {
        return `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}`;
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
        return value.slice(0, 10);
    }
    return null;
}

export function matchMotiveStopsToLoads(
    parsed: MotiveEldParseResult,
    loads: readonly MotiveLoadMatchCandidate[],
): MotiveMatchedStop[] {
    return parsed.fuelStops.map((stop) => {
        const shippingHit = loads.find((load) =>
            parsed.shippingDocs.some((doc) => {
                const hay = normalize(doc);
                const loadNumber = normalize(load.loadNumber);
                const loadId = normalize(load.loadId);
                return (loadNumber.length > 0 && hay.includes(loadNumber)) || (loadId.length > 0 && hay.includes(loadId));
            }),
        );
        if (shippingHit) {
            return { ...stop, matchedLoadId: shippingHit.loadId, matchedLoadNumber: shippingHit.loadNumber, matchReason: 'shipping_docs' };
        }
        const cityHit = loads.find((load) => {
            const city = normalize(stop.city);
            const state = normalize(stop.state);
            const origin = normalize(load.originCity) === city && normalize(load.originState) === state;
            const dest = normalize(load.destinationCity) === city && normalize(load.destinationState) === state;
            return origin || dest;
        });
        if (cityHit) {
            return { ...stop, matchedLoadId: cityHit.loadId, matchedLoadNumber: cityHit.loadNumber, matchReason: 'city_state' };
        }
        const dateHit = loads.find((load) => datesOverlap(parsed.days[0]?.header.logDate ?? null, load.pickupDate, load.deliveryDate));
        if (dateHit) {
            return { ...stop, matchedLoadId: dateHit.loadId, matchedLoadNumber: dateHit.loadNumber, matchReason: 'date_window' };
        }
        return { ...stop, matchedLoadId: null, matchedLoadNumber: null, matchReason: null };
    });
}

export const SYNTHETIC_MOTIVE_ELD_TEXT = `Log Date: 12/20/2026
Distance: 412 mi
Odometers: 120450 - 120862
Engine Hours: 8.5
Shipping Docs: TVU-1042

No. Status Start Duration Location Engine Odo (accum.) CMV Notes
1 Off Duty 12:00 AM 6h 12m Dallas, TX Off 120450 Truck 12
2 Driving 06:12 AM 2h 10m Dallas, TX On 120450 Truck 12
3 Int Location 08:22 AM 0h Dallas, TX On 120512 Truck 12
4 On Duty 08:30 AM 0h 25m Dallas, TX On 120512 Truck 12 Fuel
5 Driving 08:55 AM 4h 05m Tyler, TX On 120530 Truck 12
6 Int Location 10:00 AM 0h Tyler, TX On 120612 Truck 12
7 Driving 01:00 PM 3h 10m Shreveport, LA On 120700 Truck 12
8 On Duty 04:10 PM 0h 20m Shreveport, LA On 120848 Truck 12 Fuel
9 Off Duty 04:30 PM 7h 30m Shreveport, LA Off 120862 Truck 12

Log Date: 12/21/2026
Distance: 388 mi
Odometers: 120862 - 121250
Engine Hours: 7.8
Shipping Docs: TVU-1042

No. Status Start Duration Location Engine Odo (accum.) CMV Notes
1 Off Duty 12:00 AM 5h 40m Shreveport, LA Off 120862 Truck 12
2 Driving 05:40 AM 3h 15m Shreveport, LA On 120862 Truck 12
3 Int Location 07:00 AM 0h Monroe, LA On 120940 Truck 12
4 Driving 08:55 AM 3h 40m Jackson, MS On 121010 Truck 12
5 On Duty 12:35 PM 0h 30m Jackson, MS On 121180 Truck 12 Fuel
6 Driving 01:05 PM 3h 20m Meridian, MS On 121190 Truck 12
7 Off Duty 04:25 PM 7h 35m Birmingham, AL Off 121250 Truck 12
`;
