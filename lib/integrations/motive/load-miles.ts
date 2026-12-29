export type EldPoint = {
    recordedAt: string;
    lat: number;
    lon: number;
    odometer: number | null;
};

export type EldMilesResult = {
    status: 'ready' | 'missing';
    miles: number | null;
};

function haversineMiles(a: EldPoint, b: EldPoint): number {
    const toRad = (value: number) => (value * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lon - a.lon);
    const lat1 = toRad(a.lat);
    const lat2 = toRad(b.lat);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
    return 3958.8 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function milesFromEldPoints(points: EldPoint[]): EldMilesResult {
    const ordered = [...points].sort((left, right) => left.recordedAt.localeCompare(right.recordedAt));
    if (ordered.length < 2) {
        return { status: 'missing', miles: null };
    }
    const withOdometer = ordered.filter((point) => point.odometer != null);
    if (withOdometer.length >= 2) {
        const start = withOdometer[0]!.odometer!;
        const end = withOdometer[withOdometer.length - 1]!.odometer!;
        if (end > start) {
            return { status: 'ready', miles: Math.round((end - start) * 10) / 10 };
        }
    }
    let miles = 0;
    for (let index = 1; index < ordered.length; index += 1) {
        miles += haversineMiles(ordered[index - 1]!, ordered[index]!);
    }
    if (!(miles > 0)) {
        return { status: 'missing', miles: null };
    }
    return { status: 'ready', miles: Math.round(miles * 10) / 10 };
}

export function loadReadyForEldMiles(deliveredAt: string | null, now = new Date()): boolean {
    if (!deliveredAt) {
        return false;
    }
    const delivered = new Date(deliveredAt).getTime();
    return Number.isFinite(delivered) && now.getTime() - delivered >= 15 * 60 * 1000;
}
