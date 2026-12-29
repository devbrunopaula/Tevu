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

const ACCOUNT_TYPES: Record<keyof QuickBooksAccountMappings, string[]> = {
    linehaulIncome: ['income', 'other income'],
    fuelSurchargeIncome: ['income', 'other income'],
    accessorialIncome: ['income', 'other income'],
    fuelExpense: ['expense', 'cost of goods sold'],
    repairsExpense: ['expense', 'cost of goods sold'],
    factoringFees: ['expense', 'cost of goods sold'],
    undepositedFunds: ['other current asset'],
};

const ACCOUNT_SCORES: Record<keyof QuickBooksAccountMappings, Array<{ term: string; weight: number }>> = {
    linehaulIncome: [
        { term: 'linehaul', weight: 100 },
        { term: 'freight', weight: 90 },
        { term: 'services', weight: 80 },
        { term: 'sales', weight: 70 },
        { term: 'income', weight: 40 },
    ],
    fuelSurchargeIncome: [
        { term: 'fuel surcharge', weight: 100 },
        { term: 'surcharge', weight: 90 },
    ],
    accessorialIncome: [
        { term: 'accessorial', weight: 100 },
        { term: 'detention', weight: 80 },
        { term: 'layover', weight: 80 },
        { term: 'services', weight: 50 },
        { term: 'other income', weight: 40 },
    ],
    fuelExpense: [
        { term: 'automobile:fuel', weight: 100 },
        { term: 'fuel', weight: 90 },
        { term: 'diesel', weight: 80 },
    ],
    repairsExpense: [
        { term: 'maintenance and repair', weight: 100 },
        { term: 'repairs and maintenance', weight: 100 },
        { term: 'repair', weight: 80 },
        { term: 'maintenance', weight: 70 },
    ],
    factoringFees: [
        { term: 'factoring', weight: 100 },
        { term: 'merchant fee', weight: 90 },
        { term: 'merchant', weight: 80 },
        { term: 'bank charges', weight: 70 },
        { term: 'bank', weight: 50 },
    ],
    undepositedFunds: [{ term: 'undeposited funds', weight: 100 }],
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

function accountTypeName(account: QuickBooksAccountChoice): string {
    return (account.accountType ?? '').trim().toLowerCase();
}

function accountName(account: QuickBooksAccountChoice): string {
    return account.name.trim().toLowerCase();
}

function typeAllowed(account: QuickBooksAccountChoice, key: keyof QuickBooksAccountMappings): boolean {
    return ACCOUNT_TYPES[key].includes(accountTypeName(account));
}

function scoreAccount(account: QuickBooksAccountChoice, key: keyof QuickBooksAccountMappings): number {
    const name = accountName(account);
    let score = 0;
    for (const rule of ACCOUNT_SCORES[key]) {
        if (name === rule.term || name.endsWith(`:${rule.term}`) || name.includes(rule.term)) {
            score = Math.max(score, rule.weight + (name === rule.term ? 15 : name.endsWith(`:${rule.term}`) ? 5 : 0));
        }
    }
    if (key === 'undepositedFunds' && (account.accountSubType ?? '').toLowerCase() === 'undepositedfunds') {
        score = Math.max(score, 100);
    }
    return score;
}

function bestTypedAccount(
    accounts: ReadonlyArray<QuickBooksAccountChoice>,
    key: keyof QuickBooksAccountMappings,
    usedIds: ReadonlySet<string>,
): QuickBooksAccountChoice | null {
    const ranked = uniqueQuickBooksAccounts(accounts)
        .filter((account) => typeAllowed(account, key) && !usedIds.has(account.qboId))
        .map((account) => ({ account, score: scoreAccount(account, key) }))
        .filter((row) => row.score > 0)
        .sort((left, right) => right.score - left.score || left.account.name.localeCompare(right.account.name));
    return ranked[0]?.account ?? null;
}

export function suggestAccountId(
    accounts: ReadonlyArray<QuickBooksAccountChoice>,
    key: keyof QuickBooksAccountMappings,
    usedIds: ReadonlySet<string> = new Set(),
): string | null {
    return bestTypedAccount(accounts, key, usedIds)?.qboId ?? null;
}

export function applySuggestedMappings(
    current: QuickBooksAccountMappings,
    accounts: ReadonlyArray<QuickBooksAccountChoice>,
): QuickBooksAccountMappings {
    const next = { ...current };
    const used = new Set(Object.values(next).filter((value): value is string => Boolean(value)));
    if (!next.linehaulIncome) {
        next.linehaulIncome = suggestAccountId(accounts, 'linehaulIncome');
    }
    if (!next.fuelSurchargeIncome) {
        next.fuelSurchargeIncome = suggestAccountId(accounts, 'fuelSurchargeIncome') ?? next.linehaulIncome;
        if (next.fuelSurchargeIncome) {
            const chosen = accounts.find((account) => account.qboId === next.fuelSurchargeIncome);
            if (!chosen || !typeAllowed(chosen, 'fuelSurchargeIncome')) {
                next.fuelSurchargeIncome = next.linehaulIncome;
            }
        }
    }
    if (!next.accessorialIncome) {
        next.accessorialIncome = suggestAccountId(accounts, 'accessorialIncome');
        if (!next.accessorialIncome) {
            const fallback = uniqueQuickBooksAccounts(accounts)
                .filter((account) => typeAllowed(account, 'accessorialIncome'))
                .map((account) => {
                    const name = accountName(account);
                    const score = name.includes('services') ? 50 : accountTypeName(account) === 'other income' ? 40 : 0;
                    return { account, score };
                })
                .filter((row) => row.score > 0)
                .sort((left, right) => right.score - left.score || left.account.name.localeCompare(right.account.name));
            next.accessorialIncome = fallback[0]?.account.qboId ?? null;
        }
    }
    for (const key of ['fuelExpense', 'repairsExpense', 'factoringFees', 'undepositedFunds'] as Array<keyof QuickBooksAccountMappings>) {
        if (!next[key]) {
            next[key] = suggestAccountId(accounts, key, used);
            if (next[key]) {
                used.add(next[key]!);
            }
        }
    }
    return next;
}
