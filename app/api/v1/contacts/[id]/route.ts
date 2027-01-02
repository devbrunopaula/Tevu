import { handleDeleteContact } from '@/lib/api/v1/contact-handlers';
import { SupabaseContactsStore } from '@/lib/api/v1/contacts-supabase-store';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export const dynamic = 'force-dynamic';

type Context = { params: { id: string } };

function contactsStore() {
    return new SupabaseContactsStore(createServiceRoleClient());
}

export function DELETE(request: Request, context: Context) {
    return runApi(() => handleDeleteContact(request, serviceApiStore(), contactsStore(), context.params.id));
}