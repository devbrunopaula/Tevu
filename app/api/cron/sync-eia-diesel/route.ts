import { authorizeCronRequest } from '@/lib/cron/authorize';
import { syncNationalDieselPrices } from '@/lib/fuel/sync-national-diesel';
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

    let admin;
    try {
        admin = createServiceRoleClient();
    } catch (error) {
        if (error instanceof BillingConfigError) {
            return NextResponse.json({ ok: false, error: 'Supabase service role is not configured.' }, { status: 503 });
        }
        throw error;
    }

    const result = await syncNationalDieselPrices(admin);
    if (!result.ok) {
        return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
    }

    return NextResponse.json({
        ok: true,
        upsertedCount: result.upsertedCount,
        prunedCount: result.prunedCount,
        latestWeekDate: result.latestWeekDate,
        latestPrice: result.latestPrice,
    });
}