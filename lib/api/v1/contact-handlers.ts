import { apiError } from '@/lib/api/v1/errors';
import { completeGuarded, guardApiRequest } from '@/lib/api/v1-guard';
import type { ContactsApiStore } from '@/lib/api/v1/contacts-store';
import type { ApiV1Store } from '@/lib/api/v1/store';
import { isUuid } from '@/lib/contacts/schema';

export async function handleDeleteContact(request: Request, authStore: ApiV1Store, store: ContactsApiStore, id: string, now = new Date()) {
    if (!isUuid(id)) {
        return apiError(404, 'not_found', 'Contact not found.');
    }
    const auth = await guardApiRequest(request, authStore, 'contacts:write', now);
    if (!auth.ok) {
        return auth.response;
    }
    const deleted = await store.deleteContact(auth.tenantId, id);
    if (!deleted) {
        return completeGuarded(request, authStore, auth, apiError(404, 'not_found', 'Contact not found.'), now);
    }
    return completeGuarded(
        request,
        authStore,
        auth,
        Response.json({
            data: {
                id: deleted.id,
                deleted: true,
                full_name: deleted.fullName,
            },
        }),
        now,
    );
}