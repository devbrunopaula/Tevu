import { DVIR_CHECKLIST, type DvirDefect, type DvirStatus } from '@/lib/equipment/types';

export function emptyDvirChecklist(): DvirDefect[] {
    return DVIR_CHECKLIST.map((item) => ({ id: item.id, label: item.label, checked: false, notes: null }));
}

export function dvirStatusFromDefects(defects: readonly DvirDefect[]): DvirStatus {
    return defects.some((item) => item.checked) ? 'defects_found' : 'pass';
}

export function defectSummary(defects: readonly DvirDefect[]): string {
    const found = defects.filter((item) => item.checked);
    if (found.length === 0) {
        return 'No defects';
    }
    return found.map((item) => item.label).join(', ');
}

export function parseDefects(value: unknown): DvirDefect[] {
    if (!Array.isArray(value)) {
        return emptyDvirChecklist();
    }
    const byId = new Map(emptyDvirChecklist().map((item) => [item.id, item]));
    for (const entry of value) {
        if (!entry || typeof entry !== 'object') {
            continue;
        }
        const row = entry as { id?: unknown; label?: unknown; checked?: unknown; notes?: unknown };
        const id = typeof row.id === 'string' ? row.id : '';
        const existing = byId.get(id);
        if (!existing) {
            if (id && typeof row.label === 'string') {
                byId.set(id, {
                    id,
                    label: row.label,
                    checked: row.checked === true,
                    notes: typeof row.notes === 'string' ? row.notes : null,
                });
            }
            continue;
        }
        existing.checked = row.checked === true;
        existing.notes = typeof row.notes === 'string' ? row.notes : existing.notes;
    }
    return Array.from(byId.values());
}
