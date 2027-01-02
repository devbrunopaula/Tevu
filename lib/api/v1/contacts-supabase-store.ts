import type { ContactsApiRecord, ContactsApiStore } from '@/lib/api/v1/contacts-store';
import { createContactsRepository } from '@/lib/contacts/repository';
import type { SupabaseClient } from '@supabase/supabase-js';

const COLUMNS = 'id, full_name, company, email, phone, street_address, location, contact_type, created_at, updated_at';

type ContactRow = {
    id: string;
    full_name: string;
    company: string | null;
    email: string | null;
    phone: string | null;
    street_address: string | null;
    location: string | null;
    contact_type: string | null;
    created_at: string;
    updated_at: string;
};

function mapRow(row: ContactRow): ContactsApiRecord {
    return {
        id: row.id,
        fullName: row.full_name,
        company: row.company,
        email: row.email,
        phone: row.phone,
        streetAddress: row.street_address,
        location: row.location,
        contactType: row.contact_type,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    };
}

export class SupabaseContactsStore implements ContactsApiStore {
    constructor(private readonly client: SupabaseClient) {}

    async getContact(tenantId: string, id: string): Promise<ContactsApiRecord | null> {
        const { data, error } = await this.client.from('contacts').select(COLUMNS).eq('tenant_id', tenantId).eq('id', id).maybeSingle();
        if (error || !data) {
            return null;
        }
        return mapRow(data as ContactRow);
    }

    async deleteContact(tenantId: string, id: string): Promise<ContactsApiRecord | null> {
        const existing = await this.getContact(tenantId, id);
        if (!existing) {
            return null;
        }
        const removed = await createContactsRepository(tenantId, this.client).remove(id);
        return removed ? existing : null;
    }
}