import { authorizeCronRequest } from '@/lib/cron/authorize';
import { runScheduledQuickBooksSync } from '@/lib/integrations/quickbooks/sync';
import { BillingConfigError } from '@/lib/stripe/errors';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Production hourly sync. Dev uses Sync Now on the QuickBooks Configuration tab. */
export async function GET(request: Request) {
    const denied = authorizeCronRequest(request);
    if (denied) {
        return denied;
    }
    try {
        const result = await runScheduledQuickBooksSync();
        return NextResponse.json({ ok: true, ...result });
    } catch (error) {
        if (error instanceof BillingConfigError) {
            return NextResponse.json({ ok: false, error: 'Supabase service role is not configured.' }, { status: 503 });
        }
        throw error;
    }
}
