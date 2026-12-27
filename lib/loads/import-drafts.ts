const STORAGE_PREFIX = 'tevu:loads:import-draft:';

export type StoredImportDraft = {
    updatedAt: string;
    loadNumber: string;
    hasFile: boolean;
};

function storageKey(tenantId: string): string {
    return `${STORAGE_PREFIX}${tenantId}`;
}

/** Count in-progress import drafts for the Drafts pill (0 hides the control). */
export function readImportDraftCount(tenantId: string | null | undefined): number {
    if (!tenantId || typeof window === 'undefined') {
        return 0;
    }
    try {
        const raw = window.localStorage.getItem(storageKey(tenantId));
        if (!raw) {
            return 0;
        }
        const parsed = JSON.parse(raw) as StoredImportDraft;
        const hasContent = Boolean(parsed.loadNumber?.trim() || parsed.hasFile);
        return hasContent ? 1 : 0;
    } catch {
        return 0;
    }
}

export function persistImportDraft(tenantId: string, draft: Omit<StoredImportDraft, 'updatedAt'>): void {
    if (typeof window === 'undefined') {
        return;
    }
    const payload: StoredImportDraft = { ...draft, updatedAt: new Date().toISOString() };
    try {
        window.localStorage.setItem(storageKey(tenantId), JSON.stringify(payload));
    } catch {
        // ignore quota / private mode
    }
}

export function clearImportDraft(tenantId: string): void {
    if (typeof window === 'undefined') {
        return;
    }
    try {
        window.localStorage.removeItem(storageKey(tenantId));
    } catch {
        // ignore
    }
}