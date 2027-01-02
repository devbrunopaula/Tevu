import type { ContactsApiRecord, ContactsApiStore } from '@/lib/api/v1/contacts-store';

export class MemoryContactsStore implements ContactsApiStore {
    private readonly rows = new Map<string, ContactsApiRecord>();

    seed(row: ContactsApiRecord & { tenantId: string }): void {
        this.rows.set(`${row.tenantId}:${row.id}`, { ...row });
    }

    async getContact(tenantId: string, id: string): Promise<ContactsApiRecord | null> {
        return this.rows.get(`${tenantId}:${id}`) ?? null;
    }

    async deleteContact(tenantId: string, id: string): Promise<ContactsApiRecord | null> {
        const key = `${tenantId}:${id}`;
        const row = this.rows.get(key) ?? null;
        if (row) {
            this.rows.delete(key);
        }
        return row;
    }
}