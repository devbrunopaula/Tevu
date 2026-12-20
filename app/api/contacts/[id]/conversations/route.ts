import { requireContactsApi } from '@/lib/contacts/access';
import { contactFailureResponse, createConversation } from '@/lib/contacts/handlers';
import { createContactsRepository } from '@/lib/contacts/repository';

export const dynamic = 'force-dynamic';

type Context = { params: { id: string } };

export async function POST(request: Request, context: Context) {
    const gate = await requireContactsApi();
    if (gate.response) {
        return gate.response;
    }
    let body: unknown = null;
    try {
        body = await request.json();
    } catch {
        body = null;
    }
    try {
        return await createConversation(context.params.id, body, createContactsRepository(gate.actor.tenantId), gate.actor.userId);
    } catch (error) {
        return contactFailureResponse(error);
    }
}
