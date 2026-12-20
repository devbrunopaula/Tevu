import { requireContactsApi } from '@/lib/contacts/access';
import { contactFailureResponse, removeNote } from '@/lib/contacts/handlers';
import { createContactsRepository } from '@/lib/contacts/repository';

export const dynamic = 'force-dynamic';

type Context = { params: { id: string; noteId: string } };

export async function DELETE(_request: Request, context: Context) {
    const gate = await requireContactsApi();
    if (gate.response) {
        return gate.response;
    }
    try {
        return await removeNote(context.params.id, context.params.noteId, createContactsRepository(gate.actor.tenantId));
    } catch (error) {
        return contactFailureResponse(error);
    }
}
