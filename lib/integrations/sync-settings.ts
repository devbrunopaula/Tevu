export type MotiveSyncFrequency = 'manual' | 'scheduled';

export type MotiveSyncSettings = {
    vehicles: boolean;
    drivers: boolean;
    locations: boolean;
    ifta: boolean;
    fuel: boolean;
    hos: boolean;
    dvir: boolean;
    faults: boolean;
    frequency: MotiveSyncFrequency;
};

export const DEFAULT_MOTIVE_SYNC_SETTINGS: MotiveSyncSettings = {
    vehicles: true,
    drivers: true,
    locations: true,
    ifta: true,
    fuel: true,
    hos: true,
    dvir: true,
    faults: true,
    frequency: 'scheduled',
};

export function parseMotiveSyncSettings(value: unknown): MotiveSyncSettings {
    const row = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
    const frequency = row.frequency === 'manual' ? 'manual' : 'scheduled';
    return {
        vehicles: row.vehicles !== false,
        drivers: row.drivers !== false,
        locations: row.locations !== false,
        ifta: row.ifta !== false,
        fuel: row.fuel !== false,
        hos: row.hos !== false,
        dvir: row.dvir !== false,
        faults: row.faults !== false,
        frequency,
    };
}

export type MotiveFeedStatusValue = 'ok' | 'not_authorized' | 'not_in_plan' | 'error';

export type MotiveFeedStatus = Record<string, MotiveFeedStatusValue>;

export function parseMotiveFeedStatus(value: unknown): MotiveFeedStatus {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return {};
    }
    const out: MotiveFeedStatus = {};
    for (const [key, status] of Object.entries(value as Record<string, unknown>)) {
        if (status === 'ok' || status === 'not_authorized' || status === 'not_in_plan' || status === 'error') {
            out[key] = status;
        }
    }
    return out;
}
