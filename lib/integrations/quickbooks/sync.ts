import { FUEL_RECEIPTS_BUCKET } from '@/lib/fuel/receipt-storage';
import { qboQuery, qboRequest, qboUploadAttachable, QuickBooksApiError } from '@/lib/integrations/quickbooks/client';
import { readQuickBooksConfig, type QuickBooksConfig } from '@/lib/integrations/quickbooks/config';
import {
    applySuggestedMappings,
    parseQuickBooksSyncSettings,
    type QuickBooksSyncSettings,
} from '@/lib/integrations/quickbooks/settings';
import {
    buildInvoicePayload,
    classTrackingEnabled,
    classifyQboError,
    companyPlanLabel,
    dollarsToCents,
    invoiceIdsFromPayment,
    invoicePaymentStatus,
    matchCustomer,
    parseCdcEntities,
    settlementHasBillableAmount,
    shouldRecordPaymentHistory,
} from '@/lib/integrations/quickbooks/invoice';
import { getValidQuickBooksAccessToken, QuickBooksReauthError } from '@/lib/integrations/quickbooks/tokens';
import {
    acquireQuickBooksSyncLock,
    getPublicIntegration,
    getSecretIntegration,
    markQuickBooksSynced,
    readQuickBooksSyncCursors,
    readQuickBooksSyncSettingsRaw,
    releaseQuickBooksSyncLock,
    saveQuickBooksFeedStatus,
    saveQuickBooksSyncCursors,
    saveQuickBooksSyncSettings,
    writeSyncLog,
} from '@/lib/integrations/store';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

type Admin = ReturnType<typeof createServiceRoleClient>;

function text(value: unknown): string | null {
    if (typeof value === 'string' && value.trim()) {
        return value.trim();
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
        return String(value);
    }
    return null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function todayIso(): string {
    return new Date().toISOString().slice(0, 10);
}

async function readLink(admin: Admin, tenantId: string, kind: string, tevuId: string) {
    const { data } = await admin
        .from('quickbooks_entity_links')
        .select('qbo_id, sync_token')
        .eq('tenant_id', tenantId)
        .eq('kind', kind)
        .eq('tevu_id', tevuId)
        .maybeSingle();
    return data ? { qboId: String(data.qbo_id), syncToken: typeof data.sync_token === 'string' ? data.sync_token : null } : null;
}

async function writeLink(admin: Admin, tenantId: string, kind: string, tevuId: string, qboId: string, syncToken: string | null) {
    await admin.from('quickbooks_entity_links').upsert(
        { tenant_id: tenantId, kind, tevu_id: tevuId, qbo_id: qboId, sync_token: syncToken },
        { onConflict: 'tenant_id,kind,tevu_id' },
    );
}

async function recordError(admin: Admin, input: {
    tenantId: string;
    integrationId: string;
    feed: string;
    entityKind: string;
    tevuId: string | null;
    label: string;
    message: string;
    amountCents?: number | null;
}) {
    const classified = classifyQboError(input.message);
    await admin.from('quickbooks_sync_errors').insert({
        tenant_id: input.tenantId,
        integration_id: input.integrationId,
        feed: input.feed,
        entity_kind: input.entityKind,
        tevu_id: input.tevuId,
        label: input.label,
        qbo_error: input.message.slice(0, 2000),
        hint: classified.hint,
        amount_cents: input.amountCents ?? null,
        status: 'open',
    });
    await admin.from('quickbooks_sync_history').insert({
        tenant_id: input.tenantId,
        item_label: input.label,
        direction: 'to_quickbooks',
        result: 'needs_attention',
        amount_cents: input.amountCents ?? null,
        feed: input.feed,
    });
}

async function recordHistory(admin: Admin, tenantId: string, input: {
    itemLabel: string;
    direction: 'to_quickbooks' | 'from_quickbooks';
    result: 'synced' | 'paid' | 'partially_paid' | 'overdue' | 'needs_attention' | 'waiting_for_data';
    amountCents?: number | null;
    feed: string;
}) {
    await admin.from('quickbooks_sync_history').insert({
        tenant_id: tenantId,
        item_label: input.itemLabel,
        direction: input.direction,
        result: input.result,
        amount_cents: input.amountCents ?? null,
        feed: input.feed,
    });
}

async function ensureCustomer(input: {
    admin: Admin;
    config: QuickBooksConfig;
    accessToken: string;
    realmId: string;
    tenantId: string;
    displayName: string;
    email: string | null;
    tevuId: string;
    fetchImpl: typeof fetch;
}): Promise<string> {
    const existing = await readLink(input.admin, input.tenantId, 'customer', input.tevuId);
    if (existing) {
        return existing.qboId;
    }
    const escaped = input.displayName.replace(/'/g, "\\'");
    const escapedEmail = (input.email ?? '').replace(/'/g, "\\'");
    const byEmail = escapedEmail
        ? await qboQuery(
              input.config,
              input.accessToken,
              input.realmId,
              `select * from Customer where PrimaryEmailAddr = '${escapedEmail}' maxresults 5`,
              input.fetchImpl,
          )
        : [];
    const byName = await qboQuery(
        input.config,
        input.accessToken,
        input.realmId,
        `select * from Customer where DisplayName = '${escaped}' maxresults 5`,
        input.fetchImpl,
    );
    const found = [...byEmail, ...byName];
    const matched = matchCustomer(found, { displayName: input.displayName, email: input.email });
    if (matched) {
        await writeLink(input.admin, input.tenantId, 'customer', input.tevuId, matched.Id, null);
        return matched.Id;
    }
    const created = await qboRequest({
        config: input.config,
        accessToken: input.accessToken,
        realmId: input.realmId,
        method: 'POST',
        path: '/customer',
        body: {
            DisplayName: input.displayName.slice(0, 100),
            ...(input.email ? { PrimaryEmailAddr: { Address: input.email } } : {}),
        },
        fetchImpl: input.fetchImpl,
    });
    const customer = asRecord(asRecord(created)?.Customer);
    const id = text(customer?.Id);
    if (!id) {
        throw new QuickBooksApiError('QuickBooks did not return a customer id.', 502, 'customer_missing');
    }
    await writeLink(input.admin, input.tenantId, 'customer', input.tevuId, id, text(customer?.SyncToken));
    return id;
}

export async function fetchQuickBooksCompany(
    config: QuickBooksConfig,
    accessToken: string,
    realmId: string,
    fetchImpl: typeof fetch = fetch,
): Promise<{ name: string | null; plan: string | null; classTracking: boolean }> {
    const info = await qboRequest({
        config,
        accessToken,
        realmId,
        path: `/companyinfo/${encodeURIComponent(realmId)}`,
        fetchImpl,
    });
    const company = asRecord(asRecord(info)?.CompanyInfo);
    const prefs = await qboRequest({
        config,
        accessToken,
        realmId,
        path: '/preferences',
        fetchImpl,
    });
    const name = text(company?.CompanyName) ?? text(company?.LegalName);
    return { name, plan: companyPlanLabel(company), classTracking: classTrackingEnabled(prefs) };
}

async function ensureIncomeItem(input: {
    admin: Admin;
    config: QuickBooksConfig;
    accessToken: string;
    realmId: string;
    tenantId: string;
    tevuId: string;
    name: string;
    accountId: string | null;
    fetchImpl: typeof fetch;
}): Promise<string | null> {
    if (!input.accountId) {
        return null;
    }
    const existing = await readLink(input.admin, input.tenantId, 'item', input.tevuId);
    if (existing) {
        return existing.qboId;
    }
    const escaped = input.name.replace(/'/g, "\\'");
    const found = await qboQuery(input.config, input.accessToken, input.realmId, `select * from Item where Name = '${escaped}' maxresults 1`, input.fetchImpl);
    const foundId = text(found[0]?.Id);
    if (foundId) {
        await writeLink(input.admin, input.tenantId, 'item', input.tevuId, foundId, text(found[0]?.SyncToken));
        return foundId;
    }
    const created = await qboRequest({
        config: input.config,
        accessToken: input.accessToken,
        realmId: input.realmId,
        method: 'POST',
        path: '/item',
        body: {
            Name: input.name.slice(0, 100),
            Type: 'Service',
            IncomeAccountRef: { value: input.accountId },
        },
        fetchImpl: input.fetchImpl,
    });
    const item = asRecord(asRecord(created)?.Item);
    const id = text(item?.Id);
    if (!id) {
        throw new QuickBooksApiError('QuickBooks did not return an item id.', 502, 'item_missing');
    }
    await writeLink(input.admin, input.tenantId, 'item', input.tevuId, id, text(item?.SyncToken));
    return id;
}

async function syncAccounts(input: {
    admin: Admin;
    config: QuickBooksConfig;
    accessToken: string;
    realmId: string;
    tenantId: string;
    settings: QuickBooksSyncSettings;
    fetchImpl: typeof fetch;
}): Promise<{ count: number; settings: QuickBooksSyncSettings }> {
    const rows = await qboQuery(input.config, input.accessToken, input.realmId, 'select * from Account maxresults 1000', input.fetchImpl);
    const accounts = rows
        .map((row) => ({
            qboId: text(row.Id) ?? '',
            name: (text(row.FullyQualifiedName) ?? text(row.Name) ?? '').slice(0, 200),
            accountType: text(row.AccountType),
            accountSubType: text(row.AccountSubType),
            active: row.Active !== false,
        }))
        .filter((row) => row.qboId && row.name);
    for (const account of accounts) {
        await input.admin.from('quickbooks_accounts').upsert(
            {
                tenant_id: input.tenantId,
                qbo_id: account.qboId,
                name: account.name,
                account_type: account.accountType,
                account_sub_type: account.accountSubType,
                active: account.active,
            },
            { onConflict: 'tenant_id,qbo_id' },
        );
    }
    const mappings = applySuggestedMappings(input.settings.mappings, accounts);
    return { count: accounts.length, settings: { ...input.settings, mappings } };
}

async function attachLoadDocuments(input: {
    admin: Admin;
    config: QuickBooksConfig;
    accessToken: string;
    realmId: string;
    tenantId: string;
    loadId: string;
    invoiceId: string;
    fetchImpl: typeof fetch;
}): Promise<number> {
    const { data } = await input.admin
        .from('load_documents')
        .select('id, doc_type, file_name, mime_type, storage_path')
        .eq('tenant_id', input.tenantId)
        .eq('load_id', input.loadId)
        .in('doc_type', ['pod', 'rate_confirmation']);
    let attached = 0;
    for (const doc of data ?? []) {
        const path = typeof doc.storage_path === 'string' ? doc.storage_path : '';
        if (!path) {
            continue;
        }
        const existing = await readLink(input.admin, input.tenantId, 'attachable', String(doc.id));
        if (existing) {
            attached += 1;
            continue;
        }
        const downloaded = await input.admin.storage.from('load-documents').download(path);
        if (downloaded.error || !downloaded.data) {
            throw new QuickBooksApiError('The POD is missing, so the invoice packet was not attached.', 409, 'pod_missing');
        }
        const bytes = Buffer.from(await downloaded.data.arrayBuffer());
        const uploaded = await qboUploadAttachable({
            config: input.config,
            accessToken: input.accessToken,
            realmId: input.realmId,
            fileName: typeof doc.file_name === 'string' ? doc.file_name : 'document.pdf',
            contentType: typeof doc.mime_type === 'string' ? doc.mime_type : 'application/pdf',
            bytes,
            entityType: 'Invoice',
            entityId: input.invoiceId,
            fetchImpl: input.fetchImpl,
        });
        const attachableId = text(uploaded?.Id);
        if (!attachableId) {
            throw new QuickBooksApiError('QuickBooks did not return an attachment id.', 502, 'attachable_missing');
        }
        await writeLink(input.admin, input.tenantId, 'attachable', String(doc.id), attachableId, text(uploaded?.SyncToken));
        attached += 1;
        const kind = doc.doc_type === 'rate_confirmation' ? 'Rate confirmation' : 'POD';
        await recordHistory(input.admin, input.tenantId, {
            itemLabel: `${kind} · ${typeof doc.file_name === 'string' ? doc.file_name : 'document'}`,
            direction: 'to_quickbooks',
            result: 'synced',
            feed: 'documents',
        });
    }
    return attached;
}

async function syncInvoices(input: {
    admin: Admin;
    config: QuickBooksConfig;
    accessToken: string;
    realmId: string;
    tenantId: string;
    integrationId: string;
    settings: QuickBooksSyncSettings;
    classByTruck: Map<string, string>;
    fetchImpl: typeof fetch;
}): Promise<{ invoices: number; documents: number; errors: number; documentErrors: number }> {
    const { data: loads } = await input.admin
        .from('loads')
        .select('id, load_number, status, broker_or_agent, linehaul_cents, fsc_cents, accessorials_cents, invoice_amount_cents, payment_due, parsed_payload')
        .eq('tenant_id', input.tenantId)
        .in('status', ['delivered', 'settled']);
    let invoices = 0;
    let documents = 0;
    let errors = 0;
    let documentErrors = 0;
    for (const load of loads ?? []) {
        const loadId = String(load.id);
        const label = `Invoice ${load.load_number ?? loadId} · Load ${load.load_number ?? loadId}`;
        try {
            const customerName = (typeof load.broker_or_agent === 'string' && load.broker_or_agent.trim()) || 'Tevu customer';
            const customerId = await ensureCustomer({
                admin: input.admin,
                config: input.config,
                accessToken: input.accessToken,
                realmId: input.realmId,
                tenantId: input.tenantId,
                displayName: customerName,
                email: null,
                tevuId: customerName.toLowerCase(),
                fetchImpl: input.fetchImpl,
            });
            const existing = await readLink(input.admin, input.tenantId, 'invoice', loadId);
            const linehaulItem = await ensureIncomeItem({
                admin: input.admin,
                config: input.config,
                accessToken: input.accessToken,
                realmId: input.realmId,
                tenantId: input.tenantId,
                tevuId: 'item:linehaul',
                name: 'Tevu Linehaul',
                accountId: input.settings.mappings.linehaulIncome,
                fetchImpl: input.fetchImpl,
            });
            const fuelItem = await ensureIncomeItem({
                admin: input.admin,
                config: input.config,
                accessToken: input.accessToken,
                realmId: input.realmId,
                tenantId: input.tenantId,
                tevuId: 'item:fuel-surcharge',
                name: 'Tevu Fuel surcharge',
                accountId: input.settings.mappings.fuelSurchargeIncome,
                fetchImpl: input.fetchImpl,
            });
            const accessorialItem = await ensureIncomeItem({
                admin: input.admin,
                config: input.config,
                accessToken: input.accessToken,
                realmId: input.realmId,
                tenantId: input.tenantId,
                tevuId: 'item:accessorial',
                name: 'Tevu Accessorials',
                accountId: input.settings.mappings.accessorialIncome,
                fetchImpl: input.fetchImpl,
            });
            const payloadRow = asRecord(load.parsed_payload);
            const truckNumber = text(payloadRow?.truckNumber) ?? text(payloadRow?.truck) ?? text(payloadRow?.unitNumber);
            const payload = buildInvoicePayload({
                customerQboId: customerId,
                docNumber: input.settings.useLoadNumberAsInvoice && typeof load.load_number === 'string' ? load.load_number : null,
                existingId: existing?.qboId ?? null,
                syncToken: existing?.syncToken ?? null,
                classQboId: truckNumber ? input.classByTruck.get(truckNumber) ?? null : null,
                lines: [
                    { description: 'Linehaul', amountCents: Number(load.linehaul_cents ?? 0), itemId: linehaulItem, accountId: input.settings.mappings.linehaulIncome },
                    { description: 'Fuel surcharge', amountCents: Number(load.fsc_cents ?? 0), itemId: fuelItem, accountId: input.settings.mappings.fuelSurchargeIncome },
                    { description: 'Accessorials', amountCents: Number(load.accessorials_cents ?? 0), itemId: accessorialItem, accountId: input.settings.mappings.accessorialIncome },
                ],
            });
            const saved = await qboRequest({
                config: input.config,
                accessToken: input.accessToken,
                realmId: input.realmId,
                method: 'POST',
                path: '/invoice',
                body: payload,
                fetchImpl: input.fetchImpl,
            });
            const invoice = asRecord(asRecord(saved)?.Invoice);
            const invoiceId = text(invoice?.Id);
            if (!invoiceId) {
                throw new QuickBooksApiError('QuickBooks did not return an invoice id.', 502, 'invoice_missing');
            }
            await writeLink(input.admin, input.tenantId, 'invoice', loadId, invoiceId, text(invoice?.SyncToken));
            invoices += 1;
            const amount = Number(load.invoice_amount_cents ?? 0) || Number(load.linehaul_cents ?? 0) + Number(load.fsc_cents ?? 0) + Number(load.accessorials_cents ?? 0);
            await recordHistory(input.admin, input.tenantId, {
                itemLabel: label,
                direction: 'to_quickbooks',
                result: 'synced',
                amountCents: amount,
                feed: 'customers_invoices',
            });
            if (input.settings.attachPod) {
                try {
                    documents += await attachLoadDocuments({
                        admin: input.admin,
                        config: input.config,
                        accessToken: input.accessToken,
                        realmId: input.realmId,
                        tenantId: input.tenantId,
                        loadId,
                        invoiceId,
                        fetchImpl: input.fetchImpl,
                    });
                } catch (attachError) {
                    documentErrors += 1;
                    await recordError(input.admin, {
                        tenantId: input.tenantId,
                        integrationId: input.integrationId,
                        feed: 'documents',
                        entityKind: 'attachable',
                        tevuId: loadId,
                        label: `Documents · Load ${load.load_number ?? loadId}`,
                        message: attachError instanceof Error ? attachError.message : 'Could not attach the POD.',
                    });
                }
            }
        } catch (error) {
            errors += 1;
            const message = error instanceof Error ? error.message : 'Could not send the invoice.';
            await recordError(input.admin, {
                tenantId: input.tenantId,
                integrationId: input.integrationId,
                feed: 'customers_invoices',
                entityKind: 'invoice',
                tevuId: loadId,
                label,
                message,
                amountCents: Number(load.invoice_amount_cents ?? 0) || null,
            });
        }
    }
    return { invoices, documents, errors, documentErrors };
}

async function pullPayments(input: {
    admin: Admin;
    config: QuickBooksConfig;
    accessToken: string;
    realmId: string;
    tenantId: string;
    changedSince: string;
    fetchImpl: typeof fetch;
}): Promise<number> {
    const payload = await qboRequest({
        config: input.config,
        accessToken: input.accessToken,
        realmId: input.realmId,
        path: '/cdc',
        query: { entities: 'Invoice,Payment', changedSince: input.changedSince },
        fetchImpl: input.fetchImpl,
    });
    const { invoices, payments } = parseCdcEntities(payload);
    const byId = new Map<string, Record<string, unknown>>();
    for (const invoice of invoices) {
        const qboId = text(invoice.Id);
        if (qboId) {
            byId.set(qboId, invoice);
        }
    }
    for (const payment of payments) {
        for (const invoiceId of invoiceIdsFromPayment(payment)) {
            if (!byId.has(invoiceId)) {
                byId.set(invoiceId, { Id: invoiceId });
            }
        }
    }
    let updated = 0;
    const today = todayIso();
    for (const qboId of Array.from(byId.keys())) {
        const partial = byId.get(qboId) ?? { Id: qboId };
        const { data: link } = await input.admin
            .from('quickbooks_entity_links')
            .select('tevu_id')
            .eq('tenant_id', input.tenantId)
            .eq('kind', 'invoice')
            .eq('qbo_id', qboId)
            .maybeSingle();
        if (!link?.tevu_id) {
            continue;
        }
        let invoice = partial;
        try {
            const fetched = await qboRequest({
                config: input.config,
                accessToken: input.accessToken,
                realmId: input.realmId,
                path: `/invoice/${encodeURIComponent(qboId)}`,
                fetchImpl: input.fetchImpl,
            });
            invoice = asRecord(asRecord(fetched)?.Invoice) ?? invoice;
        } catch {
            if (invoice.TotalAmt == null || invoice.Balance == null) {
                continue;
            }
        }
        const totalCents = dollarsToCents(invoice.TotalAmt);
        const balanceCents = dollarsToCents(invoice.Balance);
        const dueDate = text(invoice.DueDate);
        const status = invoicePaymentStatus({ totalCents, balanceCents, dueDate, todayIso: today });
        const received = Math.max(0, totalCents - balanceCents);
        await input.admin
            .from('loads')
            .update({
                amount_received_cents: received,
                invoice_amount_cents: totalCents || undefined,
                invoice_payment_status: status,
                payment_due: dueDate,
            })
            .eq('tenant_id', input.tenantId)
            .eq('id', link.tevu_id);
        await writeLink(input.admin, input.tenantId, 'invoice', String(link.tevu_id), qboId, text(invoice.SyncToken));
        if (!shouldRecordPaymentHistory(status, received) || status === 'unpaid') {
            continue;
        }
        await recordHistory(input.admin, input.tenantId, {
            itemLabel: `Payment · Invoice ${text(invoice.DocNumber) ?? qboId}`,
            direction: 'from_quickbooks',
            result: status,
            amountCents: received,
            feed: 'payments',
        });
        updated += 1;
    }
    return updated;
}

async function syncFuel(input: {
    admin: Admin;
    config: QuickBooksConfig;
    accessToken: string;
    realmId: string;
    tenantId: string;
    integrationId: string;
    settings: QuickBooksSyncSettings;
    fetchImpl: typeof fetch;
}): Promise<{ count: number; errors: number }> {
    if (!input.settings.mappings.fuelExpense) {
        return { count: 0, errors: 0 };
    }
    const { data: purchases } = await input.admin
        .from('fuel_purchases')
        .select('id, purchased_at, total_cents, vendor, fuel_type, receipt_storage_path')
        .eq('tenant_id', input.tenantId)
        .order('purchased_at', { ascending: false })
        .limit(200);
    let count = 0;
    let errors = 0;
    for (const purchase of purchases ?? []) {
        const id = String(purchase.id);
        const existing = await readLink(input.admin, input.tenantId, 'purchase', id);
        if (existing) {
            continue;
        }
        const label = `Fuel purchase · ${purchase.vendor ?? 'Fuel'}`;
        try {
            const saved = await qboRequest({
                config: input.config,
                accessToken: input.accessToken,
                realmId: input.realmId,
                method: 'POST',
                path: '/purchase',
                body: {
                    PaymentType: 'Cash',
                    AccountRef: { value: input.settings.mappings.undepositedFunds ?? input.settings.mappings.fuelExpense },
                    TxnDate: typeof purchase.purchased_at === 'string' ? purchase.purchased_at.slice(0, 10) : todayIso(),
                    Line: [
                        {
                            Amount: Number(purchase.total_cents ?? 0) / 100,
                            DetailType: 'AccountBasedExpenseLineDetail',
                            Description: `${purchase.fuel_type ?? 'diesel'} purchase`,
                            AccountBasedExpenseLineDetail: { AccountRef: { value: input.settings.mappings.fuelExpense } },
                        },
                    ],
                },
                fetchImpl: input.fetchImpl,
            });
            const qboId = text(asRecord(asRecord(saved)?.Purchase)?.Id);
            if (!qboId) {
                throw new QuickBooksApiError('QuickBooks did not return a purchase id.', 502, 'purchase_missing');
            }
            await writeLink(input.admin, input.tenantId, 'purchase', id, qboId, text(asRecord(asRecord(saved)?.Purchase)?.SyncToken));
            const receiptPath = typeof purchase.receipt_storage_path === 'string' ? purchase.receipt_storage_path : '';
            if (receiptPath) {
                const downloaded = await input.admin.storage.from(FUEL_RECEIPTS_BUCKET).download(receiptPath);
                if (downloaded.data) {
                    const bytes = Buffer.from(await downloaded.data.arrayBuffer());
                    const fileName = receiptPath.split('/').pop() || 'fuel-receipt.pdf';
                    const uploaded = await qboUploadAttachable({
                        config: input.config,
                        accessToken: input.accessToken,
                        realmId: input.realmId,
                        fileName,
                        contentType: fileName.toLowerCase().endsWith('.png') ? 'image/png' : fileName.toLowerCase().endsWith('.jpg') || fileName.toLowerCase().endsWith('.jpeg') ? 'image/jpeg' : 'application/pdf',
                        bytes,
                        entityType: 'Purchase',
                        entityId: qboId,
                        fetchImpl: input.fetchImpl,
                    });
                    const attachableId = text(uploaded?.Id);
                    if (attachableId) {
                        await writeLink(input.admin, input.tenantId, 'attachable', `fuel:${id}`, attachableId, text(uploaded?.SyncToken));
                    }
                }
            }
            count += 1;
            await recordHistory(input.admin, input.tenantId, {
                itemLabel: label,
                direction: 'to_quickbooks',
                result: 'synced',
                amountCents: Number(purchase.total_cents ?? 0),
                feed: 'fuel_expenses',
            });
        } catch (error) {
            errors += 1;
            await recordError(input.admin, {
                tenantId: input.tenantId,
                integrationId: input.integrationId,
                feed: 'fuel_expenses',
                entityKind: 'purchase',
                tevuId: id,
                label,
                message: error instanceof Error ? error.message : 'Could not post the fuel purchase.',
                amountCents: Number(purchase.total_cents ?? 0),
            });
        }
    }
    return { count, errors };
}

async function syncSettlements(input: {
    admin: Admin;
    config: QuickBooksConfig;
    accessToken: string;
    realmId: string;
    tenantId: string;
    integrationId: string;
    settings: QuickBooksSyncSettings;
    fetchImpl: typeof fetch;
}): Promise<{ count: number; errors: number }> {
    const { data: statements } = await input.admin
        .from('driver_settlements')
        .select('id, statement_number, driver_name, status, net_pay_cents, period_end')
        .eq('tenant_id', input.tenantId)
        .in('status', ['approved', 'paid']);
    let count = 0;
    let errors = 0;
    for (const statement of statements ?? []) {
        const id = String(statement.id);
        const existing = await readLink(input.admin, input.tenantId, 'bill', id);
        if (existing) {
            continue;
        }
        const label = `Settlement · ${statement.statement_number}`;
        const netPayCents = Number(statement.net_pay_cents ?? 0);
        try {
            const { data: previewItems } = await input.admin
                .from('driver_settlement_items')
                .select('amount_cents, included')
                .eq('tenant_id', input.tenantId)
                .eq('settlement_id', id);
            const lineCents = (previewItems ?? []).filter((item) => item.included !== false).map((item) => Number(item.amount_cents ?? 0));
            if (!settlementHasBillableAmount(netPayCents, lineCents)) {
                await recordError(input.admin, {
                    tenantId: input.tenantId,
                    integrationId: input.integrationId,
                    feed: 'settlements',
                    entityKind: 'bill',
                    tevuId: id,
                    label,
                    message: 'This settlement is $0.00, so Tevu did not post a QuickBooks bill.',
                    amountCents: 0,
                });
                continue;
            }
            const vendorName = String(statement.driver_name ?? 'Driver').slice(0, 100);
            let vendor = await readLink(input.admin, input.tenantId, 'vendor', vendorName.toLowerCase());
            if (!vendor) {
                const created = await qboRequest({
                    config: input.config,
                    accessToken: input.accessToken,
                    realmId: input.realmId,
                    method: 'POST',
                    path: '/vendor',
                    body: { DisplayName: vendorName },
                    fetchImpl: input.fetchImpl,
                });
                const vendorId = text(asRecord(asRecord(created)?.Vendor)?.Id);
                if (!vendorId) {
                    throw new QuickBooksApiError('QuickBooks did not return a vendor id.', 502, 'vendor_missing');
                }
                await writeLink(input.admin, input.tenantId, 'vendor', vendorName.toLowerCase(), vendorId, null);
                vendor = { qboId: vendorId, syncToken: null };
            }
            const { data: items } = await input.admin
                .from('driver_settlement_items')
                .select('description, amount_cents, kind, included')
                .eq('tenant_id', input.tenantId)
                .eq('settlement_id', id);
            const lines = (items ?? [])
                .filter((item) => item.included !== false)
                .map((item) => ({
                    Amount: Number(item.amount_cents ?? 0) / 100,
                    DetailType: 'AccountBasedExpenseLineDetail',
                    Description: String(item.description ?? item.kind ?? 'Settlement line'),
                    AccountBasedExpenseLineDetail: {
                        AccountRef: { value: input.settings.mappings.repairsExpense ?? input.settings.mappings.fuelExpense ?? input.settings.mappings.linehaulIncome },
                    },
                }))
                .filter((line) => line.Amount > 0 && line.AccountBasedExpenseLineDetail.AccountRef.value);
            if (lines.length === 0) {
                lines.push({
                    Amount: Number(statement.net_pay_cents ?? 0) / 100,
                    DetailType: 'AccountBasedExpenseLineDetail',
                    Description: `Settlement ${statement.statement_number}`,
                    AccountBasedExpenseLineDetail: {
                        AccountRef: { value: input.settings.mappings.repairsExpense ?? input.settings.mappings.fuelExpense ?? '' },
                    },
                });
            }
            const saved = await qboRequest({
                config: input.config,
                accessToken: input.accessToken,
                realmId: input.realmId,
                method: 'POST',
                path: '/bill',
                body: {
                    VendorRef: { value: vendor.qboId },
                    DocNumber: String(statement.statement_number ?? '').slice(0, 21),
                    Line: lines,
                },
                fetchImpl: input.fetchImpl,
            });
            const billId = text(asRecord(asRecord(saved)?.Bill)?.Id);
            if (!billId) {
                throw new QuickBooksApiError('QuickBooks did not return a bill id.', 502, 'bill_missing');
            }
            await writeLink(input.admin, input.tenantId, 'bill', id, billId, text(asRecord(asRecord(saved)?.Bill)?.SyncToken));
            count += 1;
            await recordHistory(input.admin, input.tenantId, {
                itemLabel: label,
                direction: 'to_quickbooks',
                result: 'synced',
                amountCents: Number(statement.net_pay_cents ?? 0),
                feed: 'settlements',
            });
        } catch (error) {
            errors += 1;
            await recordError(input.admin, {
                tenantId: input.tenantId,
                integrationId: input.integrationId,
                feed: 'settlements',
                entityKind: 'bill',
                tevuId: id,
                label,
                message: error instanceof Error ? error.message : 'Could not post the settlement.',
                amountCents: Number(statement.net_pay_cents ?? 0),
            });
        }
    }
    return { count, errors };
}

async function syncClasses(input: {
    admin: Admin;
    config: QuickBooksConfig;
    accessToken: string;
    realmId: string;
    tenantId: string;
    classTracking: boolean;
    fetchImpl: typeof fetch;
}): Promise<{ count: number; notInPlan: boolean; byTruck: Map<string, string> }> {
    if (!input.classTracking) {
        return { count: 0, notInPlan: true, byTruck: new Map() };
    }
    const { data: units } = await input.admin.from('equipment_units').select('id, unit_number').eq('tenant_id', input.tenantId);
    let count = 0;
    const byTruck = new Map<string, string>();
    for (const unit of units ?? []) {
        const tevuId = String(unit.id);
        const name = String(unit.unit_number ?? tevuId).slice(0, 100);
        const existing = await readLink(input.admin, input.tenantId, 'class', tevuId);
        if (existing) {
            byTruck.set(name, existing.qboId);
            count += 1;
            continue;
        }
        const saved = await qboRequest({
            config: input.config,
            accessToken: input.accessToken,
            realmId: input.realmId,
            method: 'POST',
            path: '/class',
            body: { Name: name },
            fetchImpl: input.fetchImpl,
        });
        const classId = text(asRecord(asRecord(saved)?.Class)?.Id);
        if (classId) {
            await writeLink(input.admin, input.tenantId, 'class', tevuId, classId, null);
            byTruck.set(name, classId);
            count += 1;
        }
    }
    return { count, notInPlan: false, byTruck };
}

async function syncFactoring(input: {
    admin: Admin;
    config: QuickBooksConfig;
    accessToken: string;
    realmId: string;
    tenantId: string;
    settings: QuickBooksSyncSettings;
    fetchImpl: typeof fetch;
}): Promise<number> {
    if (!input.settings.mappings.factoringFees) {
        return 0;
    }
    const { data: loads } = await input.admin
        .from('loads')
        .select('id, load_number, parsed_payload')
        .eq('tenant_id', input.tenantId)
        .in('status', ['delivered', 'settled']);
    let count = 0;
    for (const load of loads ?? []) {
        const payload = asRecord(load.parsed_payload) ?? {};
        const feeCents = typeof payload.factoring_fee_cents === 'number' ? payload.factoring_fee_cents : 0;
        const advanceCents = typeof payload.factoring_advance_cents === 'number' ? payload.factoring_advance_cents : 0;
        if (feeCents <= 0 && advanceCents <= 0) {
            continue;
        }
        const tevuId = `factoring:${load.id}`;
        if (await readLink(input.admin, input.tenantId, 'purchase', tevuId)) {
            continue;
        }
        if (feeCents > 0) {
            const saved = await qboRequest({
                config: input.config,
                accessToken: input.accessToken,
                realmId: input.realmId,
                method: 'POST',
                path: '/purchase',
                body: {
                    PaymentType: 'Cash',
                    AccountRef: { value: input.settings.mappings.undepositedFunds ?? input.settings.mappings.factoringFees },
                    Line: [
                        {
                            Amount: feeCents / 100,
                            DetailType: 'AccountBasedExpenseLineDetail',
                            Description: `Factoring fee · Load ${load.load_number ?? load.id}`,
                            AccountBasedExpenseLineDetail: { AccountRef: { value: input.settings.mappings.factoringFees } },
                        },
                    ],
                },
                fetchImpl: input.fetchImpl,
            });
            const qboId = text(asRecord(asRecord(saved)?.Purchase)?.Id);
            if (qboId) {
                await writeLink(input.admin, input.tenantId, 'purchase', tevuId, qboId, null);
                count += 1;
            }
        }
        if (advanceCents > 0 && input.settings.mappings.undepositedFunds) {
            const advanceId = `factoring-advance:${load.id}`;
            if (!(await readLink(input.admin, input.tenantId, 'deposit', advanceId))) {
                const saved = await qboRequest({
                    config: input.config,
                    accessToken: input.accessToken,
                    realmId: input.realmId,
                    method: 'POST',
                    path: '/deposit',
                    body: {
                        DepositToAccountRef: { value: input.settings.mappings.undepositedFunds },
                        Line: [
                            {
                                Amount: advanceCents / 100,
                                DetailType: 'DepositLineDetail',
                                Description: `Factoring advance · Load ${load.load_number ?? load.id}`,
                                DepositLineDetail: {
                                    AccountRef: { value: input.settings.mappings.linehaulIncome ?? input.settings.mappings.undepositedFunds },
                                },
                            },
                        ],
                    },
                    fetchImpl: input.fetchImpl,
                });
                const depositId = text(asRecord(asRecord(saved)?.Deposit)?.Id);
                if (depositId) {
                    await writeLink(input.admin, input.tenantId, 'deposit', advanceId, depositId, text(asRecord(asRecord(saved)?.Deposit)?.SyncToken));
                    count += 1;
                }
            }
            await recordHistory(input.admin, input.tenantId, {
                itemLabel: `Factoring advance · Load ${load.load_number ?? load.id}`,
                direction: 'to_quickbooks',
                result: 'synced',
                amountCents: advanceCents,
                feed: 'payments',
            });
        }
    }
    return count;
}

export async function runQuickBooksSync(
    tenantId: string,
    options: { scheduled?: boolean; fetchImpl?: typeof fetch } = {},
): Promise<{ records: number; feeds: Record<string, number>; skipped?: boolean }> {
    const fetchImpl = options.fetchImpl ?? fetch;
    const config = readQuickBooksConfig();
    if (!config) {
        throw new Error('QuickBooks is not configured.');
    }
    const integration = await getPublicIntegration(tenantId, 'quickbooks');
    if (!integration || (integration.status !== 'connected' && integration.status !== 'needs_reauth')) {
        throw new Error('QuickBooks is not connected.');
    }
    if (integration.status === 'needs_reauth') {
        throw new QuickBooksReauthError();
    }
    let settings = parseQuickBooksSyncSettings(await readQuickBooksSyncSettingsRaw(tenantId));
    if (options.scheduled && settings.frequency !== 'hourly') {
        return { records: 0, feeds: {}, skipped: true };
    }
    const locked = await acquireQuickBooksSyncLock(tenantId, 10 * 60 * 1000);
    if (!locked) {
        return { records: 0, feeds: {}, skipped: true };
    }

    const admin = createServiceRoleClient();
    const feeds: Record<string, number> = {};
    const feedStatus: Record<string, string> = { ...integration.feedStatus };
    const started = new Date().toISOString();
    const feedLogs: Record<string, string> = {};
    const finishedFeeds = new Set<string>();
    const finishFeed = async (feed: string, status: 'success' | 'error' | 'not_in_plan', records: number, error?: string) => {
        await writeSyncLog({
            tenantId,
            integrationId: integration.id,
            provider: 'quickbooks',
            feed,
            status,
            recordsUpserted: records,
            error: error ?? null,
            startedAt: started,
            finishedAt: new Date().toISOString(),
            id: feedLogs[feed],
        });
        finishedFeeds.add(feed);
    };
    try {
        for (const feed of ['accounts', 'customers_invoices', 'payments', 'fuel_expenses', 'settlements', 'documents'] as const) {
            feedLogs[feed] = await writeSyncLog({
                tenantId,
                integrationId: integration.id,
                provider: 'quickbooks',
                feed,
                status: 'running',
                startedAt: started,
            });
        }
        const accessToken = await getValidQuickBooksAccessToken(tenantId, fetchImpl);
        const secret = await getSecretIntegration(tenantId, 'quickbooks');
        const realmId = secret?.externalCompanyId;
        if (!realmId) {
            throw new Error('QuickBooks company id is missing.');
        }
        const company = await fetchQuickBooksCompany(config, accessToken, realmId, fetchImpl);
        settings = { ...settings, companyPlan: company.plan, classTracking: company.classTracking };

        const accounts = await syncAccounts({ admin, config, accessToken, realmId, tenantId, settings, fetchImpl });
        settings = accounts.settings;
        feeds.accounts = accounts.count;
        feedStatus.accounts = 'ok';
        await finishFeed('accounts', 'success', accounts.count);

        let classByTruck = new Map<string, string>();
        if (settings.tagTruckClass) {
            const classes = await syncClasses({
                admin,
                config,
                accessToken,
                realmId,
                tenantId,
                classTracking: company.classTracking,
                fetchImpl,
            });
            classByTruck = classes.byTruck;
            feeds.classes = classes.count;
            feedStatus.classes = classes.notInPlan ? 'not_in_plan' : 'ok';
            if (classes.notInPlan) {
                await writeSyncLog({
                    tenantId,
                    integrationId: integration.id,
                    provider: 'quickbooks',
                    feed: 'classes',
                    status: 'not_in_plan',
                    error: 'Not included in your QuickBooks plan',
                    startedAt: new Date().toISOString(),
                    finishedAt: new Date().toISOString(),
                });
            }
        }

        if (settings.createInvoiceOnDelivered) {
            const invoices = await syncInvoices({
                admin,
                config,
                accessToken,
                realmId,
                tenantId,
                integrationId: integration.id,
                settings,
                classByTruck,
                fetchImpl,
            });
            feeds.customers_invoices = invoices.invoices;
            feeds.documents = invoices.documents;
            feedStatus.customers_invoices = invoices.errors > 0 ? 'error' : 'ok';
            feedStatus.documents = invoices.documentErrors > 0 ? 'error' : 'ok';
            await finishFeed('customers_invoices', invoices.errors > 0 ? 'error' : 'success', invoices.invoices);
            await finishFeed('documents', invoices.documentErrors > 0 ? 'error' : 'success', invoices.documents);
        } else {
            feeds.customers_invoices = 0;
            feedStatus.customers_invoices = 'ok';
            await finishFeed('customers_invoices', 'success', 0);
            if (!settings.attachPod) {
                feeds.documents = 0;
                feedStatus.documents = 'ok';
                await finishFeed('documents', 'success', 0);
            }
        }

        if (settings.attachPod && !settings.createInvoiceOnDelivered) {
            feeds.documents = 0;
            feedStatus.documents = 'ok';
            await finishFeed('documents', 'success', 0);
        }

        if (settings.pullPaymentStatus) {
            const cursors = await readQuickBooksSyncCursors(tenantId);
            const changedSince = cursors.cdc ?? new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
            const payments = await pullPayments({ admin, config, accessToken, realmId, tenantId, changedSince, fetchImpl });
            feeds.payments = payments;
            feedStatus.payments = 'ok';
            cursors.cdc = new Date().toISOString();
            await saveQuickBooksSyncCursors(tenantId, cursors);
            await finishFeed('payments', 'success', payments);
        } else {
            feeds.payments = 0;
            feedStatus.payments = 'ok';
            await finishFeed('payments', 'success', 0);
        }

        if (settings.postFuelExpenses) {
            const fuel = await syncFuel({
                admin,
                config,
                accessToken,
                realmId,
                tenantId,
                integrationId: integration.id,
                settings,
                fetchImpl,
            });
            feeds.fuel_expenses = fuel.count;
            feedStatus.fuel_expenses = fuel.errors > 0 ? 'error' : settings.mappings.fuelExpense ? 'ok' : 'error';
            await finishFeed('fuel_expenses', feedStatus.fuel_expenses === 'error' ? 'error' : 'success', fuel.count);
        } else {
            feeds.fuel_expenses = 0;
            feedStatus.fuel_expenses = 'ok';
            await finishFeed('fuel_expenses', 'success', 0);
        }

        if (settings.postSettlements) {
            const settlements = await syncSettlements({
                admin,
                config,
                accessToken,
                realmId,
                tenantId,
                integrationId: integration.id,
                settings,
                fetchImpl,
            });
            feeds.settlements = settlements.count;
            feedStatus.settlements = settlements.errors > 0 ? 'error' : 'ok';
            await finishFeed('settlements', settlements.errors > 0 ? 'error' : 'success', settlements.count);
        } else {
            feeds.settlements = 0;
            feedStatus.settlements = 'ok';
            await finishFeed('settlements', 'success', 0);
        }

        if (settings.postFactoring) {
            feeds.factoring = await syncFactoring({ admin, config, accessToken, realmId, tenantId, settings, fetchImpl });
        }

        await saveQuickBooksSyncSettings(tenantId, settings);
        await saveQuickBooksFeedStatus(tenantId, feedStatus);
        const finished = new Date().toISOString();
        await markQuickBooksSynced(tenantId, finished);
        const records = Object.values(feeds).reduce((sum, value) => sum + value, 0);
        return { records, feeds };
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not sync QuickBooks.';
        for (const feed of Object.keys(feedLogs)) {
            if (!finishedFeeds.has(feed)) {
                feedStatus[feed] = 'error';
                await finishFeed(feed, 'error', feeds[feed] ?? 0, message).catch(() => undefined);
            }
        }
        await saveQuickBooksFeedStatus(tenantId, feedStatus).catch(() => undefined);
        throw error;
    } finally {
        await releaseQuickBooksSyncLock(tenantId);
    }
}

export async function runScheduledQuickBooksSync(fetchImpl: typeof fetch = fetch): Promise<{ tenants: number; records: number }> {
    const admin = createServiceRoleClient();
    const { data } = await admin.from('tenant_integrations').select('tenant_id, sync_settings, status').eq('provider', 'quickbooks').eq('status', 'connected');
    let tenants = 0;
    let records = 0;
    for (const row of data ?? []) {
        const settings = parseQuickBooksSyncSettings(row.sync_settings);
        if (settings.frequency !== 'hourly') {
            continue;
        }
        try {
            const result = await runQuickBooksSync(String(row.tenant_id), { scheduled: true, fetchImpl });
            tenants += 1;
            records += result.records;
        } catch {
            // Keep going so one company cannot block the rest of the hourly run.
        }
    }
    return { tenants, records };
}

export async function retryQuickBooksError(tenantId: string, errorId: string, fetchImpl: typeof fetch = fetch): Promise<void> {
    const admin = createServiceRoleClient();
    const { data } = await admin
        .from('quickbooks_sync_errors')
        .select('id, status')
        .eq('tenant_id', tenantId)
        .eq('id', errorId)
        .maybeSingle();
    if (!data || data.status !== 'open') {
        throw new Error('That review is no longer open.');
    }
    await admin.from('quickbooks_sync_errors').update({ status: 'retried' }).eq('id', errorId).eq('tenant_id', tenantId);
    await runQuickBooksSync(tenantId, { fetchImpl });
}

export async function markQuickBooksErrorSynced(tenantId: string, errorId: string): Promise<void> {
    const admin = createServiceRoleClient();
    const { error } = await admin
        .from('quickbooks_sync_errors')
        .update({ status: 'marked_synced' })
        .eq('tenant_id', tenantId)
        .eq('id', errorId)
        .eq('status', 'open');
    if (error) {
        throw error;
    }
}

export async function applyQuickBooksWebhookPayment(tenantId: string, fetchImpl: typeof fetch = fetch): Promise<void> {
    await runQuickBooksSync(tenantId, { fetchImpl });
}
