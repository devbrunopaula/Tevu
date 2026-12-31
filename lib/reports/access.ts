import type { AppRole } from '@/lib/auth/access';

/**
 * Company Reports stay with Owner and Office Staff (dispatcher).
 * Drivers are denied the company-wide page and exports, matching Loads Reports.
 */
export function canSeeCompanyReports(role: AppRole | null | undefined): boolean {
    return role === 'tenant_owner' || role === 'dispatcher' || role === 'platform_super_admin';
}

export function reportsDeniedMessage(role: AppRole | null | undefined): string | null {
    if (!canSeeCompanyReports(role)) {
        return 'Reports are not available for this account.';
    }
    return null;
}
