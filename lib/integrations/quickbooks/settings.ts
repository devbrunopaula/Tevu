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

export function suggestAccountId(
    accounts: ReadonlyArray<{ qboId: string; name: string }>,
    key: keyof QuickBooksAccountMappings,
): string | null {
    const names = SUGGESTED_ACCOUNT_NAMES[key].map((name) => name.toLowerCase());
    const match = accounts.find((account) => names.includes(account.name.toLowerCase()));
    return match?.qboId ?? null;
}

export function applySuggestedMappings(
    current: QuickBooksAccountMappings,
    accounts: ReadonlyArray<{ qboId: string; name: string }>,
): QuickBooksAccountMappings {
    const next = { ...current };
    for (const key of Object.keys(SUGGESTED_ACCOUNT_NAMES) as Array<keyof QuickBooksAccountMappings>) {
        if (!next[key]) {
            next[key] = suggestAccountId(accounts, key);
        }
    }
    return next;
}
