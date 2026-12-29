import { authorizeCronRequest } from '@/lib/cron/authorize';
import { runScheduledMotiveSync } from '@/lib/integrations/motive/sync';
import { BillingConfigError } from '@/lib/stripe/errors';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request) {
    const denied = authorizeCronRequest(request);
    if (denied) {
        return denied;
    }
    try {
        const result = await runScheduledMotiveSync('locations');
        return NextResponse.json({ ok: true, ...result });
    } catch (error) {
        if (error instanceof BillingConfigError) {
            return NextResponse.json({ ok: false, error: 'Supabase service role is not configured.' }, { status: 503 });
        }
        throw error;
    }
}
