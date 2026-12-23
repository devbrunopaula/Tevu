import { authorizeCronRequest } from '@/lib/cron/authorize';
import { syncStateDieselPrices } from '@/lib/fuel/sync-state-diesel';
import { BillingConfigError } from '@/lib/stripe/errors';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
    const denied = authorizeCronRequest(request);
    if (denied) {
        return denied;
    }

    let admin = null;
    try {
        admin = createServiceRoleClient();
    } catch (error) {
        if (error instanceof BillingConfigError) {
            admin = null;
        } else {
            throw error;
        }
    }

    const result = await syncStateDieselPrices(admin);
    if (!result.ok) {
        return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
    }
    return NextResponse.json({
        ok: true,
        source: result.snapshot.source,
        asOfDate: result.snapshot.asOfDate,
        states: result.snapshot.states.length,
        nationalPump: result.snapshot.national.pumpPrice,
    });
}
