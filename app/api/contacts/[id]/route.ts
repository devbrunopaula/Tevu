import { requireContactsApi, requireContactsManageApi } from '@/lib/contacts/access';
import { contactFailureResponse, deleteContact, getContact, updateContact } from '@/lib/contacts/handlers';
import { createContactsRepository } from '@/lib/contacts/repository';

export const dynamic = 'force-dynamic';

type Context = { params: { id: string } };

export async function GET(_request: Request, context: Context) {
    const gate = await requireContactsApi();
    if (gate.response) {
        return gate.response;
    }
    try {
        return await getContact(context.params.id, createContactsRepository(gate.actor.tenantId));
    } catch (error) {
        return contactFailureResponse(error);
    }
}

export async function PATCH(request: Request, context: Context) {
    const gate = await requireContactsApi();
    if (gate.response) {
        return gate.response;
    }
    try {
        return await updateContact(context.params.id, await readJson(request), createContactsRepository(gate.actor.tenantId));
    } catch (error) {
        return contactFailureResponse(error);
    }
}

export async function DELETE(_request: Request, context: Context) {
    const gate = await requireContactsManageApi();
    if (gate.response) {
        return gate.response;
    }
    try {
        return await deleteContact(context.params.id, createContactsRepository(gate.actor.tenantId));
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
