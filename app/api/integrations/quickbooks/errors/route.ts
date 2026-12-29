import { NextResponse } from 'next/server';
import { denyHiddenIntegration, denyManage } from '@/lib/integrations/access';
import { markQuickBooksErrorSynced, retryQuickBooksError } from '@/lib/integrations/quickbooks/sync';
import { marketplaceActorFromSession } from '@/lib/integrations/session';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    const session = await marketplaceActorFromSession();
    if (!session.ok) {
        return session.response;
    }
    const hidden = denyHiddenIntegration(session.actor, 'quickbooks');
    if (hidden) {
        return NextResponse.json({ error: hidden.error }, { status: hidden.status });
    }
    const manage = denyManage(session.actor);
    if (manage) {
        return NextResponse.json({ error: manage.error }, { status: manage.status });
    }
    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    }
    const row = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
    const id = typeof row.id === 'string' ? row.id : '';
    const action = row.action === 'mark_synced' ? 'mark_synced' : 'retry';
    if (!id) {
        return NextResponse.json({ error: 'Missing review id.' }, { status: 400 });
    }
    try {
        if (action === 'mark_synced') {
            await markQuickBooksErrorSynced(session.actor.tenantId, id);
        } else {
            await retryQuickBooksError(session.actor.tenantId, id);
        }
        return NextResponse.json({ ok: true });
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not update that review.';
        return NextResponse.json({ error: message }, { status: 409 });
    }
}
