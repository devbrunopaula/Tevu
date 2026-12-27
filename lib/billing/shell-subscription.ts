import type { AppRole } from '@/lib/auth/access';
import { canSeeTrialBanner } from '@/lib/billing/trial-banner';

/**
 * Tenant id whose billing row can start before the shell awaits the access
 * context. Roles that never see the trial banner do not query billing.
 */
export function shellSubscriptionTenantId(role: AppRole | null | undefined, tenantId: string | null | undefined): string | null {
    if (!tenantId || !role || !canSeeTrialBanner(role)) {
        return null;
    }
    return tenantId;
}
