export function equipmentTypeFromPayload(payload: unknown): string | null {
    if (!payload || typeof payload !== 'object') {
        return null;
    }
    const record = payload as Record<string, unknown>;
    const fields = record.fields && typeof record.fields === 'object' ? (record.fields as Record<string, unknown>) : null;
    const createForm = record.createForm && typeof record.createForm === 'object' ? (record.createForm as Record<string, unknown>) : null;
    const candidates = [fields?.equipmentType, createForm?.equipmentType, record.equipmentType, record.equipment];
    for (const candidate of candidates) {
        if (typeof candidate === 'string' && candidate.trim()) {
            return candidate.trim();
        }
    }
    return null;
}

export function asNumber(value: unknown): number | null {
    if (value == null || value === '') return null;
    const number = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(number) ? number : null;
}

export function asString(value: unknown): string | null {
    return typeof value === 'string' && value.trim() ? value.trim() : null;
}
