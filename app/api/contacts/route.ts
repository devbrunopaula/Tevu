import { requireContactsApi } from '@/lib/contacts/access';
import { contactFailureResponse, createContact, listContacts } from '@/lib/contacts/handlers';
import { createContactsRepository } from '@/lib/contacts/repository';

export const dynamic = 'force-dynamic';

export async function GET() {
    const gate = await requireContactsApi();
    if (gate.response) {
        return gate.response;
    }
    try {
        return await listContacts(createContactsRepository(gate.actor.tenantId));
    } catch (error) {
        return contactFailureResponse(error);
    }
}

export async function POST(request: Request) {
    const gate = await requireContactsApi();
    if (gate.response) {
        return gate.response;
    }
    const body = await readJson(request);
    try {
        return await createContact(body, createContactsRepository(gate.actor.tenantId), gate.actor.userId);
    } catch (error) {
        return contactFailureResponse(error);
    }
}

async function readJson(request: Request): Promise<unknown> {
    try {
        return await request.json();
    } catch {
        return null;
    }
}
