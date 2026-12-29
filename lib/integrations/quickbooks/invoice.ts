export type InvoiceLineInput = {
    description: string;
    amountCents: number;
    itemId: string | null;
    accountId?: string | null;
};

export type InvoiceBuildInput = {
    customerQboId: string;
    docNumber: string | null;
    lines: InvoiceLineInput[];
    existingId?: string | null;
    syncToken?: string | null;
    classQboId?: string | null;
};

export function centsToAmount(cents: number): number {
    return Math.round(cents) / 100;
}

export function invoicePaymentStatus(input: {
    totalCents: number;
    balanceCents: number;
    dueDate: string | null;
    todayIso: string;
}): 'paid' | 'partially_paid' | 'overdue' | 'unpaid' {
    if (input.totalCents > 0 && input.balanceCents <= 0) {
        return 'paid';
    }
    if (input.balanceCents > 0 && input.balanceCents < input.totalCents) {
        if (input.dueDate && input.dueDate < input.todayIso) {
            return 'overdue';
        }
        return 'partially_paid';
    }
    if (input.dueDate && input.dueDate < input.todayIso && input.balanceCents > 0) {
        return 'overdue';
    }
    return 'unpaid';
}

export function buildInvoicePayload(input: InvoiceBuildInput): Record<string, unknown> {
    const lines = input.lines
        .filter((line) => line.amountCents > 0)
        .map((line, index) => ({
            Id: String(index + 1),
            LineNum: index + 1,
            Amount: centsToAmount(line.amountCents),
            Description: line.description,
            DetailType: 'SalesItemLineDetail',
            SalesItemLineDetail: {
                Qty: 1,
                UnitPrice: centsToAmount(line.amountCents),
                ...(line.itemId ? { ItemRef: { value: line.itemId } } : {}),
                ...(input.classQboId ? { ClassRef: { value: input.classQboId } } : {}),
            },
        }));
    const payload: Record<string, unknown> = {
        CustomerRef: { value: input.customerQboId },
        Line: lines,
    };
    if (input.docNumber) {
        payload.DocNumber = input.docNumber;
    }
    if (input.existingId) {
        payload.Id = input.existingId;
        payload.SyncToken = input.syncToken ?? '0';
        payload.sparse = true;
    }
    return payload;
}

export function matchCustomer(
    customers: ReadonlyArray<{ Id?: unknown; DisplayName?: unknown; PrimaryEmailAddr?: unknown }>,
    input: { displayName: string; email: string | null },
): { Id: string; SyncToken?: string } | null {
    const name = input.displayName.trim().toLowerCase();
    const email = input.email?.trim().toLowerCase() ?? '';
    const rows = customers
        .map((customer) => {
            const id = typeof customer.Id === 'string' || typeof customer.Id === 'number' ? String(customer.Id) : '';
            const display = typeof customer.DisplayName === 'string' ? customer.DisplayName.trim().toLowerCase() : '';
            const emailNode = customer.PrimaryEmailAddr && typeof customer.PrimaryEmailAddr === 'object' ? (customer.PrimaryEmailAddr as { Address?: unknown }) : null;
            const customerEmail = typeof emailNode?.Address === 'string' ? emailNode.Address.trim().toLowerCase() : '';
            return { id, display, customerEmail };
        })
        .filter((row) => row.id);
    if (email) {
        const byEmail = rows.find((row) => row.customerEmail === email);
        if (byEmail) {
            return { Id: byEmail.id };
        }
    }
    const byName = rows.find((row) => name && row.display === name);
    return byName ? { Id: byName.id } : null;
}

export function classifyQboError(message: string): { hint: string } {
    const lower = message.toLowerCase();
    if (lower.includes('duplicate') && lower.includes('doc')) {
        return { hint: 'QuickBooks already has this invoice number. Retry after turning on custom transaction numbers, or mark as synced.' };
    }
    if (lower.includes('duplicate') && lower.includes('name')) {
        return { hint: 'A QuickBooks record with this name already exists. Retry to match it, or mark as synced.' };
    }
    if (lower.includes('custom') && lower.includes('transaction')) {
        return { hint: 'Turn on Custom transaction numbers in QuickBooks, then retry.' };
    }
    return { hint: 'Fix the mapping or the Tevu record, then retry.' };
}

export function dollarsToCents(value: unknown): number {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return Math.round(value * 100);
    }
    if (typeof value === 'string' && value.trim()) {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
    }
    return 0;
}

export function parseCdcEntities(payload: unknown): { invoices: Record<string, unknown>[]; payments: Record<string, unknown>[] } {
    const root = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;
    const cdc = Array.isArray(root?.CDCResponse) ? root.CDCResponse : [];
    const invoices: Record<string, unknown>[] = [];
    const payments: Record<string, unknown>[] = [];
    for (const entry of cdc) {
        const query = entry && typeof entry === 'object' ? (entry as { QueryResponse?: unknown }).QueryResponse : null;
        const responses = Array.isArray(query) ? query : query ? [query] : [];
        for (const response of responses) {
            if (!response || typeof response !== 'object') {
                continue;
            }
            const row = response as Record<string, unknown>;
            if (Array.isArray(row.Invoice)) {
                invoices.push(...row.Invoice.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object'));
            } else if (row.Invoice && typeof row.Invoice === 'object') {
                invoices.push(row.Invoice as Record<string, unknown>);
            }
            if (Array.isArray(row.Payment)) {
                payments.push(...row.Payment.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object'));
            } else if (row.Payment && typeof row.Payment === 'object') {
                payments.push(row.Payment as Record<string, unknown>);
            }
        }
    }
    return { invoices, payments };
}

export function invoiceIdsFromPayment(payment: Record<string, unknown>): string[] {
    const lines = Array.isArray(payment.Line) ? payment.Line : [];
    const ids: string[] = [];
    for (const line of lines) {
        if (!line || typeof line !== 'object') {
            continue;
        }
        const linked = Array.isArray((line as { LinkedTxn?: unknown }).LinkedTxn) ? (line as { LinkedTxn: unknown[] }).LinkedTxn : [];
        for (const txn of linked) {
            if (!txn || typeof txn !== 'object') {
                continue;
            }
            const row = txn as { TxnId?: unknown; TxnType?: unknown };
            if (String(row.TxnType ?? '') === 'Invoice' && (typeof row.TxnId === 'string' || typeof row.TxnId === 'number')) {
                ids.push(String(row.TxnId));
            }
        }
    }
    return ids;
}

export function shouldRecordPaymentHistory(status: 'paid' | 'partially_paid' | 'overdue' | 'unpaid', receivedCents: number): boolean {
    if (status === 'unpaid' && receivedCents <= 0) {
        return false;
    }
    return status === 'paid' || status === 'partially_paid' || status === 'overdue';
}

export function settlementHasBillableAmount(netPayCents: number, lineCents: readonly number[]): boolean {
    if (netPayCents > 0) {
        return true;
    }
    return lineCents.some((amount) => amount > 0);
}

export function companyPlanLabel(company: Record<string, unknown> | null): string {
    const values = Array.isArray(company?.NameValue) ? company.NameValue : [];
    for (const entry of values) {
        if (!entry || typeof entry !== 'object') {
            continue;
        }
        const row = entry as Record<string, unknown>;
        const name = typeof row.Name === 'string' ? row.Name : '';
        const value = typeof row.Value === 'string' ? row.Value.trim() : '';
        if (value && /offering|sku|plan|subscription/i.test(name)) {
            return value;
        }
    }
    return 'QuickBooks Online';
}

export function classTrackingEnabled(preferences: unknown): boolean {
    const root = preferences && typeof preferences === 'object' ? (preferences as Record<string, unknown>) : null;
    const prefs = root?.Preferences && typeof root.Preferences === 'object' ? (root.Preferences as Record<string, unknown>) : root;
    const accounting = prefs?.AccountingInfoPrefs && typeof prefs.AccountingInfoPrefs === 'object' ? (prefs.AccountingInfoPrefs as Record<string, unknown>) : null;
    return accounting?.ClassTrackingPerTxn === true || accounting?.ClassTrackingPerTxnLine === true;
}
