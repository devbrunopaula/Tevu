import { verifySetupReminderUnsubscribeToken } from '@/lib/setup-reminders/unsubscribe-token';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { BillingConfigError } from '@/lib/stripe/errors';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function unsubscribeHtml(title: string, body: string) {
    return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><title>${title}</title></head>
<body style="font-family: Helvetica, Arial, sans-serif; padding: 32px; color: #0e1726;">
  <h1 style="font-size: 20px;">${title}</h1>
  <p style="font-size: 15px; line-height: 1.5; color: #506690;">${body}</p>
  <p style="font-size: 11px; color: #888ea8;">© 2027 Tevu</p>
</body>
</html>`;
}

/** One-click opt-out for setup reminder emails (notification preference). */
export async function GET(request: Request) {
    const url = new URL(request.url);
    const token = url.searchParams.get('token')?.trim() ?? '';
    const userId = verifySetupReminderUnsubscribeToken(token);
    if (!userId) {
        return new NextResponse(unsubscribeHtml('Link expired', 'This unsubscribe link is invalid or has expired.'), {
            status: 400,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
    }

    let admin;
    try {
        admin = createServiceRoleClient();
    } catch (error) {
        if (error instanceof BillingConfigError) {
            return NextResponse.json({ ok: false, error: 'Service unavailable.' }, { status: 503 });
        }
        throw error;
    }

    const { error } = await admin.from('user_profiles').update({ setup_email_reminders: false }).eq('id', userId);
    if (error) {
        return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    return new NextResponse(
        unsubscribeHtml(
            'Unsubscribed',
            'You will no longer receive setup reminder emails. You can still finish setup from the app.',
        ),
        { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    );
}