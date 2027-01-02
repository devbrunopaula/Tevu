export type ContactsApiRecord = {
    id: string;
    fullName: string;
    company: string | null;
    email: string | null;
    phone: string | null;
    streetAddress: string | null;
    location: string | null;
    contactType: string | null;
    createdAt: string;
    updatedAt: string;
};

export type ContactsApiStore = {
    getContact(tenantId: string, id: string): Promise<ContactsApiRecord | null>;
    deleteContact(tenantId: string, id: string): Promise<ContactsApiRecord | null>;
};