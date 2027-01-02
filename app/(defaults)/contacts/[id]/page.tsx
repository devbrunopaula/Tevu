import { ContactDetail } from '@/components/apps/contacts/contact-detail';
import { canManageContacts } from '@/lib/contacts/access-manage';
import { requireAccess } from '@/lib/auth/session';
import { ContactDataError } from '@/lib/contacts/handlers';
import { createContactsRepository } from '@/lib/contacts/repository';
import { isUuid } from '@/lib/contacts/schema';
import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import React from 'react';

export const metadata: Metadata = {
    title: 'Contact',
};

export const dynamic = 'force-dynamic';

const ContactDetailPage = async ({ params }: { params: { id: string } }) => {
    const access = await requireAccess('/contacts');
    if (!isUuid(params.id)) {
        notFound();
    }
    if (!access.tenant) {
        return (
            <div className="panel">
                <p className="text-sm text-white-dark">Contacts are shared with your company. This account is not linked to a company yet.</p>
            </div>
        );
    }

    try {
        const bundle = await createContactsRepository(access.tenant.id).get(params.id);
        if (!bundle) {
            notFound();
        }
        return <ContactDetail bundle={bundle} canManage={canManageContacts(access.role)} />;
    } catch (caught) {
        const message = caught instanceof ContactDataError ? caught.message : 'Could not load the contact.';
        return (
            <div className="panel">
                <p className="text-sm text-white-dark">{message}</p>
            </div>
        );
    }
};

export default ContactDetailPage;
