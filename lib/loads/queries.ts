import { DEFAULT_WEEK_DEFINITION, weekDefinitionFromRow, type WeekDefinition } from '@/lib/account/week-definition';
import type { AppRole } from '@/lib/auth/access';
import type { DispatchLoad, LoadDocumentSummary } from '@/lib/loads/dispatch';
import { canViewLoadFinancials } from '@/lib/loads/detail';
import { deadheadMilesFromPayload } from '@/lib/loads/reports';
import { searchExtrasFromPayload } from '@/lib/loads/search';
import type { ParsedStop } from '@/lib/ratecon-parser';
import { createClient } from '@/lib/supabase/server';

export async function getLoadParsedPayload(loadId: string, tenantId: string | null): Promise<unknown | null> {
    try {
        const supabase = createClient();
        let query = supabase.from('loads').select('parsed_payload, tenant_id').eq('id', loadId);
        if (tenantId) {
            query = query.eq('tenant_id', tenantId);
        }
        const { data, error } = await query.maybeSingle();
        if (error || !data) {
            return null;
        }
        return (data as { parsed_payload?: unknown }).parsed_payload ?? null;
    } catch {
        return null;
    }
}

const LOAD_BASE_COLUMNS = [
    'id',
    'tenant_id',
    'load_number',
    'status',
    'agent_code',
    'driver_name',
    'dispatch_status',
    'origin_city',
    'origin_state',
    'destination_city',
    'destination_state',
    'pickup_date',
    'delivery_date',
    'pickup_at',
    'delivery_at',
    'picked_up_at',
    'delivered_at',
    'loaded_miles',
    'deadhead_miles',
    'hazmat',
    'broker_or_agent',
    'parsed_payload',
    'created_at',
    'updated_at',
    'load_documents(id, doc_type, file_name, created_at)',
];

const LOAD_MONEY_COLUMNS = ['linehaul_cents', 'fsc_cents', 'accessorials_cents', 'bco_share_percent', 'bco_gross_cents', 'rpm'];

const LOAD_COLUMNS = [...LOAD_BASE_COLUMNS, ...LOAD_MONEY_COLUMNS].join(', ');

const LOAD_OPERATIONAL_COLUMNS = LOAD_BASE_COLUMNS.join(', ');

const LOAD_BILLING_COLUMNS = ['payment_due', 'invoice_amount_cents', 'amount_received_cents'].join(', ');

function missingBillingColumn(message: string | undefined): boolean {
    if (!message) {
        return false;
    }
    return /payment_due|invoice_amount_cents|amount_received_cents|schema cache/i.test(message);
}

function missingCreateLoadColumn(message: string | undefined): boolean {
    if (!message) {
        return false;
    }
    return /deadhead_miles|hazmat|schema cache/i.test(message);
}

const UNAVAILABLE = 'Saved loads are not available yet. Apply the latest migration to this dev database.';

type DocumentRow = { id: string; doc_type: string; file_name: string; created_at?: string | null };

type LoadRow = {
    id: string;
    load_number: string | null;
    status: string;
    agent_code: string | null;
    driver_name: string | null;
    dispatch_status: string | null;
    origin_city: string | null;
    origin_state: string | null;
    destination_city: string | null;
    destination_state: string | null;
    pickup_date: string | null;
    delivery_date: string | null;
    tenant_id?: string | null;
    pickup_at: string | null;
    delivery_at: string | null;
    picked_up_at?: string | null;
    delivered_at?: string | null;
    loaded_miles: number | string | null;
    deadhead_miles?: number | string | null;
    hazmat?: boolean | null;
    linehaul_cents: number | string | null;
    fsc_cents: number | string | null;
    accessorials_cents: number | string | null;
    bco_share_percent: number | string | null;
    bco_gross_cents: number | string | null;
    rpm: number | string | null;
    broker_or_agent: string | null;
    parsed_payload: unknown;
    created_at: string | null;
    updated_at: string | null;
    payment_due?: string | null;
    invoice_amount_cents?: number | string | null;
    amount_received_cents?: number | string | null;
    load_documents: DocumentRow[] | null;
};

export async function getTenantWeekDefinition(tenantId: string): Promise<WeekDefinition> {
    try {
        const supabase = createClient();
        const { data, error } = await supabase
            .from('tenant_truck_setup')
            .select('week_start_day')
            .eq('tenant_id', tenantId)
            .maybeSingle();
        if (error) {
            return DEFAULT_WEEK_DEFINITION;
        }
        return weekDefinitionFromRow((data as Record<string, unknown> | null) ?? null);
    } catch {
        return DEFAULT_WEEK_DEFINITION;
    }
}

async function selectLoads(
    filter: { column: 'tenant_id' | 'id'; value: string },
    single: boolean,
    options?: { columns?: string; tenantId?: string | null; includeDrafts?: boolean },
) {
    const columns = options?.columns ?? `${LOAD_COLUMNS}, ${LOAD_BILLING_COLUMNS}`;
    const supabase = createClient();
    const run = (select: string) => {
        let query = supabase.from('loads').select(select).eq(filter.column, filter.value);
        if (options?.tenantId) {
            query = query.eq('tenant_id', options.tenantId);
        }
        if (filter.column === 'tenant_id') {
            if (options?.includeDrafts) {
                query = query.eq('status', 'draft').order('updated_at', { ascending: false }).limit(50);
            } else {
                query = query.neq('status', 'draft').order('delivery_date', { ascending: false }).limit(500);
            }
        }
        return single ? query.maybeSingle() : query;
    };
    const first = await run(columns);
    if (first.error && missingCreateLoadColumn(first.error.message) && /deadhead_miles|hazmat/i.test(first.error.message)) {
        const stripped = columns.replace(/, deadhead_miles|, hazmat/g, '');
        const retry = await run(stripped);
        if (!retry.error || !columns.includes('payment_due') || !missingBillingColumn(retry.error.message)) {
            return retry;
        }
    }
    if (!first.error || !columns.includes('payment_due') || !missingBillingColumn(first.error.message)) {
        return first;
    }
    const fallback = columns.replace(`, ${LOAD_BILLING_COLUMNS}`, '');
    return run(fallback);
}

export async function listTenantLoads(tenantId: string): Promise<{ loads: DispatchLoad[]; error: string | null }> {
    try {
        const { data, error } = await selectLoads({ column: 'tenant_id', value: tenantId }, false);
        if (error) {
            return { loads: [], error: UNAVAILABLE };
        }
        return { loads: ((data as unknown as LoadRow[] | null) ?? []).map((row) => mapLoad(row)), error: null };
    } catch {
        return { loads: [], error: UNAVAILABLE };
    }
}

export async function listTenantDraftLoads(tenantId: string): Promise<{ loads: DispatchLoad[]; error: string | null }> {
    try {
        const { data, error } = await selectLoads({ column: 'tenant_id', value: tenantId }, false, { includeDrafts: true });
        if (error) {
            return { loads: [], error: UNAVAILABLE };
        }
        return { loads: ((data as unknown as LoadRow[] | null) ?? []).map((row) => mapLoad(row)), error: null };
    } catch {
        return { loads: [], error: UNAVAILABLE };
    }
}

export async function getTenantLoad(
    loadId: string,
    scope: { role: AppRole; tenantId: string | null },
): Promise<{ load: DispatchLoad | null; tenantId: string | null; error: string | null }> {
    const empty = { load: null, tenantId: null, error: null as string | null };
    try {
        if (scope.role !== 'platform_super_admin' && !scope.tenantId) {
            return empty;
        }
        const financials = canViewLoadFinancials(scope.role);
        const columns = financials ? `${LOAD_COLUMNS}, ${LOAD_BILLING_COLUMNS}` : LOAD_OPERATIONAL_COLUMNS;
        const { data, error } = await selectLoads({ column: 'id', value: loadId }, true, {
            columns,
            tenantId: scope.role === 'platform_super_admin' ? null : scope.tenantId,
        });
        if (error) {
            return { load: null, tenantId: null, error: UNAVAILABLE };
        }
        if (!data) {
            return empty;
        }
        const row = data as unknown as LoadRow;
        const load = mapLoad(row, financials);
        return { load, tenantId: row.tenant_id ?? scope.tenantId, error: null };
    } catch {
        return { load: null, tenantId: null, error: UNAVAILABLE };
    }
}

function mapLoad(row: LoadRow, includeFinancials = true): DispatchLoad {
    const documents = (row.load_documents ?? [])
        .filter((document) => includeFinancials || document.doc_type !== 'rate_confirmation')
        .map(mapDocument);
    const rateConfirmation = documents.find((document) => document.docType === 'rate_confirmation') ?? null;
    const parsedStops = readStops(row.parsed_payload);
    const searchExtras = searchExtrasFromPayload(row.parsed_payload);
    return {
        id: row.id,
        loadNumber: row.load_number,
        ...searchExtras,
        status: row.status,
        agentCode: row.agent_code,
        driverName: row.driver_name,
        dispatchStatus: row.dispatch_status || 'not_sent',
        originCity: row.origin_city,
        originState: row.origin_state,
        destinationCity: row.destination_city,
        destinationState: row.destination_state,
        pickupDate: row.pickup_date,
        deliveryDate: row.delivery_date,
        pickupAt: row.pickup_at,
        deliveryAt: row.delivery_at,
        pickedUpAt: row.picked_up_at ?? null,
        deliveredAt: row.delivered_at ?? null,
        loadedMiles: asNumber(row.loaded_miles),
        deadheadMiles: asNumber(row.deadhead_miles ?? null) ?? deadheadMilesFromPayload(row.parsed_payload, asNumber(row.loaded_miles)),
        hazmat: row.hazmat === true,
        linehaulCents: includeFinancials ? asNumber(row.linehaul_cents) : null,
        fscCents: includeFinancials ? asNumber(row.fsc_cents) : null,
        accessorialsCents: includeFinancials ? asNumber(row.accessorials_cents) : null,
        bcoSharePercent: includeFinancials ? asNumber(row.bco_share_percent) : null,
        bcoGrossCents: includeFinancials ? asNumber(row.bco_gross_cents) : null,
        rpm: includeFinancials ? asNumber(row.rpm) : null,
        brokerOrAgent: row.broker_or_agent,
        stopCount: readStopCount(row.parsed_payload) ?? (parsedStops.length > 0 ? parsedStops.length : null),
        stops: parsedStops,
        hasPod: documents.some((document) => document.docType === 'pod'),
        rateConfirmationId: rateConfirmation?.id ?? null,
        documents,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        paymentDue: includeFinancials ? (row.payment_due ?? null) : null,
        invoiceAmountCents: includeFinancials ? asNumber(row.invoice_amount_cents ?? null) : null,
        amountReceivedCents: includeFinancials ? asNumber(row.amount_received_cents ?? null) : null,
    };
}

function mapDocument(row: DocumentRow): LoadDocumentSummary {
    return { id: row.id, docType: row.doc_type, fileName: row.file_name, createdAt: row.created_at ?? null };
}

function asNumber(value: number | string | null): number | null {
    if (value == null) {
        return null;
    }
    const number = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(number) ? number : null;
}

function readStopCount(payload: unknown): number | null {
    const fields = payloadFields(payload);
    const value = fields?.stopCount;
    if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 50) {
        return value;
    }
    return null;
}

function readStops(payload: unknown): ParsedStop[] {
    const fields = payloadFields(payload);
    if (!Array.isArray(fields?.stops)) {
        return [];
    }
    const stops: ParsedStop[] = [];
    for (const entry of fields.stops) {
        if (!entry || typeof entry !== 'object') {
            continue;
        }
        const stop = entry as Record<string, unknown>;
        if (stop.kind !== 'pickup' && stop.kind !== 'drop') {
            continue;
        }
        stops.push({
            kind: stop.kind,
            city: asText(stop.city, 80),
            state: asState(stop.state),
            date: asDate(stop.date),
            time: asTime(stop.time),
        });
    }
    return stops;
}

function payloadFields(payload: unknown): { stopCount?: unknown; stops?: unknown } | null {
    if (!payload || typeof payload !== 'object') {
        return null;
    }
    const fields = (payload as { fields?: unknown }).fields;
    if (!fields || typeof fields !== 'object') {
        return null;
    }
    return fields as { stopCount?: unknown; stops?: unknown };
}

function asText(value: unknown, max: number): string | null {
    if (typeof value !== 'string') {
        return null;
    }
    const cleaned = value.replace(/\s+/g, ' ').trim();
    return cleaned ? cleaned.slice(0, max) : null;
}

function asState(value: unknown): string | null {
    if (typeof value !== 'string' || !/^[A-Za-z]{2}$/.test(value)) {
        return null;
    }
    return value.toUpperCase();
}

function asDate(value: unknown): string | null {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

function asTime(value: unknown): string | null {
    return typeof value === 'string' && /^\d{2}:\d{2}$/.test(value) ? value : null;
}
