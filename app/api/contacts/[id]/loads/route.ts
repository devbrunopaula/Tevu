import { requireContactsApi } from '@/lib/contacts/access';
import { contactFailureResponse, linkContactLoad, unlinkContactLoad } from '@/lib/contacts/handlers';
import { createContactsRepository } from '@/lib/contacts/repository';

export const dynamic = 'force-dynamic';

type Context = { params: { id: string } };

export async function POST(request: Request, context: Context) {
    const gate = await requireContactsApi();
    if (gate.response) {
        return gate.response;
    }
    try {
        return await linkContactLoad(context.params.id, await readJson(request), createContactsRepository(gate.actor.tenantId));
    } catch (error) {
        return contactFailureResponse(error);
    }
}

export async function DELETE(request: Request, context: Context) {
    const gate = await requireContactsApi();
    if (gate.response) {
        return gate.response;
    }
    try {
        return await unlinkContactLoad(context.params.id, await readJson(request), createContactsRepository(gate.actor.tenantId));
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
