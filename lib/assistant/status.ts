import type { AppRole } from '@/lib/auth/access';
import { BRUNO_GREETING, BRUNO_STARTER_CHIPS } from '@/lib/assistant/copy';
import { planAllowsBruno } from '@/lib/assistant/config';
import type { BrunoStore } from '@/lib/assistant/store';

export type BrunoLauncherStatus = {
    enabled: boolean;
    greeting: string;
    chips: string[];
};

export async function readBrunoStatus(
    store: BrunoStore | null,
    actor: { role: AppRole | null; tenantId: string | null },
): Promise<BrunoLauncherStatus> {
    const fallback: BrunoLauncherStatus = {
        enabled: true,
        greeting: BRUNO_GREETING,
        chips: [...BRUNO_STARTER_CHIPS],
    };
    if (!store) {
        return fallback;
    }
    try {
        const settings = await store.getSettings();
        const isAdmin = actor.role === 'platform_super_admin';
        const planTier = isAdmin ? 'enterprise' : await store.companyPlan(actor.tenantId);
        const allowed = settings.enabled && planAllowsBruno(isAdmin ? 'enterprise' : planTier, settings.planLimits, isAdmin);
        return {
            enabled: allowed,
            greeting: settings.greeting || fallback.greeting,
            chips: settings.starterChips.length > 0 ? settings.starterChips : fallback.chips,
        };
    } catch {
        return fallback;
    }
}
