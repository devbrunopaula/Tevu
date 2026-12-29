import { NextResponse } from 'next/server';
import { denyHiddenIntegration, denyManage } from '@/lib/integrations/access';
import { parseQuickBooksSyncSettings } from '@/lib/integrations/quickbooks/settings';
import { marketplaceActorFromSession } from '@/lib/integrations/session';
import { getPublicIntegration, readQuickBooksSyncSettingsRaw, saveQuickBooksSyncSettings } from '@/lib/integrations/store';

export const dynamic = 'force-dynamic';

export async function GET() {
    const session = await marketplaceActorFromSession();
    if (!session.ok) {
        return session.response;
    }
    const hidden = denyHiddenIntegration(session.actor, 'quickbooks');
    if (hidden) {
        return NextResponse.json({ error: hidden.error }, { status: hidden.status });
    }
    const connection = await getPublicIntegration(session.actor.tenantId, 'quickbooks');
    const settings = parseQuickBooksSyncSettings(await readQuickBooksSyncSettingsRaw(session.actor.tenantId));
    return NextResponse.json({ connection, settings });
}

export async function PATCH(request: Request) {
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
    const current = parseQuickBooksSyncSettings(await readQuickBooksSyncSettingsRaw(session.actor.tenantId));
    const incoming = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
    const settings = parseQuickBooksSyncSettings({
        ...current,
        ...incoming,
        mappings: { ...current.mappings, ...(incoming.mappings && typeof incoming.mappings === 'object' ? incoming.mappings : {}) },
        companyPlan: current.companyPlan,
        classTracking: current.classTracking,
    });
    const saved = await saveQuickBooksSyncSettings(session.actor.tenantId, settings);
    if (!saved) {
        return NextResponse.json({ error: 'Connect QuickBooks before saving sync settings.' }, { status: 409 });
    }
    return NextResponse.json({ ok: true, connection: saved, settings });
}
