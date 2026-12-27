import { getAccessContext } from '@/lib/auth/session';
import { loadDieselPriceSnapshot } from '@/lib/fuel/sync-state-diesel';
import { createClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { BillingConfigError } from '@/lib/stripe/errors';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
    const access = await getAccessContext();
    if (!access.user) {
        return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 });
    }

    let reader = null;
    let admin = null;
    try {
        reader = createClient();
    } catch {
        reader = null;
    }
    try {
        admin = createServiceRoleClient();
    } catch (error) {
        if (!(error instanceof BillingConfigError)) {
            throw error;
        }
    }

    const loaded = await loadDieselPriceSnapshot(reader, admin);
    if (!loaded.ok) {
        return NextResponse.json({ error: loaded.error }, { status: loaded.status });
    }
    return NextResponse.json({ snapshot: loaded.snapshot });
}
