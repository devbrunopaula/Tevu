import { loadAccount } from '@/lib/auth/account';
import { postEmailConfirmationResumePath, resolveAuthenticatedEntryPath } from '@/lib/auth/onboarding-resume';
import { isEmailVerified } from '@/lib/auth/verified-email';
import { firstIncompleteOnboardingPath } from '@/lib/onboarding/draft';
import { loadOnboardingDraftForUser } from '@/lib/onboarding/draft-server';
import { membershipLaunchCompleted } from '@/lib/onboarding/launch-status';
import { withEmailConfirmedQuery } from '@/lib/auth/onboarding-resume';
import type { SupabaseClient, User } from '@supabase/supabase-js';

export async function resolvePostEmailConfirmRedirect(supabase: SupabaseClient, user: User): Promise<string> {
    const account = await loadAccount(supabase, user);
    const launchCompleted =
        account.role === 'tenant_owner' && account.tenant?.id
            ? await membershipLaunchCompleted(supabase, user.id, account.tenant.id)
            : account.role !== 'tenant_owner';

    const draft = account.role === 'unassigned' ? await loadOnboardingDraftForUser(supabase, user.id) : null;
    if (account.role === 'unassigned' && draft) {
        return withEmailConfirmedQuery(firstIncompleteOnboardingPath(draft.answers, draft.currentStep));
    }

    return postEmailConfirmationResumePath(account.role, launchCompleted);
}

export async function resolvePostAuthEntryRedirect(
    supabase: SupabaseClient,
    user: User,
    nextPath: string | null | undefined,
): Promise<string> {
    const account = await loadAccount(supabase, user);
    const launchCompleted =
        account.role === 'tenant_owner' && account.tenant?.id
            ? await membershipLaunchCompleted(supabase, user.id, account.tenant.id)
            : account.role !== 'tenant_owner';

    const draft = account.role === 'unassigned' ? await loadOnboardingDraftForUser(supabase, user.id) : null;

    return resolveAuthenticatedEntryPath({
        nextPath,
        role: account.role,
        emailVerified: isEmailVerified(user),
        onboardingLaunchCompleted: launchCompleted,
        userEmail: user.email,
        onboardingDraft: draft,
    });
}