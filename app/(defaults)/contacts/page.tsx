import { ComponentsAppsContacts } from '@/components/apps/contacts/components-apps-contacts';
import { canManageContacts } from '@/lib/contacts/access-manage';
import { requireAccess } from '@/lib/auth/session';
import { ContactDataError } from '@/lib/contacts/handlers';
import { createContactsRepository } from '@/lib/contacts/repository';
import type { ContactRecord } from '@/lib/contacts/schema';
import { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
    title: 'Contacts',
};

export const dynamic = 'force-dynamic';

const ContactsPage = async () => {
    const access = await requireAccess('/contacts');
    if (!access.tenant) {
        return (
            <div className="panel">
                <h2 className="text-lg font-semibold text-black dark:text-white-light">Contacts</h2>
                <p className="mt-2 text-white-dark">Contacts are shared with your company. This account is not linked to a company yet.</p>
            </div>
        );
    }

    let contacts: ContactRecord[] = [];
    let error: string | null = null;
    try {
        contacts = await createContactsRepository(access.tenant.id).list();
    } catch (caught) {
        error = caught instanceof ContactDataError ? caught.message : 'Could not load contacts.';
    }

    if (error) {
        return (
            <div className="panel">
                <h2 className="text-lg font-semibold">Contacts</h2>
                <p className="mt-2 text-sm text-white-dark">{error}</p>
            </div>
        );
    }

    return <ComponentsAppsContacts contacts={contacts} canManage={canManageContacts(access.role)} />;
};

export default ContactsPage;
