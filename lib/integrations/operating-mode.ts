export const OPERATING_MODES = ['own_authority', 'leased_on'] as const;

export type OperatingMode = (typeof OPERATING_MODES)[number];

export function isOperatingMode(value: unknown): value is OperatingMode {
    return value === 'own_authority' || value === 'leased_on';
}

export function parseOperatingMode(value: unknown): OperatingMode {
    return isOperatingMode(value) ? value : 'leased_on';
}

export function isOwnAuthority(mode: OperatingMode | null | undefined): boolean {
    return mode === 'own_authority';
}
