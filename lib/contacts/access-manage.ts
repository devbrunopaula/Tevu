import type { AppRole } from '@/lib/auth/access';

/** Office roles that can create, update, or permanently delete company contacts. */
export function canManageContacts(role: AppRole | null | undefined): boolean {
    return role === 'platform_super_admin' || role === 'tenant_owner' || role === 'dispatcher';
}