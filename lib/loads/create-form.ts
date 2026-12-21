import { formatUsPhoneInput, isCompleteUsPhone } from '@/lib/auth/us-phone';
import { PRESET_EQUIPMENT_TYPES } from '@/lib/onboarding/truck-share';
import { parseDollars, parseMiles } from '@/lib/loads/fields';
import { LOAD_STATUSES, type LoadStatus } from '@/lib/loads/dispatch';
import { formatCents, formatRpm, roundRpm, type ParsedStop } from '@/lib/ratecon-parser';

export const CREATE_LOAD_DRAFT_STATUS = 'draft' as const;

export const CREATE_LOAD_PUBLISH_STATUSES = ['booked', 'picked_up', 'in_route', 'delivered'] as const satisfies readonly LoadStatus[];

export type CreateLoadPublishStatus = (typeof CREATE_LOAD_PUBLISH_STATUSES)[number];

export const CREATE_LOAD_EQUIPMENT_TYPES = PRESET_EQUIPMENT_TYPES;

export type CreateStopKind = 'pickup' | 'drop';
export type CreateLoadType = 'live_load' | 'live_unload' | 'drop_hook';

export type CreateLoadStop = {
    id: string;
    kind: CreateStopKind;
    loadType: CreateLoadType;
    locationName: string;
    address: string;
    city: string;
    state: string;
    zip: string;
    date: string;
    timeWindow: string;
    trailerNumber: string;
    appointmentNumber: string;
    notes: string;
    /** True when saved from the Pickup or Delivery cards, not from Add Stop. */
    endpoint?: boolean;
};

export type CreateLoadFormValue = {
    agencyName: string;
    contactName: string;
    contactPhone: string;
    contactEmail: string;
    loadNumber: string;
    status: CreateLoadPublishStatus;
    equipmentType: string;
    commodity: string;
    weightLbs: string;
    dispatchMiles: string;
    deadheadMiles: string;
    rateDollars: string;
    referenceNumber: string;
    poNumber: string;
    pickupNumber: string;
    hazmat: boolean;
    driverName: string;
    truckNumber: string;
    trailerNumber: string;
    stops: CreateLoadStop[];
};

export type CreateLoadFieldErrors = Partial<Record<keyof CreateLoadFormValue | 'stops', string>>;

export type CreateLoadDraftSummary = {
    id: string;
    loadNumber: string | null;
    agencyName: string | null;
    origin: string | null;
    updatedAt: string | null;
};

export type CreateLoadOptions = {
    drivers: string[];
    trucks: string[];
    trailers: string[];
    defaultEquipment: string | null;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STATE = /^[A-Za-z]{2}$/;

export function emptyCreateLoadForm(options?: { equipmentType?: string | null; trailerNumber?: string | null; truckNumber?: string | null }): CreateLoadFormValue {
    return {
        agencyName: '',
        contactName: '',
        contactPhone: '',
        contactEmail: '',
        loadNumber: '',
        status: 'booked',
        equipmentType: options?.equipmentType?.trim() || 'Dry Van',
        commodity: '',
        weightLbs: '',
        dispatchMiles: '',
        deadheadMiles: '',
        rateDollars: '',
        referenceNumber: '',
        poNumber: '',
        pickupNumber: '',
        hazmat: false,
        driverName: '',
        truckNumber: options?.truckNumber?.trim() || '',
        trailerNumber: options?.trailerNumber?.trim() || '',
        stops: [],
    };
}

export function newCreateLoadStop(kind: CreateStopKind = 'drop'): CreateLoadStop {
    return {
        id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `stop-${Date.now()}-${Math.random().toString(16).slice(2)}`,
        kind,
        loadType: kind === 'pickup' ? 'live_load' : 'live_unload',
        locationName: '',
        address: '',
        city: '',
        state: '',
        zip: '',
        date: '',
        timeWindow: '',
        trailerNumber: '',
        appointmentNumber: '',
        notes: '',
        endpoint: false,
    };
}

export function loadTypesForKind(kind: CreateStopKind): Array<{ id: CreateLoadType; label: string }> {
    if (kind === 'pickup') {
        return [
            { id: 'live_load', label: 'Live Load' },
            { id: 'drop_hook', label: 'Drop & Hook' },
        ];
    }
    return [
        { id: 'live_unload', label: 'Live Unload' },
        { id: 'drop_hook', label: 'Drop & Hook' },
    ];
}

export function loadTypeLabel(type: CreateLoadType): string {
    if (type === 'live_load') {
        return 'Live Load';
    }
    if (type === 'live_unload') {
        return 'Live Unload';
    }
    return 'Drop & Hook';
}

export function stopKindLabel(kind: CreateStopKind): string {
    return kind === 'pickup' ? 'Pickup' : 'Drop';
}

export function isCreateLoadDraftStatus(status: string | null | undefined): boolean {
    return status === CREATE_LOAD_DRAFT_STATUS;
}

export function isPublishedLoadStatus(status: string | null | undefined): boolean {
    return (LOAD_STATUSES as readonly string[]).includes(status ?? '');
}

export function formatCreateLoadPhone(value: string): string {
    return formatUsPhoneInput(value);
}

export function contactPhoneError(value: string): string | null {
    const trimmed = value.trim();
    if (!trimmed) {
        return 'Enter a contact phone number.';
    }
    if (!isCompleteUsPhone(trimmed)) {
        return 'Enter a 10-digit US phone number.';
    }
    return null;
}

export function contactEmailError(value: string): string | null {
    const trimmed = value.trim();
    if (!trimmed) {
        return 'Enter a contact email.';
    }
    if (!EMAIL.test(trimmed) || trimmed.length > 180) {
        return 'Enter a valid email address.';
    }
    return null;
}

export function contactNameError(value: string): string | null {
    if (!value.trim()) {
        return 'Enter a contact name.';
    }
    if (value.trim().length > 120) {
        return 'Contact name must be 120 characters or fewer.';
    }
    return null;
}

export function agencyNameError(value: string): string | null {
    if (!value.trim()) {
        return 'Enter an agency or customer name.';
    }
    if (value.trim().length > 120) {
        return 'Name must be 120 characters or fewer.';
    }
    return null;
}

export function freightBillError(value: string): string | null {
    const trimmed = value.trim();
    if (!trimmed) {
        return 'Enter a freight bill number.';
    }
    if (trimmed.length > 64) {
        return 'Freight bill number must be 64 characters or fewer.';
    }
    return null;
}

export function formatWeightDisplay(value: string): string {
    const miles = parseWeightLbs(value);
    if (miles == null) {
        return value;
    }
    return `${miles.toLocaleString('en-US')} lb`;
}

export function parseWeightLbs(value: string): number | null {
    const trimmed = value.trim().replace(/lb[s]?/i, '').replace(/,/g, '').trim();
    if (!trimmed) {
        return null;
    }
    if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(trimmed)) {
        return null;
    }
    const pounds = Number(trimmed);
    return Number.isFinite(pounds) && pounds >= 0 ? pounds : null;
}

export function stripMilesUnit(value: string): string {
    return value.replace(/,/g, '').replace(/\s*mi(?:les)?\s*$/i, '').trim();
}

export function formatMilesInput(value: string): string {
    const parsed = parseMiles(stripMilesUnit(value));
    if (!parsed.ok) {
        return value;
    }
    if (parsed.miles == null) {
        return '';
    }
    return `${parsed.miles.toLocaleString('en-US')} mi`;
}

export function formatRateInput(value: string): string {
    const parsed = parseDollars(value);
    if (!parsed.ok) {
        return value;
    }
    if (parsed.cents == null) {
        return '';
    }
    return `$${(parsed.cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function parseStopPlace(stop: CreateLoadStop): { city: string | null; state: string | null; zip: string | null } {
    const city = stop.city.trim() || null;
    const state = STATE.test(stop.state.trim()) ? stop.state.trim().toUpperCase() : null;
    const zip = stop.zip.trim() || null;
    if (city && state) {
        return { city, state, zip };
    }
    const haystack = [stop.address, stop.locationName].filter(Boolean).join(', ');
    const withStreet = /,\s*([A-Za-z .'-]+),\s*([A-Za-z]{2})(?:\s+(\d{5}(?:-\d{4})?))?\s*$/.exec(haystack);
    const match = withStreet ?? /\b([A-Za-z .'-]+),\s*([A-Za-z]{2})(?:\s+(\d{5}(?:-\d{4})?))?\s*$/.exec(haystack);
    if (!match) {
        return { city, state, zip };
    }
    return {
        city: city ?? match[1].trim(),
        state: state ?? match[2].toUpperCase(),
        zip: zip ?? match[3] ?? null,
    };
}

export function stopCityState(stop: CreateLoadStop): string {
    const place = parseStopPlace(stop);
    const line = [place.city, place.state].filter(Boolean).join(', ');
    return line || 'Location not set';
}

export function formatStopDateTime(stop: CreateLoadStop): string {
    const date = formatStopDate(stop.date);
    const time = stop.timeWindow.trim();
    if (date && time) {
        return `${date} · ${time}`;
    }
    return date || time || '';
}

export function formatStopDate(value: string): string {
    const trimmed = value.trim();
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (!iso) {
        return trimmed;
    }
    const date = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    if (Number.isNaN(date.getTime())) {
        return trimmed;
    }
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function trailerBadgeLabel(trailerNumber: string): string | null {
    const trimmed = trailerNumber.trim();
    if (!trimmed) {
        return null;
    }
    const digits = trimmed.replace(/^TRL-?/i, '');
    if (/^\d+$/.test(digits)) {
        return `Trailer #${digits}`;
    }
    return trimmed.startsWith('Trailer') ? trimmed : `Trailer ${trimmed}`;
}

export function pickupStop(form: CreateLoadFormValue): CreateLoadStop | null {
    return form.stops.find((stop) => stop.kind === 'pickup' && stop.endpoint) ?? form.stops.find((stop) => stop.kind === 'pickup') ?? null;
}

export function deliveryStop(form: CreateLoadFormValue): CreateLoadStop | null {
    const flagged = [...form.stops].reverse().find((stop) => stop.kind === 'drop' && stop.endpoint);
    if (flagged) {
        return flagged;
    }
    if (form.stops.some((stop) => stop.endpoint === true)) {
        return null;
    }
    const drops = form.stops.filter((stop) => stop.kind === 'drop');
    return drops[drops.length - 1] ?? null;
}

export function intermediateStops(form: CreateLoadFormValue): CreateLoadStop[] {
    const pickup = pickupStop(form);
    const delivery = deliveryStop(form);
    return form.stops.filter((stop) => stop.id !== pickup?.id && stop.id !== delivery?.id);
}

export function upsertEndpointStop(form: CreateLoadFormValue, kind: CreateStopKind, next: CreateLoadStop): CreateLoadFormValue {
    const existing = kind === 'pickup' ? pickupStop(form) : deliveryStop(form);
    const stop = { ...next, kind, endpoint: true, id: existing?.id ?? next.id };
    if (!existing) {
        return { ...form, stops: kind === 'pickup' ? [stop, ...form.stops] : [...form.stops, stop] };
    }
    return { ...form, stops: form.stops.map((item) => (item.id === existing.id ? stop : item)) };
}

export function createLoadFormHasContent(form: CreateLoadFormValue): boolean {
    if (form.stops.length > 0) {
        return true;
    }
    const keys: Array<keyof CreateLoadFormValue> = [
        'agencyName',
        'contactName',
        'contactPhone',
        'contactEmail',
        'loadNumber',
        'commodity',
        'weightLbs',
        'dispatchMiles',
        'deadheadMiles',
        'rateDollars',
        'referenceNumber',
        'poNumber',
        'pickupNumber',
        'driverName',
        'truckNumber',
        'trailerNumber',
    ];
    if (form.hazmat) {
        return true;
    }
    return keys.some((key) => String(form[key] ?? '').trim().length > 0);
}

export function validateCreateLoadPublish(form: CreateLoadFormValue): CreateLoadFieldErrors {
    const errors: CreateLoadFieldErrors = {};
    const agency = agencyNameError(form.agencyName);
    if (agency) {
        errors.agencyName = agency;
    }
    const contact = contactNameError(form.contactName);
    if (contact) {
        errors.contactName = contact;
    }
    const phone = contactPhoneError(form.contactPhone);
    if (phone) {
        errors.contactPhone = phone;
    }
    const email = contactEmailError(form.contactEmail);
    if (email) {
        errors.contactEmail = email;
    }
    const bill = freightBillError(form.loadNumber);
    if (bill) {
        errors.loadNumber = bill;
    }
    if (!pickupStop(form)) {
        errors.stops = 'Add a pickup location.';
    }
    const miles = parseMiles(stripMilesUnit(form.dispatchMiles));
    if (!miles.ok) {
        errors.dispatchMiles = 'Dispatch miles must be a number.';
    }
    const deadhead = parseMiles(stripMilesUnit(form.deadheadMiles));
    if (!deadhead.ok) {
        errors.deadheadMiles = 'Deadhead miles must be a number.';
    }
    const rate = parseDollars(form.rateDollars);
    if (!rate.ok) {
        errors.rateDollars = 'Rate must be a dollar amount.';
    }
    if (form.weightLbs.trim()) {
        const weight = parseWeightLbs(form.weightLbs);
        if (weight == null) {
            errors.weightLbs = 'Weight must be a number of pounds.';
        }
    }
    return errors;
}

export function validateCreateLoadField(field: keyof CreateLoadFormValue, form: CreateLoadFormValue): string | null {
    switch (field) {
        case 'agencyName':
            return form.agencyName.trim() ? agencyNameError(form.agencyName) : null;
        case 'contactName':
            return form.contactName.trim() ? contactNameError(form.contactName) : null;
        case 'contactPhone':
            return form.contactPhone.trim() ? contactPhoneError(form.contactPhone) : null;
        case 'contactEmail':
            return form.contactEmail.trim() ? contactEmailError(form.contactEmail) : null;
        case 'loadNumber':
            return form.loadNumber.trim() ? freightBillError(form.loadNumber) : null;
        case 'dispatchMiles':
            return form.dispatchMiles.trim() && !parseMiles(stripMilesUnit(form.dispatchMiles)).ok ? 'Dispatch miles must be a number.' : null;
        case 'deadheadMiles':
            return form.deadheadMiles.trim() && !parseMiles(stripMilesUnit(form.deadheadMiles)).ok ? 'Deadhead miles must be a number.' : null;
        case 'rateDollars':
            return form.rateDollars.trim() && !parseDollars(form.rateDollars).ok ? 'Rate must be a dollar amount.' : null;
        case 'weightLbs':
            return form.weightLbs.trim() && parseWeightLbs(form.weightLbs) == null ? 'Weight must be a number of pounds.' : null;
        default:
            return null;
    }
}

export function parsedMiles(value: string): number | null {
    const parsed = parseMiles(stripMilesUnit(value));
    return parsed.ok ? parsed.miles : null;
}

export function parsedRateCents(value: string): number | null {
    const parsed = parseDollars(value);
    return parsed.ok ? parsed.cents : null;
}

export function totalCreateLoadMiles(dispatchMiles: number | null, deadheadMiles: number | null): number | null {
    if (dispatchMiles == null && deadheadMiles == null) {
        return null;
    }
    return (dispatchMiles ?? 0) + (deadheadMiles ?? 0);
}

export function estimatedCreateLoadRpm(rateCents: number | null, dispatchMiles: number | null, deadheadMiles: number | null): number | null {
    const miles = totalCreateLoadMiles(dispatchMiles, deadheadMiles);
    if (rateCents == null || miles == null || miles <= 0) {
        return null;
    }
    return roundRpm(rateCents / 100 / miles);
}

export type CreateLoadSummary = {
    route: string;
    stopCount: number;
    stopCountLabel: string;
    equipment: string;
    dispatchMiles: string;
    deadheadMiles: string;
    driverTruck: string;
    rate: string;
    rpm: string;
};

export function createLoadSummary(form: CreateLoadFormValue): CreateLoadSummary {
    const pickup = pickupStop(form);
    const delivery = deliveryStop(form);
    const origin = pickup ? stopCityState(pickup) : 'Pickup not set';
    const destination = delivery ? stopCityState(delivery) : 'Delivery not set';
    const dispatch = parsedMiles(form.dispatchMiles);
    const deadhead = parsedMiles(form.deadheadMiles);
    const rateCents = parsedRateCents(form.rateDollars);
    const rpm = estimatedCreateLoadRpm(rateCents, dispatch, deadhead);
    const driver = form.driverName.trim();
    const truck = form.truckNumber.trim();
    const driverTruck = [driver || null, truck || null].filter(Boolean).join(' · ') || '—';
    const extras = intermediateStops(form);
    const stops = extras.length;
    return {
        route: `${origin} → ${destination}`,
        stopCount: stops,
        stopCountLabel: stops === 1 ? '1 saved stop' : `${stops} saved stops`,
        equipment: form.equipmentType.trim() || '—',
        dispatchMiles: dispatch == null ? '—' : `${dispatch.toLocaleString('en-US')} mi`,
        deadheadMiles: deadhead == null ? '—' : `${deadhead.toLocaleString('en-US')} mi`,
        driverTruck,
        rate: formatCents(rateCents),
        rpm: formatRpm(rpm),
    };
}

export function toParsedStops(stops: CreateLoadStop[]): ParsedStop[] {
    return stops.map((stop) => {
        const place = parseStopPlace(stop);
        return {
            kind: stop.kind,
            city: place.city,
            state: place.state,
            date: /^\d{4}-\d{2}-\d{2}$/.test(stop.date.trim()) ? stop.date.trim() : null,
            time: timeFromWindow(stop.timeWindow),
        };
    });
}

export function originFromStops(stops: CreateLoadStop[]): { city: string | null; state: string | null; date: string | null } {
    const pickup = stops.find((stop) => stop.kind === 'pickup') ?? stops[0] ?? null;
    if (!pickup) {
        return { city: null, state: null, date: null };
    }
    const place = parseStopPlace(pickup);
    return {
        city: place.city,
        state: place.state,
        date: /^\d{4}-\d{2}-\d{2}$/.test(pickup.date.trim()) ? pickup.date.trim() : null,
    };
}

export function destinationFromStops(stops: CreateLoadStop[]): { city: string | null; state: string | null; date: string | null } {
    const drops = stops.filter((stop) => stop.kind === 'drop');
    const delivery = drops[drops.length - 1] ?? null;
    if (!delivery) {
        return { city: null, state: null, date: null };
    }
    const place = parseStopPlace(delivery);
    return {
        city: place.city,
        state: place.state,
        date: /^\d{4}-\d{2}-\d{2}$/.test(delivery.date.trim()) ? delivery.date.trim() : null,
    };
}

export function createFormPayload(form: CreateLoadFormValue) {
    const origin = originFromStops(form.stops);
    const destination = destinationFromStops(form.stops);
    return {
        source: 'manual' as const,
        createForm: form,
        fields: {
            loadNumber: form.loadNumber.trim() || null,
            originCity: origin.city,
            originState: origin.state,
            destinationCity: destination.city,
            destinationState: destination.state,
            pickupDate: origin.date,
            deliveryDate: destination.date,
            loadedMiles: parsedMiles(form.dispatchMiles),
            deadheadMiles: parsedMiles(form.deadheadMiles),
            linehaulCents: parsedRateCents(form.rateDollars),
            brokerOrAgent: form.agencyName.trim() || null,
            customerName: form.agencyName.trim() || null,
            contactName: form.contactName.trim() || null,
            contactPhone: form.contactPhone.trim() || null,
            contactEmail: form.contactEmail.trim() || null,
            equipmentType: form.equipmentType.trim() || null,
            commodity: form.commodity.trim() || null,
            weightLbs: parseWeightLbs(form.weightLbs),
            referenceNumber: form.referenceNumber.trim() || null,
            poNumber: form.poNumber.trim() || null,
            pickupNumber: form.pickupNumber.trim() || null,
            truckNumber: form.truckNumber.trim() || null,
            trailerNumber: form.trailerNumber.trim() || null,
            driverName: form.driverName.trim() || null,
            hazmat: form.hazmat,
            stopCount: form.stops.length,
            stops: toParsedStops(form.stops),
        },
        submitted: {
            customerName: form.agencyName.trim() || null,
            referenceNumber: form.referenceNumber.trim() || null,
            poNumber: form.poNumber.trim() || null,
            truckNumber: form.truckNumber.trim() || null,
            trailerNumber: form.trailerNumber.trim() || null,
        },
    };
}

export function formFromPayload(payload: unknown, fallback?: CreateLoadFormValue): CreateLoadFormValue {
    const empty = fallback ?? emptyCreateLoadForm();
    if (!payload || typeof payload !== 'object') {
        return empty;
    }
    const root = payload as { createForm?: unknown };
    if (root.createForm && typeof root.createForm === 'object') {
        return normalizeForm({ ...empty, ...(root.createForm as CreateLoadFormValue) });
    }
    return empty;
}

export function normalizeForm(form: CreateLoadFormValue): CreateLoadFormValue {
    const status = (CREATE_LOAD_PUBLISH_STATUSES as readonly string[]).includes(form.status) ? form.status : 'booked';
    return {
        ...form,
        status,
        contactPhone: formatCreateLoadPhone(form.contactPhone),
        weightLbs: formatWeightDisplay(form.weightLbs),
        dispatchMiles: formatMilesInput(form.dispatchMiles),
        deadheadMiles: formatMilesInput(form.deadheadMiles),
        rateDollars: formatRateInput(form.rateDollars),
        stops: Array.isArray(form.stops) ? form.stops.map(normalizeStop) : [],
        hazmat: Boolean(form.hazmat),
    };
}

function normalizeStop(stop: CreateLoadStop): CreateLoadStop {
    const kind: CreateStopKind = stop.kind === 'pickup' ? 'pickup' : 'drop';
    const allowed = loadTypesForKind(kind).map((item) => item.id);
    const loadType = allowed.includes(stop.loadType) ? stop.loadType : allowed[0];
    const next: CreateLoadStop = {
        ...newCreateLoadStop(kind),
        ...stop,
        kind,
        loadType,
        endpoint: Boolean(stop.endpoint),
        id: stop.id || newCreateLoadStop(kind).id,
    };
    const place = parseStopPlace(next);
    return {
        ...next,
        city: next.city.trim() || place.city || '',
        state: next.state.trim() || place.state || '',
        zip: next.zip.trim() || place.zip || '',
    };
}

function timeFromWindow(value: string): string | null {
    const match = /(\d{2}:\d{2})/.exec(value);
    return match?.[1] ?? null;
}

export function relativeSavedLabel(iso: string | null | undefined, now = new Date()): string {
    if (!iso) {
        return 'Draft saved';
    }
    const then = new Date(iso);
    if (Number.isNaN(then.getTime())) {
        return 'Draft saved';
    }
    const delta = Math.max(0, now.getTime() - then.getTime());
    if (delta < 45_000) {
        return 'Draft saved · just now';
    }
    const minutes = Math.round(delta / 60_000);
    if (minutes < 60) {
        return `Draft saved · ${minutes} min ago`;
    }
    return 'Draft saved';
}
