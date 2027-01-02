import { authorizeCronRequest } from '@/lib/cron/authorize';
import { backfillPlatformMetrics } from '@/lib/admin/metrics-snapshot';
import { BillingConfigError } from '@/lib/stripe/errors';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Daily platform metric snapshot plus backfill from tenant and billing timestamps. */
export async function GET(request: Request) {
    const denied = authorizeCronRequest(request);
    if (denied) {
        return denied;
    }

    try {
        const result = await backfillPlatformMetrics();
        return NextResponse.json(result);
    } catch (error) {
        if (error instanceof BillingConfigError) {
            return NextResponse.json({ ok: false, error: 'Supabase service role is not configured.' }, { status: 503 });
        }
        const message = error instanceof Error ? error.message : 'Platform metrics snapshot failed.';
        return NextResponse.json({ ok: false, error: message }, { status: 500 });
    }
}
