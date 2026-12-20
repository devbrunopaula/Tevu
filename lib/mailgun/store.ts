import type { LoadFinancialCents } from '@/lib/mailgun/dedupe';
import type { SupabaseClient } from '@supabase/supabase-js';

export type InboundEmailEventStatus =
    | 'processed'
    | 'ignored_unknown_recipient'
    | 'ignored_no_pdf'
    | 'failed'
    | 'ignored_duplicate'
    | 'updated_revision';

export type InboundEmailEventRow = {
    id: string;
    tenant_id: string | null;
    mailgun_signature_token: string;
    message_id: string | null;
    recipient: string;
    sender: string | null;
    subject: string | null;
    attachment_count: number;
    status: InboundEmailEventStatus;
    load_id: string | null;
    error_message: string | null;
    pdf_sha256: string | null;
};

export type TenantInboundAddressRow = {
    tenant_id: string;
    token: string;
    purpose: string;
    active: boolean;
};

export type ExistingLoadForDedupe = {
    id: string;
    load_number: string | null;
} & LoadFinancialCents;

export type InboundMailgunStore = {
    findEventBySignatureToken(token: string): Promise<InboundEmailEventRow | null>;
    insertEvent(row: Omit<InboundEmailEventRow, 'id'>): Promise<InboundEmailEventRow>;
    findActiveTenantByToken(token: string): Promise<TenantInboundAddressRow | null>;
    findLoadIdByPdfHash(tenantId: string, pdfSha256: string): Promise<string | null>;
    findLatestLoadByFreightBill(tenantId: string, freightBill: string): Promise<ExistingLoadForDedupe | null>;
    insertLoad(input: {
        tenantId: string;
        load: Record<string, unknown>;
        document: { storage_path: string; file_name: string; file_size_bytes: number };
    }): Promise<string>;
    updateLoadFinancials(input: {
        tenantId: string;
        loadId: string;
        load: Record<string, unknown>;
    }): Promise<void>;
    attachLoadDocument(input: {
        tenantId: string;
        loadId: string;
        document: { storage_path: string; file_name: string; file_size_bytes: number };
    }): Promise<void>;
    listNotifyMembers(tenantId: string): Promise<Array<{ userId: string; role: string }>>;
};

function freightBillKey(value: string): string {
    return value.trim().toLowerCase();
}

export function createInboundMailgunStore(client: SupabaseClient): InboundMailgunStore {
    return {
        async findEventBySignatureToken(token) {
            const { data, error } = await client.from('inbound_email_events').select('*').eq('mailgun_signature_token', token).maybeSingle();
            if (error || !data) {
                return null;
            }
            return data as InboundEmailEventRow;
        },
        async insertEvent(row) {
            const { data, error } = await client.from('inbound_email_events').insert(row).select('*').single();
            if (error || !data) {
                throw new Error('Could not record inbound email event.');
            }
            return data as InboundEmailEventRow;
        },
        async findActiveTenantByToken(token) {
            const { data, error } = await client
                .from('tenant_inbound_addresses')
                .select('tenant_id, token, purpose, active')
                .eq('token', token)
                .eq('purpose', 'rate_confirmations')
                .eq('active', true)
                .maybeSingle();
            if (error || !data) {
                return null;
            }
            return data as TenantInboundAddressRow;
        },
        async findLoadIdByPdfHash(tenantId, pdfSha256) {
            const { data, error } = await client
                .from('inbound_email_events')
                .select('load_id')
                .eq('tenant_id', tenantId)
                .eq('pdf_sha256', pdfSha256)
                .not('load_id', 'is', null)
                .order('created_at', { ascending: false })
                .limit(10);
            if (error || !data?.length) {
                return null;
            }
            for (const row of data as Array<{ load_id: string | null }>) {
                if (!row.load_id) {
                    continue;
                }
                const { data: load } = await client.from('loads').select('id').eq('id', row.load_id).eq('tenant_id', tenantId).maybeSingle();
                if (load?.id) {
                    return load.id as string;
                }
            }
            return null;
        },
        async findLatestLoadByFreightBill(tenantId, freightBill) {
            const key = freightBillKey(freightBill);
            if (!key) {
                return null;
            }
            const { data, error } = await client
                .from('loads')
                .select('id, load_number, linehaul_cents, fsc_cents, accessorials_cents, created_at')
                .eq('tenant_id', tenantId)
                .order('created_at', { ascending: false })
                .limit(100);
            if (error || !data?.length) {
                return null;
            }
            const match = (data as ExistingLoadForDedupe[]).find((row) => row.load_number && freightBillKey(row.load_number) === key);
            return match ?? null;
        },
        async insertLoad(input) {
            const load = input.load;
            const { data: loadRow, error: loadError } = await client
                .from('loads')
                .insert({
                    tenant_id: input.tenantId,
                    created_by: null,
                    load_number: load.load_number,
                    status: 'booked',
                    origin_city: load.origin_city,
                    origin_state: load.origin_state,
                    destination_city: load.destination_city,
                    destination_state: load.destination_state,
                    pickup_date: load.pickup_date,
                    delivery_date: load.delivery_date,
                    pickup_at: load.pickup_at,
                    delivery_at: load.delivery_at,
                    broker_or_agent: load.broker_or_agent,
                    agent_code: load.agent_code,
                    loaded_miles: load.loaded_miles,
                    linehaul_cents: load.linehaul_cents,
                    fsc_cents: load.fsc_cents,
                    accessorials_cents: load.accessorials_cents,
                    bco_share_percent: load.bco_share_percent,
                    raw_extracted_text: load.raw_extracted_text,
                    parsed_payload: load.parsed_payload,
                })
                .select('id')
                .single();
            if (loadError || !loadRow) {
                throw new Error('Could not save inbound load.');
            }
            const loadId = (loadRow as { id: string }).id;
            const { error: documentError } = await client.from('load_documents').insert({
                tenant_id: input.tenantId,
                load_id: loadId,
                doc_type: 'rate_confirmation',
                storage_path: input.document.storage_path,
                file_name: input.document.file_name,
                mime_type: 'application/pdf',
                file_size_bytes: input.document.file_size_bytes,
                uploaded_by: null,
            });
            if (documentError) {
                await client.from('loads').delete().eq('id', loadId);
                throw new Error('Could not attach inbound rate confirmation.');
            }
            return loadId;
        },
        async updateLoadFinancials(input) {
            const load = input.load;
            const { error } = await client
                .from('loads')
                .update({
                    linehaul_cents: load.linehaul_cents,
                    fsc_cents: load.fsc_cents,
                    accessorials_cents: load.accessorials_cents,
                    bco_share_percent: load.bco_share_percent,
                    raw_extracted_text: load.raw_extracted_text,
                    parsed_payload: load.parsed_payload,
                })
                .eq('id', input.loadId)
                .eq('tenant_id', input.tenantId);
            if (error) {
                throw new Error('Could not update load from revised rate confirmation.');
            }
        },
        async attachLoadDocument(input) {
            const { error } = await client.from('load_documents').insert({
                tenant_id: input.tenantId,
                load_id: input.loadId,
                doc_type: 'rate_confirmation',
                storage_path: input.document.storage_path,
                file_name: input.document.file_name,
                mime_type: 'application/pdf',
                file_size_bytes: input.document.file_size_bytes,
                uploaded_by: null,
            });
            if (error) {
                throw new Error('Could not attach revised rate confirmation.');
            }
        },
        async listNotifyMembers(tenantId) {
            const { data, error } = await client.from('tenant_memberships').select('user_id, role').eq('tenant_id', tenantId).eq('status', 'active');
            if (error || !data) {
                return [];
            }
            return (data as Array<{ user_id: string; role: string }>).map((row) => ({
                userId: row.user_id,
                role: row.role,
            }));
        },
    };
}