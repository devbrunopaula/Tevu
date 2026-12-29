export type MotiveSyncSettings = {
    vehicles: boolean;
    ifta: boolean;
    fuel: boolean;
    hos: boolean;
    frequency: 'manual';
};

export const DEFAULT_MOTIVE_SYNC_SETTINGS: MotiveSyncSettings = {
    vehicles: true,
    ifta: true,
    fuel: true,
    hos: false,
    frequency: 'manual',
};

export function parseMotiveSyncSettings(value: unknown): MotiveSyncSettings {
    const row = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
    return {
        vehicles: row.vehicles !== false,
        ifta: row.ifta !== false,
        fuel: row.fuel !== false,
        hos: false,
        frequency: 'manual',
    };
}
