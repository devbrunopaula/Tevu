import { NextResponse } from 'next/server';
import { applyQuickBooksWebhookPayment } from '@/lib/integrations/quickbooks/sync';
import { quickBooksWebhookSignatureMatches } from '@/lib/integrations/quickbooks/webhook-signature';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export async function POST(request: Request) {
    const verifier = process.env.QUICKBOOKS_WEBHOOK_VERIFIER_TOKEN?.trim() ?? '';
    const rawBody = await request.text();
    if (verifier && !quickBooksWebhookSignatureMatches(rawBody, verifier, request.headers.get('intuit-signature'))) {
        return NextResponse.json({ error: 'Invalid signature.' }, { status: 403 });
    }

    let payload: unknown;
    try {
        payload = JSON.parse(rawBody) as unknown;
    } catch {
        return NextResponse.json({ error: 'Invalid payload.' }, { status: 400 });
    }
    const body = asRecord(payload);
    const notifications = Array.isArray(body?.eventNotifications) ? body.eventNotifications : [];
    const admin = createServiceRoleClient();
    for (const notification of notifications) {
        const row = asRecord(notification);
        const realmId = typeof row?.realmId === 'string' ? row.realmId : null;
        if (!realmId) {
            continue;
        }
        const { data } = await admin
            .from('tenant_integrations')
            .select('tenant_id')
            .eq('provider', 'quickbooks')
            .eq('external_company_id', realmId)
            .eq('status', 'connected')
            .limit(2);
        if (!data || data.length !== 1) {
            continue;
        }
        try {
            await applyQuickBooksWebhookPayment(String(data[0]?.tenant_id));
        } catch {
            // Acknowledge the webhook so Intuit does not retry a company that needs reconnect.
        }
    }
    return NextResponse.json({ ok: true });
}
