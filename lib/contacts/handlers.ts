import {
    isUuid,
    parseContactBody,
    parseConversationBody,
    parseLoadLinkBody,
    parseNoteBody,
    type ContactBundle,
    type ContactConversation,
    type ContactNote,
    type ContactRecord,
    type ContactWrite,
    type ConversationWrite,
    type NoteWrite,
} from '@/lib/contacts/schema';

export type ContactsStore = {
    list(): Promise<ContactRecord[]>;
    create(input: ContactWrite, userId: string): Promise<ContactRecord>;
    get(id: string): Promise<ContactBundle | null>;
    update(id: string, input: ContactWrite): Promise<ContactRecord | null>;
    remove(id: string): Promise<boolean>;
    addNote(contactId: string, input: NoteWrite, userId: string): Promise<ContactNote | null>;
    deleteNote(contactId: string, noteId: string): Promise<boolean>;
    addConversation(contactId: string, input: ConversationWrite, userId: string): Promise<ContactConversation | null>;
    linkLoad(contactId: string, loadId: string): Promise<ContactBundle | null>;
    unlinkLoad(contactId: string, loadId: string): Promise<ContactBundle | null>;
};

export class ContactDataError extends Error {
    status: number;

    constructor(message: string, status = 400) {
        super(message);
        this.status = status;
    }
}

export async function listContacts(store: ContactsStore): Promise<Response> {
    const contacts = await store.list();
    return Response.json({ contacts });
}

export async function createContact(body: unknown, store: ContactsStore, userId: string): Promise<Response> {
    const parsed = parseContactBody(body);
    if (!parsed.ok) {
        return Response.json({ error: parsed.error, fields: parsed.fields }, { status: 400 });
    }
    const contact = await store.create(parsed.data, userId);
    return Response.json({ contact }, { status: 201 });
}

export async function getContact(id: string, store: ContactsStore): Promise<Response> {
    const invalid = invalidId(id);
    if (invalid) {
        return invalid;
    }
    const bundle = await store.get(id);
    if (!bundle) {
        return Response.json({ error: 'Contact was not found.' }, { status: 404 });
    }
    return Response.json(bundle);
}

export async function updateContact(id: string, body: unknown, store: ContactsStore): Promise<Response> {
    const invalid = invalidId(id);
    if (invalid) {
        return invalid;
    }
    const parsed = parseContactBody(body);
    if (!parsed.ok) {
        return Response.json({ error: parsed.error, fields: parsed.fields }, { status: 400 });
    }
    const contact = await store.update(id, parsed.data);
    if (!contact) {
        return Response.json({ error: 'Contact was not found.' }, { status: 404 });
    }
    return Response.json({ contact });
}

export async function deleteContact(id: string, store: ContactsStore): Promise<Response> {
    const invalid = invalidId(id);
    if (invalid) {
        return invalid;
    }
    const removed = await store.remove(id);
    if (!removed) {
        return Response.json({ error: 'Contact was not found.' }, { status: 404 });
    }
    return Response.json({ ok: true });
}

export async function createNote(contactId: string, body: unknown, store: ContactsStore, userId: string): Promise<Response> {
    const invalid = invalidId(contactId);
    if (invalid) {
        return invalid;
    }
    const parsed = parseNoteBody(body);
    if (!parsed.ok) {
        return Response.json({ error: parsed.error }, { status: 400 });
    }
    const note = await store.addNote(contactId, parsed.data, userId);
    if (!note) {
        return Response.json({ error: 'Contact was not found.' }, { status: 404 });
    }
    return Response.json({ note }, { status: 201 });
}

export async function removeNote(contactId: string, noteId: string, store: ContactsStore): Promise<Response> {
    const invalid = invalidId(contactId) ?? invalidId(noteId, 'Note was not found.');
    if (invalid) {
        return invalid;
    }
    const removed = await store.deleteNote(contactId, noteId);
    if (!removed) {
        return Response.json({ error: 'Note was not found.' }, { status: 404 });
    }
    return Response.json({ ok: true });
}

export async function createConversation(contactId: string, body: unknown, store: ContactsStore, userId: string): Promise<Response> {
    const invalid = invalidId(contactId);
    if (invalid) {
        return invalid;
    }
    const parsed = parseConversationBody(body);
    if (!parsed.ok) {
        return Response.json({ error: parsed.error }, { status: 400 });
    }
    const conversation = await store.addConversation(contactId, parsed.data, userId);
    if (!conversation) {
        return Response.json({ error: 'Contact was not found.' }, { status: 404 });
    }
    return Response.json({ conversation }, { status: 201 });
}

export async function linkContactLoad(contactId: string, body: unknown, store: ContactsStore): Promise<Response> {
    const invalid = invalidId(contactId);
    if (invalid) {
        return invalid;
    }
    const parsed = parseLoadLinkBody(body);
    if (!parsed.ok) {
        return Response.json({ error: parsed.error }, { status: 400 });
    }
    const bundle = await store.linkLoad(contactId, parsed.loadId);
    if (!bundle) {
        return Response.json({ error: 'That load is not available.' }, { status: 404 });
    }
    return Response.json(bundle, { status: 201 });
}

export async function unlinkContactLoad(contactId: string, body: unknown, store: ContactsStore): Promise<Response> {
    const invalid = invalidId(contactId);
    if (invalid) {
        return invalid;
    }
    const parsed = parseLoadLinkBody(body);
    if (!parsed.ok) {
        return Response.json({ error: parsed.error }, { status: 400 });
    }
    const bundle = await store.unlinkLoad(contactId, parsed.loadId);
    if (!bundle) {
        return Response.json({ error: 'Contact was not found.' }, { status: 404 });
    }
    return Response.json(bundle);
}

export function contactFailureResponse(error: unknown): Response {
    if (error instanceof ContactDataError) {
        return Response.json({ error: error.message }, { status: error.status });
    }
    return Response.json({ error: 'Could not save contacts.' }, { status: 500 });
}

function invalidId(id: string, message = 'Contact was not found.'): Response | null {
    if (!isUuid(id)) {
        return Response.json({ error: message }, { status: 404 });
    }
    return null;
}
