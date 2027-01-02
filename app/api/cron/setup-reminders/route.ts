import { authorizeCronRequest } from '@/lib/cron/authorize';
import { runSetupReminders } from '@/lib/setup-reminders/run';
import { BillingConfigError } from '@/lib/stripe/errors';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Daily setup checklist reminders (in-app bell + optional email).
 * @see lib/setup-reminders/README.md
 */
export async function GET(request: Request) {
    const denied = authorizeCronRequest(request);
    if (denied) {
        return denied;
    }

    try {
        const result = await runSetupReminders();
        return NextResponse.json(result);
    } catch (error) {
        if (error instanceof BillingConfigError) {
            return NextResponse.json({ ok: false, error: 'Supabase service role is not configured.' }, { status: 503 });
        }
        const message = error instanceof Error ? error.message : 'Setup reminders failed.';
        return NextResponse.json({ ok: false, error: message }, { status: 500 });
    }
}