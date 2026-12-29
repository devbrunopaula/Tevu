export type FuelDedupeCandidate = {
    purchasedAt: string;
    gallons: number;
    jurisdiction: string | null;
    vendor: string | null;
    stationCity: string | null;
};

const GALLON_TOLERANCE = 0.5;

function dayKey(value: string): string | null {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return value.slice(0, 10) || null;
    }
    return date.toISOString().slice(0, 10);
}

function locationKey(row: FuelDedupeCandidate): string {
    return [row.jurisdiction, row.vendor, row.stationCity]
        .map((part) => (part ?? '').trim().toLowerCase())
        .filter(Boolean)
        .join('|');
}

/** Same calendar day, gallons within 0.5, and the same location when both sides have one. */
export function fuelPurchaseMatches(existing: FuelDedupeCandidate, incoming: FuelDedupeCandidate): boolean {
    const existingDay = dayKey(existing.purchasedAt);
    const incomingDay = dayKey(incoming.purchasedAt);
    if (!existingDay || existingDay !== incomingDay) {
        return false;
    }
    if (Math.abs(existing.gallons - incoming.gallons) > GALLON_TOLERANCE) {
        return false;
    }
    const left = locationKey(existing);
    const right = locationKey(incoming);
    if (!left || !right) {
        return true;
    }
    return left === right || left.includes(right) || right.includes(left);
}
