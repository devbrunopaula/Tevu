import { calculateHos } from '@/lib/freight-intel/hos';

export const SCAN_MAX_SCREENSHOTS = 5;

export type ScanConfidence = 'high' | 'medium' | 'low';

export type ScanFields = {
    pickup: string | null;
    dropoff: string | null;
    offer: number | null;
    loadedMiles: number | null;
    deadheadMiles: number | null;
    tripDays: number | null;
    pickupEarliest: string | null;
    pickupLatest: string | null;
    dropoffEarliest: string | null;
    dropoffLatest: string | null;
    agency: string | null;
    weightLbs: number | null;
    confidence: ScanConfidence;
};

export const SCAN_FIELD_KEYS = ['pickup', 'dropoff', 'offer', 'loadedMiles', 'deadheadMiles', 'tripDays', 'agency', 'weightLbs'] as const;

export const SCAN_WINDOW_KEYS = ['pickupEarliest', 'pickupLatest', 'dropoffEarliest', 'dropoffLatest'] as const;

export type ScanFieldKey = (typeof SCAN_FIELD_KEYS)[number];

type ScanWindowKey = (typeof SCAN_WINDOW_KEYS)[number];

const CONFIDENCE_RANK: Record<ScanConfidence, number> = { low: 0, medium: 1, high: 2 };

export function emptyScanFields(): ScanFields {
    return {
        pickup: null,
        dropoff: null,
        offer: null,
        loadedMiles: null,
        deadheadMiles: null,
        tripDays: null,
        pickupEarliest: null,
        pickupLatest: null,
        dropoffEarliest: null,
        dropoffLatest: null,
        agency: null,
        weightLbs: null,
        confidence: 'low',
    };
}

function roundUpToHalfDay(value: number): number {
    return Math.ceil(value * 2) / 2;
}

function parseAppointment(value: string | null | undefined, bound: 'earliest' | 'latest'): number | null {
    if (!value?.trim()) return null;
    const trimmed = value.trim();
    const us = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:[ T](\d{1,2}):(\d{2})\s*([AaPp][Mm])?)?$/);
    if (us) {
        const month = Number(us[1]);
        const day = Number(us[2]);
        const year = Number(us[3]) < 100 ? 2000 + Number(us[3]) : Number(us[3]);
        let hour = us[4] != null ? Number(us[4]) : bound === 'latest' ? 23 : 0;
        const minute = us[5] != null ? Number(us[5]) : bound === 'latest' ? 59 : 0;
        const meridiem = us[6]?.toUpperCase();
        if (meridiem === 'PM' && hour < 12) hour += 12;
        if (meridiem === 'AM' && hour === 12) hour = 0;
        return Date.UTC(year, month - 1, day, hour, minute);
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
}

export function unavoidableTransitDays(pickupLatest: string | null | undefined, dropoffEarliest: string | null | undefined): number | null {
    const start = parseAppointment(pickupLatest, 'latest');
    const end = parseAppointment(dropoffEarliest, 'earliest');
    if (start == null || end == null) return null;
    const hours = (end - start) / 3_600_000;
    if (hours <= 0) return 0;
    return Math.max(0.5, roundUpToHalfDay(hours / 24));
}

/** True when a Schedule block gave a real pickup window (latest after earliest), not a single summary timestamp. */
export function hasConfirmedPickupWindow(fields: Partial<ScanFields>): boolean {
    const earliest = parseAppointment(fields.pickupEarliest, 'earliest');
    const latest = parseAppointment(fields.pickupLatest, 'latest');
    if (earliest == null || latest == null) return false;
    return latest > earliest;
}

/**
 * Trip days after all screenshots are merged: default to Auto HOS (null here → UI uses minDaysSolo).
 * Appointment hold applies only when a confirmed pickup window and dropoffEarliest exceed solo HOS.
 */
export function resolveScanTripDays(fields: Partial<ScanFields>): number | null {
    const totalMiles = Math.max(0, fields.loadedMiles ?? 0) + Math.max(0, fields.deadheadMiles ?? 0);
    const hosMinDays = totalMiles > 0 ? calculateHos(totalMiles).minDaysSolo : 0;
    if (totalMiles <= 0) return null;
    if (!hasConfirmedPickupWindow(fields) || !fields.dropoffEarliest?.trim()) return null;
    const unavoidable = unavoidableTransitDays(fields.pickupLatest, fields.dropoffEarliest);
    if (unavoidable == null) return null;
    return unavoidable > hosMinDays ? Math.max(unavoidable, hosMinDays) : null;
}

function present(value: unknown): boolean {
    if (typeof value === 'string') return value.trim().length > 0;
    if (typeof value === 'number') return Number.isFinite(value);
    return false;
}

const MERGE_FIRST_KEYS: ScanFieldKey[] = ['pickup', 'dropoff', 'offer', 'loadedMiles', 'deadheadMiles', 'agency', 'weightLbs'];

function mergeWindowValue(current: string | null, incoming: string | null, mode: 'earliest' | 'latest'): string | null {
    if (!incoming?.trim()) return current;
    if (!current?.trim()) return incoming.trim();
    const a = parseAppointment(current, mode === 'earliest' ? 'earliest' : 'latest');
    const b = parseAppointment(incoming, mode === 'earliest' ? 'earliest' : 'latest');
    if (a == null) return incoming.trim();
    if (b == null) return current;
    if (mode === 'earliest') return b < a ? incoming.trim() : current;
    return b > a ? incoming.trim() : current;
}

/** First screenshot fills core fields; schedule windows merge across all shots; tripDays only after merge. */
export function mergeScanResults(results: Array<Partial<ScanFields> | null | undefined>): ScanFields {
    const merged = emptyScanFields();
    for (const result of results) {
        if (!result) continue;
        for (const key of MERGE_FIRST_KEYS) {
            if (!present(merged[key]) && present(result[key])) {
                (merged[key] as string | number | null) = typeof result[key] === 'string' ? String(result[key]).trim() : (result[key] as number);
            }
        }
        merged.pickupEarliest = mergeWindowValue(merged.pickupEarliest, result.pickupEarliest ?? null, 'earliest');
        merged.pickupLatest = mergeWindowValue(merged.pickupLatest, result.pickupLatest ?? null, 'latest');
        merged.dropoffEarliest = mergeWindowValue(merged.dropoffEarliest, result.dropoffEarliest ?? null, 'earliest');
        merged.dropoffLatest = mergeWindowValue(merged.dropoffLatest, result.dropoffLatest ?? null, 'latest');
        if (result.confidence && CONFIDENCE_RANK[result.confidence] > CONFIDENCE_RANK[merged.confidence]) {
            merged.confidence = result.confidence;
        }
    }
    merged.tripDays = resolveScanTripDays(merged);
    return merged;
}

export function filledScanFields(result: Partial<ScanFields> | null | undefined): ScanFieldKey[] {
    if (!result) return [];
    return SCAN_FIELD_KEYS.filter((key) => present(result[key]));
}
