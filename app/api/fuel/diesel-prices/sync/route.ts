import { getAccessContext } from '@/lib/auth/session';
import { refreshCooldownRemainingMs } from '@/lib/fuel/diesel-price-math';
import { readSyncClock, syncStateDieselPrices } from '@/lib/fuel/sync-state-diesel';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { BillingConfigError } from '@/lib/stripe/errors';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
    const access = await getAccessContext();
    if (!access.user) {
        return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 });
    }

    let admin = null;
    try {
        admin = createServiceRoleClient();
    } catch (error) {
        if (!(error instanceof BillingConfigError)) {
            throw error;
        }
    }

    if (admin) {
        const clock = await readSyncClock(admin);
        const remaining = refreshCooldownRemainingMs(clock.lastManualSyncAt);
        if (remaining > 0) {
            const result = await syncStateDieselPrices(admin, { manual: true });
            const minutes = Math.ceil(remaining / 60000);
            return NextResponse.json(
                {
                    snapshot: result.ok ? result.snapshot : null,
                    message: `Prices were refreshed recently. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
                    cooldownMs: remaining,
                },
                { status: 429 },
            );
        }
    }

    const result = await syncStateDieselPrices(admin, { manual: true });
    if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ snapshot: result.snapshot, source: result.snapshot.source });
}
