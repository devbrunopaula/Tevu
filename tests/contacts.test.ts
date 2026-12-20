import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';
import { ComponentsAppsContacts } from '../components/apps/contacts/components-apps-contacts';
import { ContactDetail } from '../components/apps/contacts/contact-detail';
import Sidebar from '../components/layouts/sidebar';
import { setLocale } from '../i18n';
import { canAccessPath, type AccountSummary } from '../lib/auth/access';
import {
    createContact,
    createConversation,
    createNote,
    deleteContact,
    getContact,
    linkContactLoad,
    removeNote,
    updateContact,
    type ContactsStore,
} from '../lib/contacts/handlers';
import {
    CONTACT_TYPE_LABELS,
    contactInitials,
    filterContacts,
    formatCustomerSince,
    memberRoleLabel,
    parseContactBody,
    parseConversationBody,
    parseLoadLinkBody,
    parseNoteBody,
    responseHasInternalTerms,
    summarizeLinkedLoads,
    validateContactDraft,
    type ContactBundle,
    type ContactRecord,
} from '../lib/contacts/schema';
import store from '../store';

const root = process.cwd();
const contactId = '11111111-1111-4111-8111-111111111111';
const otherId = '22222222-2222-4222-8222-222222222222';
const loadId = '33333333-3333-4333-8333-333333333333';
const noteId = '44444444-4444-4444-8444-444444444444';

const owner: AccountSummary = {
    name: 'Ada Owner',
    email: 'ada@tevu.app',
    role: 'tenant_owner',
    roleLabel: 'BCO Tenant Owner',
    avatarUrl: null,
};

const driver: AccountSummary = {
    name: 'Dee Driver',
    email: 'dee@tevu.app',
    role: 'driver',
    roleLabel: 'Driver',
    avatarUrl: null,
};

const sampleContact: ContactRecord = {
    id: contactId,
    fullName: 'Alan Green',
    company: 'Harbor Logistics',
    role: 'Dispatch Manager',
    contactType: 'broker',
    email: 'alan@mail.com',
    phone: '+1 202 555 0197',
    streetAddress: '120 Harbor Street, Suite 400',
    location: 'Boston, USA',
    customerSince: '2024-03-01',
    createdAt: '2026-12-01T12:00:00.000Z',
    updatedAt: '2026-12-01T12:00:00.000Z',
};

const sampleBundle: ContactBundle = {
    contact: sampleContact,
    notes: [
        {
            id: noteId,
            body: 'Prefers pickup appointments before 10 AM.',
            createdAt: '2026-12-18T19:14:00.000Z',
            authorName: 'Dana Brooks',
            authorRole: 'Office Staff',
        },
    ],
    conversations: [
        {
            id: '55555555-5555-4555-8555-555555555555',
            channel: 'email',
            subject: 'Rate confirmation sent',
            summary: 'Boston, MA to Newark, NJ',
            occurredAt: '2026-12-17T15:22:00.000Z',
            authorName: 'Dana Brooks',
        },
    ],
    loads: {
        summary: { total: 1, active: 1, revenueCents: 245000 },
        linked: [
            {
                linkId: '66666666-6666-4666-8666-666666666666',
                id: loadId,
                loadNumber: 'L-20421',
                lane: 'Boston, MA → Newark, NJ',
                date: '2026-12-19',
                revenueCents: 245000,
                status: 'in_route',
            },
        ],
        available: [],
    },
};

const router = {
    back() {},
    forward() {},
    refresh() {},
    push() {},
    replace() {},
    prefetch() {},
};

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function walk(directory: string): string[] {
    return readdirSync(directory).flatMap((entry) => {
        const full = path.join(directory, entry);
        if (statSync(full).isDirectory()) {
            return walk(full);
        }
        return full.endsWith('.tsx') ? [full] : [];
    });
}

function reduxStore() {
    return 'getState' in store ? store : (store as { default: typeof store }).default;
}

function renderAt(pathname: string, node: ReactNode) {
    return renderToStaticMarkup(
        createElement(
            PathnameContext.Provider,
            { value: pathname },
            createElement(AppRouterContext.Provider, { value: router as never }, createElement(Provider, { store: reduxStore() } as never, node)),
        ),
    );
}

function memoryStore(seed: ContactRecord | null = sampleContact): ContactsStore & { removed: boolean } {
    const state = { contact: seed, removed: false };
    const bundle = (): ContactBundle | null => (state.contact ? { ...sampleBundle, contact: state.contact } : null);
    return {
        get removed() {
            return state.removed;
        },
        async list() {
            return state.contact ? [state.contact] : [];
        },
        async create(input) {
            state.contact = { ...sampleContact, ...input, id: otherId };
            return state.contact;
        },
        async get() {
            return bundle();
        },
        async update(_id, input) {
            if (!state.contact) {
                return null;
            }
            state.contact = { ...state.contact, ...input };
            return state.contact;
        },
        async remove() {
            if (!state.contact) {
                return false;
            }
            state.contact = null;
            state.removed = true;
            return true;
        },
        async addNote() {
            return state.contact ? sampleBundle.notes[0] : null;
        },
        async deleteNote() {
            return Boolean(state.contact);
        },
        async addConversation() {
            return state.contact ? sampleBundle.conversations[0] : null;
        },
        async linkLoad() {
            return bundle();
        },
        async unlinkLoad() {
            return bundle();
        },
    };
}

test('contact drafts require a name and reject invalid email, type, and date', () => {
    const missing = validateContactDraft({
        fullName: '   ',
        company: '',
        role: '',
        contactType: '',
        email: 'not-an-email',
        phone: '',
        streetAddress: '',
        location: '',
        customerSince: '2024-02-31',
    });
    assert.equal(missing.ok, false);
    if (!missing.ok) {
        assert.equal(missing.fields.fullName, 'Name is required.');
        assert.equal(missing.fields.email, 'Enter a valid email.');
        assert.equal(missing.fields.customerSince, 'Enter a valid date.');
    }

    const parsed = parseContactBody({
        fullName: ' Alan Green ',
        company: 'Harbor Logistics',
        role: 'Dispatch Manager',
        contactType: 'broker',
        email: 'alan@mail.com',
        phone: '+1 202 555 0197',
        streetAddress: '120 Harbor Street',
        location: 'Boston, USA',
        customerSince: '2024-03-01',
    });
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
        assert.equal(parsed.data.fullName, 'Alan Green');
        assert.equal(parsed.data.contactType, 'broker');
        assert.equal(parsed.data.customerSince, '2024-03-01');
    }

    assert.equal(parseContactBody({ contactType: 'carrier' }).ok, false);
    assert.equal(parseNoteBody({ body: '  ' }).ok, false);
    assert.equal(parseNoteBody({ body: 'Call before 10.' }).ok, true);
    assert.equal(parseConversationBody({ channel: 'fax', subject: 'Hi' }).ok, false);
    assert.equal(parseConversationBody({ channel: 'call', subject: '' }).ok, false);
    const conversation = parseConversationBody({ channel: 'email', subject: 'Rate confirmation', summary: 'Sent', occurredAt: '2026-12-17T10:22:00.000Z' });
    assert.equal(conversation.ok, true);
    assert.equal(parseLoadLinkBody({ loadId: 'nope' }).ok, false);
    assert.equal(parseLoadLinkBody({ loadId }).ok, true);
});

test('search, initials, role labels, and load totals stay user-facing', () => {
    const other: ContactRecord = { ...sampleContact, id: otherId, fullName: 'Linda Nelson', company: 'North Star', email: 'linda@mail.com', phone: '+1 202 555 0170', location: 'Sydney, Australia' };
    assert.deepEqual(
        filterContacts([sampleContact, other], 'sydney').map((contact) => contact.fullName),
        ['Linda Nelson'],
    );
    assert.deepEqual(
        filterContacts([sampleContact, other], 'harbor').map((contact) => contact.fullName),
        ['Alan Green'],
    );
    assert.equal(filterContacts([sampleContact], '555 0197').length, 1);
    assert.equal(contactInitials('Alan Green'), 'AG');
    assert.equal(formatCustomerSince('2024-03-01'), 'Customer since Mar 2024');
    assert.equal(memberRoleLabel('tenant_owner'), 'Owner');
    assert.equal(memberRoleLabel('dispatcher'), 'Office Staff');
    assert.equal(/tenant|postgres|landstar|row-level/i.test(memberRoleLabel('tenant_owner')), false);
    assert.deepEqual(summarizeLinkedLoads([
        { status: 'in_route', revenueCents: 245000 },
        { status: 'delivered', revenueCents: 10000 },
        { status: 'booked', revenueCents: null },
    ]), { total: 3, active: 2, revenueCents: 255000 });
});

test('contact API handlers validate input and hide internal record fields', async () => {
    const created = await createContact({ fullName: '' }, memoryStore(), 'user-1');
    assert.equal(created.status, 400);
    const createdBody = await created.json();
    assert.equal(createdBody.error, 'Name is required.');
    assert.equal(responseHasInternalTerms(createdBody), false);

    const saved = await createContact({ fullName: 'Blair Quinn', email: 'blair@mail.com', contactType: 'shipper' }, memoryStore(null), 'user-1');
    assert.equal(saved.status, 201);
    const savedBody = await saved.json();
    assert.equal(savedBody.contact.fullName, 'Blair Quinn');
    assert.equal(responseHasInternalTerms(savedBody), false);
    assert.equal('tenantId' in savedBody.contact, false);

    const missing = await getContact(otherId, memoryStore(null));
    assert.equal(missing.status, 404);

    const loaded = await getContact(contactId, memoryStore());
    assert.equal(loaded.status, 200);
    const loadedBody = await loaded.json();
    assert.equal(loadedBody.notes[0].authorRole, 'Office Staff');
    assert.equal(loadedBody.loads.summary.active, 1);
    assert.equal(responseHasInternalTerms(loadedBody), false);

    const renamed = await updateContact(contactId, { fullName: 'Alan Updated', contactType: 'not-a-type' }, memoryStore());
    assert.equal(renamed.status, 400);

    const removed = await deleteContact(contactId, memoryStore());
    assert.equal(removed.status, 200);

    const note = await createNote(contactId, { body: '' }, memoryStore(), 'user-1');
    assert.equal(note.status, 400);
    const noteSaved = await createNote(contactId, { body: 'Keep the lumper receipt.' }, memoryStore(), 'user-1');
    assert.equal(noteSaved.status, 201);
    const noteGone = await removeNote(contactId, noteId, memoryStore(null));
    assert.equal(noteGone.status, 404);

    const conversation = await createConversation(contactId, { channel: 'sms', subject: 'Hi' }, memoryStore(), 'user-1');
    assert.equal(conversation.status, 400);
    const linked = await linkContactLoad(contactId, { loadId: 'bad' }, memoryStore());
    assert.equal(linked.status, 400);
    const linkedOk = await linkContactLoad(contactId, { loadId }, memoryStore());
    assert.equal(linkedOk.status, 201);
    assert.equal(responseHasInternalTerms(await linkedOk.clone().json()), false);
});

test('contacts routes are open to company roles and closed to signed-out onboarding', () => {
    for (const role of ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver'] as const) {
        assert.equal(canAccessPath(role, '/contacts'), true, role);
        assert.equal(canAccessPath(role, `/contacts/${contactId}`), true, role);
        assert.equal(canAccessPath(role, '/api/contacts'), true, role);
    }
    assert.equal(canAccessPath('unassigned', '/contacts'), false);
    assert.equal(canAccessPath('unassigned', '/api/contacts/notes'), false);
});

test('Contacts sits in the User section and stays active on the directory and detail routes', () => {
    setLocale('en');
    const directory = renderAt('/contacts', createElement(Sidebar, { account: owner }));
    const detail = renderAt(`/contacts/${contactId}`, createElement(Sidebar, { account: owner }));
    const driverHtml = renderAt('/contacts', createElement(Sidebar, { account: driver }));

    for (const html of [directory, detail, driverHtml]) {
        const userAt = html.indexOf('>User<');
        const contactsAt = html.indexOf('>Contacts<');
        const docsAt = html.indexOf('>API Docs<');
        assert.ok(userAt > -1 && contactsAt > userAt, 'Contacts is under User');
        assert.ok(docsAt > contactsAt, 'Contacts sits with Profile and API Docs');
        const link = html.slice(html.lastIndexOf('<a', contactsAt), html.indexOf('</a>', contactsAt));
        assert.match(link, /href="\/contacts"/);
        assert.match(link, /\bactive\b/);
    }

    const away = renderAt('/loads', createElement(Sidebar, { account: owner }));
    const awayAt = away.indexOf('>Contacts<');
    const awayLink = away.slice(away.lastIndexOf('<a', awayAt), away.indexOf('</a>', awayAt));
    assert.doesNotMatch(awayLink, /\bactive\b/);
    assert.equal(read('components/layouts/header.tsx').includes('href="/contacts"'), false);
    assert.equal(read('components/layouts/nav-items.tsx').includes('/contacts'), false);
});

test('directory and detail markup follow the Vristo contacts pattern without demo clutter', () => {
    setLocale('en');
    const directory = renderAt('/contacts', createElement(ComponentsAppsContacts, { contacts: [sampleContact] }));
    assert.match(directory, />Contacts</);
    assert.match(directory, /Add Contact/);
    assert.match(directory, /Search Contacts/);
    assert.match(directory, /table-striped/);
    assert.match(directory, /table-hover/);
    assert.match(directory, />Alan Green</);
    assert.match(directory, /alan@mail\.com/);
    assert.match(directory, /Boston, USA/);
    assert.match(directory, />Edit</);
    assert.match(directory, />Delete</);
    assert.equal(/facebook|instagram|linkedin|twitter|followers|following/i.test(directory), false);

    const modal = read('components/apps/contacts/contact-form-modal.tsx');
    assert.deepEqual(Object.values(CONTACT_TYPE_LABELS), ['Broker', 'Shipper', 'Receiver', 'Vendor', 'Other']);
    for (const label of ['Name', 'Company', 'Role / Occupation', 'Contact Type', 'Email', 'Phone Number', 'Street Address', 'Location', 'Customer Since', 'Cancel', 'Add', 'Update']) {
        assert.match(modal, new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    }
    assert.match(modal, /form-input/);
    assert.match(modal, /form-textarea/);
    assert.match(modal, /form-select/);
    assert.match(modal, /btn-outline-danger/);
    assert.match(modal, /btn-primary/);
    assert.match(modal, /aria-label="Close"/);
    assert.match(modal, /TevuLoader/);

    const detail = renderAt(`/contacts/${contactId}`, createElement(ContactDetail, { bundle: sampleBundle }));
    assert.match(detail, /href="\/contacts"/);
    assert.match(detail, />Alan Green</);
    assert.match(detail, /Harbor Logistics/);
    assert.match(detail, /Dispatch Manager/);
    assert.match(detail, /Customer since Mar 2024/);
    assert.match(detail, /mailto:alan@mail.com/);
    assert.match(detail, /tel:\+1 202 555 0197/);
    assert.match(detail, /sms:\+1 202 555 0197/);
    assert.match(detail, />Notes</);
    assert.match(detail, /Previous Conversations/);
    assert.match(detail, /Loads \/ Activity/);
    assert.match(detail, /Total Loads/);
    assert.match(detail, /Active Loads/);
    assert.match(detail, /Total Revenue/);
    assert.match(detail, /L-20421/);
    assert.match(detail, /Add Note/);
    assert.match(detail, /Add Conversation/);
    assert.match(detail, /aria-label="Edit contact"/);
    assert.equal(/icon-coffee|icon-calendar|Posts|Followers/i.test(detail), false);

    const uiFiles = [...walk(path.join(root, 'components/apps/contacts')), ...walk(path.join(root, 'app/(defaults)/contacts'))];
    const ui = uiFiles.map((file) => readFileSync(file, 'utf8')).join('\n');
    assert.equal(/\b(tenant_id|multi-tenant|row-level security|\brls\b|postgres|landstar)\b/i.test(ui), false);
    assert.match(read('app/(defaults)/contacts/loading.tsx'), /TevuLoader/);
    assert.match(read('app/(defaults)/contacts/[id]/loading.tsx'), /TevuLoader/);
    assert.equal(ui.includes('>Loading...<'), false);
    assert.match(read('components/components/tabs/components-tabs-line.tsx'), /border-secondary/);
});

test('RLS isolates contacts, notes, conversations, and load links between companies', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(read('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(read('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(read('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(read('supabase/migrations/20261218060000_create_loads_and_documents.sql'));
        await db.exec(read('supabase/migrations/20270102120000_create_contacts.sql'));
        await db.exec(read('supabase/tests/rls_contacts.sql'));

        const contacts = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.contacts');
        const notes = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.contact_notes');
        const conversations = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.contact_conversations');
        const links = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.contact_loads');
        assert.equal(contacts.rows[0]?.n, 0);
        assert.equal(notes.rows[0]?.n, 0);
        assert.equal(conversations.rows[0]?.n, 0);
        assert.equal(links.rows[0]?.n, 0);
    } finally {
        await db.close();
    }
});
