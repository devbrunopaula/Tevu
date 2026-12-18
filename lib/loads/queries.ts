import { createClient } from '@/lib/supabase/server';

export type LoadListItem = {
    id: string;
    loadNumber: string | null;
    status: string;
    originCity: string | null;
    originState: string | null;
    destinationCity: string | null;
    destinationState: string | null;
    pickupDate: string | null;
    bcoGrossCents: number | null;
    rpm: number | null;
    documentId: string | null;
};

type LoadRow = {
    id: string;
    load_number: string | null;
    status: string;
    origin_city: string | null;
    origin_state: string | null;
    destination_city: string | null;
    destination_state: string | null;
    pickup_date: string | null;
    bco_gross_cents: number | string | null;
    rpm: number | string | null;
    load_documents: { id: string; doc_type: string }[] | null;
};

export async function listTenantLoads(tenantId: string): Promise<{ loads: LoadListItem[]; error: string | null }> {
    try {
        const supabase = createClient();
        const { data, error } = await supabase
            .from('loads')
            .select('id, load_number, status, origin_city, origin_state, destination_city, destination_state, pickup_date, bco_gross_cents, rpm, load_documents(id, doc_type)')
            .eq('tenant_id', tenantId)
            .order('created_at', { ascending: false })
            .limit(50);

        if (error) {
            return { loads: [], error: 'Saved loads are not available yet. Apply the latest migration to this dev database.' };
        }

        const loads = ((data as LoadRow[] | null) ?? []).map((row) => {
            const document = (row.load_documents ?? []).find((item) => item.doc_type === 'rate_confirmation') ?? row.load_documents?.[0] ?? null;
            return {
                id: row.id,
                loadNumber: row.load_number,
                status: row.status,
                originCity: row.origin_city,
                originState: row.origin_state,
                destinationCity: row.destination_city,
                destinationState: row.destination_state,
                pickupDate: row.pickup_date,
                bcoGrossCents: asNumber(row.bco_gross_cents),
                rpm: asNumber(row.rpm),
                documentId: document?.id ?? null,
            };
        });
        return { loads, error: null };
    } catch {
        return { loads: [], error: 'Saved loads are not available yet. Apply the latest migration to this dev database.' };
    }
}

function asNumber(value: number | string | null): number | null {
    if (value == null) {
        return null;
    }
    const number = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(number) ? number : null;
}
