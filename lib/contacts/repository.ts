import { ContactDataError, type ContactsStore } from '@/lib/contacts/handlers';
import {
    formatLane,
    isContactChannel,
    isContactType,
    memberRoleLabel,
    summarizeLinkedLoads,
    type ContactBundle,
    type ContactChannel,
    type ContactConversation,
    type ContactNote,
    type ContactRecord,
    type ContactType,
    type ContactWrite,
    type ConversationWrite,
    type LinkableLoad,
    type LinkedLoad,
    type NoteWrite,
} from '@/lib/contacts/schema';
import { deleteContactAttachments } from '@/lib/contacts/storage';
import { createClient } from '@/lib/supabase/server';
import type { SupabaseClient } from '@supabase/supabase-js';

type QueryError = { message?: string; code?: string } | null;

type MemberRow = { user_id: string; full_name: string | null; role: string };

type ContactRow = {
    id: string;
    full_name: string;
    company: string | null;
    role: string | null;
    contact_type: string | null;
    email: string | null;
    phone: string | null;
    street_address: string | null;
    location: string | null;
    customer_since: string | null;
    created_at: string;
    updated_at: string;
};

type NoteRow = { id: string; body: string; created_at: string; created_by: string | null };
type ConversationRow = {
    id: string;
    channel: string;
    subject: string;
    summary: string | null;
    occurred_at: string;
    created_by: string | null;
};
type LinkRow = { id: string; load_id: string };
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
};

const CONTACT_COLUMNS = 'id, full_name, company, role, contact_type, email, phone, street_address, location, customer_since, created_at, updated_at';
const LOAD_COLUMNS = 'id, load_number, status, origin_city, origin_state, destination_city, destination_state, pickup_date, bco_gross_cents';

export function createContactsRepository(tenantId: string, supabaseClient?: SupabaseClient): ContactsStore {
    const supabase = supabaseClient ?? createClient();

    return {
        async list() {
            const { data, error } = await supabase.from('contacts').select(CONTACT_COLUMNS).eq('tenant_id', tenantId).order('full_name', { ascending: true });
            if (error) {
                fail(error, 'Could not load contacts.');
            }
            return ((data ?? []) as ContactRow[]).map(mapContact);
        },

        async create(input, userId) {
            const { data, error } = await supabase.from('contacts').insert(toContactRow(tenantId, input, userId)).select(CONTACT_COLUMNS).single();
            if (error || !data) {
                fail(error, 'Could not save the contact.');
            }
            return mapContact(data as ContactRow);
        },

        async get(id) {
            return loadBundle(supabase, tenantId, id);
        },

        async update(id, input) {
            const { data, error } = await supabase.from('contacts').update(toContactPatch(input)).eq('tenant_id', tenantId).eq('id', id).select(CONTACT_COLUMNS).maybeSingle();
            if (error) {
                fail(error, 'Could not update the contact.');
            }
            return data ? mapContact(data as ContactRow) : null;
        },

        async remove(id) {
            const existing = await supabase
                .from('contacts')
                .select('id, full_name, street_address, location')
                .eq('tenant_id', tenantId)
                .eq('id', id)
                .maybeSingle();
            if (existing.error) {
                fail(existing.error, 'Could not delete the contact.');
            }
            if (!existing.data) {
                return false;
            }
            const row = existing.data as { id: string; full_name: string; street_address: string | null; location: string | null };
            const snapshot = await supabase
                .from('loads')
                .update({
                    linked_contact_full_name: row.full_name,
                    linked_contact_street_address: row.street_address,
                    linked_contact_location: row.location,
                })
                .eq('tenant_id', tenantId)
                .eq('contact_id', id);
            if (snapshot.error) {
                fail(snapshot.error, 'Could not delete the contact.');
            }
            await deleteContactAttachments(supabase, tenantId, id);
            const { data, error } = await supabase.from('contacts').delete().eq('tenant_id', tenantId).eq('id', id).select('id');
            if (error) {
                fail(error, 'Could not delete the contact.');
            }
            return ((data ?? []) as { id: string }[]).length > 0;
        },

        async addNote(contactId, input, userId) {
            if (!(await contactExists(supabase, tenantId, contactId))) {
                return null;
            }
            const { data, error } = await supabase
                .from('contact_notes')
                .insert({ tenant_id: tenantId, contact_id: contactId, body: input.body, created_by: userId })
                .select('id, body, created_at, created_by')
                .single();
            if (error || !data) {
                fail(error, 'Could not save the note.');
            }
            const members = await loadMembers(supabase, tenantId);
            return mapNote(data as NoteRow, members);
        },

        async deleteNote(contactId, noteId) {
            const { data, error } = await supabase.from('contact_notes').delete().eq('tenant_id', tenantId).eq('contact_id', contactId).eq('id', noteId).select('id');
            if (error) {
                fail(error, 'Could not delete the note.');
            }
            return ((data ?? []) as { id: string }[]).length > 0;
        },

        async addConversation(contactId, input, userId) {
            if (!(await contactExists(supabase, tenantId, contactId))) {
                return null;
            }
            const { data, error } = await supabase
                .from('contact_conversations')
                .insert({
                    tenant_id: tenantId,
                    contact_id: contactId,
                    channel: input.channel,
                    subject: input.subject,
                    summary: input.summary,
                    occurred_at: input.occurredAt ?? new Date().toISOString(),
                    created_by: userId,
                })
                .select('id, channel, subject, summary, occurred_at, created_by')
                .single();
            if (error || !data) {
                fail(error, 'Could not save the conversation.');
            }
            const members = await loadMembers(supabase, tenantId);
            return mapConversation(data as ConversationRow, members);
        },

        async linkLoad(contactId, loadId) {
            if (!(await contactExists(supabase, tenantId, contactId))) {
                return null;
            }
            const { data: load, error: loadError } = await supabase.from('loads').select('id').eq('tenant_id', tenantId).eq('id', loadId).maybeSingle();
            if (loadError) {
                fail(loadError, 'Could not link the load.');
            }
            if (!load) {
                return null;
            }
            const { error } = await supabase.from('contact_loads').insert({ tenant_id: tenantId, contact_id: contactId, load_id: loadId });
            if (error) {
                if (error.code === '23505') {
                    throw new ContactDataError('That load is already linked.', 409);
                }
                fail(error, 'Could not link the load.');
            }
            const contactRow = await supabase.from('contacts').select('full_name, street_address, location').eq('tenant_id', tenantId).eq('id', contactId).maybeSingle();
            if (contactRow.data) {
                const linked = contactRow.data as { full_name: string; street_address: string | null; location: string | null };
                const touchLoad = await supabase
                    .from('loads')
                    .update({
                        contact_id: contactId,
                        linked_contact_full_name: linked.full_name,
                        linked_contact_street_address: linked.street_address,
                        linked_contact_location: linked.location,
                    })
                    .eq('tenant_id', tenantId)
                    .eq('id', loadId);
                if (touchLoad.error) {
                    fail(touchLoad.error, 'Could not link the load.');
                }
            }
            return loadBundle(supabase, tenantId, contactId);
        },

        async unlinkLoad(contactId, loadId) {
            if (!(await contactExists(supabase, tenantId, contactId))) {
                return null;
            }
            const { error } = await supabase.from('contact_loads').delete().eq('tenant_id', tenantId).eq('contact_id', contactId).eq('load_id', loadId);
            if (error) {
                fail(error, 'Could not unlink the load.');
            }
            return loadBundle(supabase, tenantId, contactId);
        },
    };
}

async function loadBundle(supabase: ReturnType<typeof createClient>, tenantId: string, contactId: string): Promise<ContactBundle | null> {
    const contactResult = await supabase.from('contacts').select(CONTACT_COLUMNS).eq('tenant_id', tenantId).eq('id', contactId).maybeSingle();
    if (contactResult.error) {
        fail(contactResult.error, 'Could not load the contact.');
    }
    if (!contactResult.data) {
        return null;
    }

    const [notesResult, conversationsResult, linksResult, loadsResult, members] = await Promise.all([
        supabase.from('contact_notes').select('id, body, created_at, created_by').eq('tenant_id', tenantId).eq('contact_id', contactId).order('created_at', { ascending: false }),
        supabase
            .from('contact_conversations')
            .select('id, channel, subject, summary, occurred_at, created_by')
            .eq('tenant_id', tenantId)
            .eq('contact_id', contactId)
            .order('occurred_at', { ascending: false }),
        supabase.from('contact_loads').select('id, load_id').eq('tenant_id', tenantId).eq('contact_id', contactId),
        supabase.from('loads').select(LOAD_COLUMNS).eq('tenant_id', tenantId).neq('status', 'draft').order('pickup_date', { ascending: false }).limit(300),
        loadMembers(supabase, tenantId),
    ]);

    if (notesResult.error) fail(notesResult.error, 'Could not load notes.');
    if (conversationsResult.error) fail(conversationsResult.error, 'Could not load conversations.');
    if (linksResult.error) fail(linksResult.error, 'Could not load loads.');
    if (loadsResult.error) fail(loadsResult.error, 'Could not load loads.');

    const loads = ((loadsResult.data ?? []) as LoadRow[]).map(mapLoad);
    const links = (linksResult.data ?? []) as LinkRow[];
    const linkedIds = new Set(links.map((link) => link.load_id));
    const loadsById = new Map(loads.map((load) => [load.id, load]));
    const linked: LinkedLoad[] = [];
    for (const link of links) {
        const load = loadsById.get(link.load_id);
        if (!load) {
            continue;
        }
        linked.push({ linkId: link.id, ...load });
    }
    const available: LinkableLoad[] = loads
        .filter((load) => !linkedIds.has(load.id))
        .map((load) => ({ id: load.id, loadNumber: load.loadNumber, lane: load.lane, status: load.status }));

    return {
        contact: mapContact(contactResult.data as ContactRow),
        notes: ((notesResult.data ?? []) as NoteRow[]).map((row) => mapNote(row, members)),
        conversations: ((conversationsResult.data ?? []) as ConversationRow[]).map((row) => mapConversation(row, members)),
        loads: {
            summary: summarizeLinkedLoads(linked),
            linked,
            available,
        },
    };
}

async function contactExists(supabase: ReturnType<typeof createClient>, tenantId: string, contactId: string): Promise<boolean> {
    const { data, error } = await supabase.from('contacts').select('id').eq('tenant_id', tenantId).eq('id', contactId).maybeSingle();
    if (error) {
        fail(error, 'Could not load the contact.');
    }
    return Boolean(data);
}

async function loadMembers(supabase: ReturnType<typeof createClient>, tenantId: string): Promise<Map<string, MemberRow>> {
    const { data, error } = await supabase.rpc('list_tenant_members', { p_tenant_id: tenantId });
    if (error || !Array.isArray(data)) {
        return new Map();
    }
    const members = new Map<string, MemberRow>();
    for (const row of data as MemberRow[]) {
        if (row?.user_id) {
            members.set(row.user_id, row);
        }
    }
    return members;
}

function mapContact(row: ContactRow): ContactRecord {
    return {
        id: row.id,
        fullName: row.full_name,
        company: row.company,
        role: row.role,
        contactType: row.contact_type && isContactType(row.contact_type) ? row.contact_type : null,
        email: row.email,
        phone: row.phone,
        streetAddress: row.street_address,
        location: row.location,
        customerSince: row.customer_since,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    };
}

function mapNote(row: NoteRow, members: Map<string, MemberRow>): ContactNote {
    const author = authorFrom(members, row.created_by);
    return {
        id: row.id,
        body: row.body,
        createdAt: row.created_at,
        authorName: author.name,
        authorRole: author.role,
    };
}

function mapConversation(row: ConversationRow, members: Map<string, MemberRow>): ContactConversation {
    const author = authorFrom(members, row.created_by);
    const channel: ContactChannel = isContactChannel(row.channel) ? row.channel : 'message';
    return {
        id: row.id,
        channel,
        subject: row.subject,
        summary: row.summary,
        occurredAt: row.occurred_at,
        authorName: author.name,
    };
}

function mapLoad(row: LoadRow): Omit<LinkedLoad, 'linkId'> {
    const cents = row.bco_gross_cents == null ? null : Number(row.bco_gross_cents);
    return {
        id: row.id,
        loadNumber: row.load_number,
        lane: formatLane(row.origin_city, row.origin_state, row.destination_city, row.destination_state),
        date: row.pickup_date,
        revenueCents: cents != null && Number.isFinite(cents) ? cents : null,
        status: row.status,
    };
}

function authorFrom(members: Map<string, MemberRow>, userId: string | null): { name: string; role: string } {
    if (!userId) {
        return { name: 'Teammate', role: '' };
    }
    const member = members.get(userId);
    if (!member) {
        return { name: 'Teammate', role: '' };
    }
    return {
        name: member.full_name?.trim() || 'Teammate',
        role: memberRoleLabel(member.role),
    };
}

function toContactRow(tenantId: string, input: ContactWrite, userId: string) {
    return {
        tenant_id: tenantId,
        created_by: userId,
        ...toContactPatch(input),
    };
}

function toContactPatch(input: ContactWrite) {
    return {
        full_name: input.fullName,
        company: input.company,
        role: input.role,
        contact_type: input.contactType,
        email: input.email,
        phone: input.phone,
        street_address: input.streetAddress,
        location: input.location,
        customer_since: input.customerSince,
    };
}

function fail(error: QueryError, fallback: string): never {
    if (error?.code === '23505') {
        throw new ContactDataError('That record already exists.', 409);
    }
    if (error?.code === '42501') {
        throw new ContactDataError('You do not have access to that record.', 403);
    }
    throw new ContactDataError(fallback, 500);
}

export type { ContactWrite, NoteWrite, ConversationWrite, ContactType };
