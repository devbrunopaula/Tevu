export const SCAN_MAX_SCREENSHOTS = 5;

export type ScanConfidence = 'high' | 'medium' | 'low';

export type ScanFields = {
    pickup: string | null;
    dropoff: string | null;
    offer: number | null;
    loadedMiles: number | null;
    deadheadMiles: number | null;
    tripDays: number | null;
    agency: string | null;
    weightLbs: number | null;
    confidence: ScanConfidence;
};

export const SCAN_FIELD_KEYS = ['pickup', 'dropoff', 'offer', 'loadedMiles', 'deadheadMiles', 'tripDays', 'agency', 'weightLbs'] as const;

export type ScanFieldKey = (typeof SCAN_FIELD_KEYS)[number];

const CONFIDENCE_RANK: Record<ScanConfidence, number> = { low: 0, medium: 1, high: 2 };

export function emptyScanFields(): ScanFields {
    return {
        pickup: null,
        dropoff: null,
        offer: null,
        loadedMiles: null,
        deadheadMiles: null,
        tripDays: null,
        agency: null,
        weightLbs: null,
        confidence: 'low',
    };
}

function present(value: unknown): boolean {
    if (typeof value === 'string') return value.trim().length > 0;
    if (typeof value === 'number') return Number.isFinite(value);
    return false;
}

/** Keep the first valid value for each field so later screenshots only fill gaps. */
export function mergeScanResults(results: Array<Partial<ScanFields> | null | undefined>): ScanFields {
    const merged = emptyScanFields();
    for (const result of results) {
        if (!result) continue;
        for (const key of SCAN_FIELD_KEYS) {
            if (!present(merged[key]) && present(result[key])) {
                (merged[key] as string | number | null) = typeof result[key] === 'string' ? String(result[key]).trim() : (result[key] as number);
            }
        }
        if (result.confidence && CONFIDENCE_RANK[result.confidence] > CONFIDENCE_RANK[merged.confidence]) {
            merged.confidence = result.confidence;
        }
    }
    return merged;
}

export function filledScanFields(result: Partial<ScanFields> | null | undefined): ScanFieldKey[] {
    if (!result) return [];
    return SCAN_FIELD_KEYS.filter((key) => present(result[key]));
}
