export type QuickBooksSyncFrequency = 'manual' | 'hourly';

export type QuickBooksAccountMappings = {
    linehaulIncome: string | null;
    fuelSurchargeIncome: string | null;
    accessorialIncome: string | null;
    fuelExpense: string | null;
    repairsExpense: string | null;
    factoringFees: string | null;
    undepositedFunds: string | null;
};

export type QuickBooksSyncSettings = {
    createInvoiceOnDelivered: boolean;
    pullPaymentStatus: boolean;
    postFuelExpenses: boolean;
    postSettlements: boolean;
    useLoadNumberAsInvoice: boolean;
    attachPod: boolean;
    tagTruckClass: boolean;
    postFactoring: boolean;
    frequency: QuickBooksSyncFrequency;
    mappings: QuickBooksAccountMappings;
    companyPlan: string | null;
    classTracking: boolean | null;
};

export const DEFAULT_QUICKBOOKS_MAPPINGS: QuickBooksAccountMappings = {
    linehaulIncome: null,
    fuelSurchargeIncome: null,
    accessorialIncome: null,
    fuelExpense: null,
    repairsExpense: null,
    factoringFees: null,
    undepositedFunds: null,
};

export const DEFAULT_QUICKBOOKS_SYNC_SETTINGS: QuickBooksSyncSettings = {
    createInvoiceOnDelivered: true,
    pullPaymentStatus: true,
    postFuelExpenses: true,
    postSettlements: true,
    useLoadNumberAsInvoice: true,
    attachPod: true,
    tagTruckClass: false,
    postFactoring: false,
    frequency: 'hourly',
    mappings: { ...DEFAULT_QUICKBOOKS_MAPPINGS },
    companyPlan: null,
    classTracking: null,
};

export const SUGGESTED_ACCOUNT_NAMES: Record<keyof QuickBooksAccountMappings, string[]> = {
    linehaulIncome: ['Freight Income', 'Linehaul Income', 'Sales'],
    fuelSurchargeIncome: ['Fuel Surcharge Income', 'Fuel Surcharge'],
    accessorialIncome: ['Accessorial Income', 'Accessorials'],
    fuelExpense: ['Fuel', 'Fuel Expense', 'Automobile:Fuel'],
    repairsExpense: ['Repairs & Maintenance', 'Repairs and Maintenance', 'Repairs'],
    factoringFees: ['Factoring Fees', 'Factoring'],
    undepositedFunds: ['Undeposited Funds'],
};

function asId(value: unknown): string | null {
    return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function parseQuickBooksMappings(value: unknown): QuickBooksAccountMappings {
    const row = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
    return {
        linehaulIncome: asId(row.linehaulIncome),
        fuelSurchargeIncome: asId(row.fuelSurchargeIncome),
        accessorialIncome: asId(row.accessorialIncome),
        fuelExpense: asId(row.fuelExpense),
        repairsExpense: asId(row.repairsExpense),
        factoringFees: asId(row.factoringFees),
        undepositedFunds: asId(row.undepositedFunds),
    };
}

export function parseQuickBooksSyncSettings(value: unknown): QuickBooksSyncSettings {
    const row = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
    const frequency = row.frequency === 'manual' ? 'manual' : 'hourly';
    return {
        createInvoiceOnDelivered: row.createInvoiceOnDelivered !== false,
        pullPaymentStatus: row.pullPaymentStatus !== false,
        postFuelExpenses: row.postFuelExpenses !== false,
        postSettlements: row.postSettlements !== false,
        useLoadNumberAsInvoice: row.useLoadNumberAsInvoice !== false,
        attachPod: row.attachPod !== false,
        tagTruckClass: row.tagTruckClass === true,
        postFactoring: row.postFactoring === true,
        frequency,
        mappings: parseQuickBooksMappings(row.mappings),
        companyPlan: typeof row.companyPlan === 'string' && row.companyPlan.trim() ? row.companyPlan.trim() : null,
        classTracking: typeof row.classTracking === 'boolean' ? row.classTracking : null,
    };
}

export type QuickBooksAccountChoice = {
    qboId: string;
    name: string;
    accountType?: string | null;
    accountSubType?: string | null;
};

const ACCOUNT_KEYWORDS: Record<keyof QuickBooksAccountMappings, string[]> = {
    linehaulIncome: ['freight', 'linehaul', 'sales', 'income'],
    fuelSurchargeIncome: ['fuel surcharge', 'surcharge'],
    accessorialIncome: ['accessorial', 'detention', 'layover'],
    fuelExpense: ['fuel', 'diesel', 'automobile'],
    repairsExpense: ['repair', 'maintenance'],
    factoringFees: ['factoring', 'factor fee', 'factor'],
    undepositedFunds: ['undeposited'],
};

const ACCOUNT_TYPES: Record<keyof QuickBooksAccountMappings, string[]> = {
    linehaulIncome: ['income', 'other income'],
    fuelSurchargeIncome: ['income', 'other income'],
    accessorialIncome: ['income', 'other income'],
    fuelExpense: ['expense', 'cost of goods sold', 'other expense'],
    repairsExpense: ['expense', 'other expense'],
    factoringFees: ['expense', 'other expense'],
    undepositedFunds: ['other current asset', 'bank'],
};

export function uniqueQuickBooksAccounts<T extends { qboId: string }>(accounts: ReadonlyArray<T>): T[] {
    const seen = new Set<string>();
    const out: T[] = [];
    for (const account of accounts) {
        if (!account.qboId || seen.has(account.qboId)) {
            continue;
        }
        seen.add(account.qboId);
        out.push(account);
    }
    return out;
}

export function accountOptionLabel(account: QuickBooksAccountChoice): string {
    const type = account.accountType?.trim();
    return type ? `${account.name} · ${type}` : account.name;
}

function accountHaystack(account: QuickBooksAccountChoice): string {
    return `${account.name} ${account.accountType ?? ''} ${account.accountSubType ?? ''}`.toLowerCase();
}

export function suggestAccountId(
    accounts: ReadonlyArray<QuickBooksAccountChoice>,
    key: keyof QuickBooksAccountMappings,
    usedIds: ReadonlySet<string> = new Set(),
): string | null {
    const unique = uniqueQuickBooksAccounts(accounts);
    const names = SUGGESTED_ACCOUNT_NAMES[key].map((name) => name.toLowerCase());
    const exact = unique.find((account) => names.includes(account.name.toLowerCase()) && !usedIds.has(account.qboId));
    if (exact) {
        return exact.qboId;
    }
    const keywords = ACCOUNT_KEYWORDS[key];
    const types = ACCOUNT_TYPES[key];
    const typed = unique.filter((account) => {
        const type = (account.accountType ?? '').toLowerCase();
        return types.length === 0 || !type || types.includes(type);
    });
    const keywordMatch = typed.find((account) => keywords.some((keyword) => accountHaystack(account).includes(keyword)) && !usedIds.has(account.qboId));
    if (keywordMatch) {
        return keywordMatch.qboId;
    }
    if (key === 'undepositedFunds') {
        const subtype = unique.find((account) => (account.accountSubType ?? '').toLowerCase() === 'undepositedfunds');
        if (subtype) {
            return subtype.qboId;
        }
    }
    if (key === 'linehaulIncome' || key === 'fuelSurchargeIncome' || key === 'accessorialIncome') {
        const income = typed.find((account) => !usedIds.has(account.qboId)) ?? typed[0];
        return income?.qboId ?? null;
    }
    if (key === 'fuelExpense' || key === 'repairsExpense' || key === 'factoringFees') {
        const expense = typed.find((account) => !usedIds.has(account.qboId));
        return expense?.qboId ?? null;
    }
    return null;
}

export function applySuggestedMappings(
    current: QuickBooksAccountMappings,
    accounts: ReadonlyArray<QuickBooksAccountChoice>,
): QuickBooksAccountMappings {
    const next = { ...current };
    const used = new Set(Object.values(next).filter((value): value is string => Boolean(value)));
    for (const key of Object.keys(SUGGESTED_ACCOUNT_NAMES) as Array<keyof QuickBooksAccountMappings>) {
        if (!next[key]) {
            const shareIncome = key === 'linehaulIncome' || key === 'fuelSurchargeIncome' || key === 'accessorialIncome';
            next[key] = suggestAccountId(accounts, key, shareIncome ? new Set() : used);
            if (next[key] && !shareIncome) {
                used.add(next[key]!);
            }
        }
    }
    return next;
}
