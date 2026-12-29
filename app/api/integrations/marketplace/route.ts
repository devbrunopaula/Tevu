import { NextResponse } from 'next/server';
import { visibleIntegrations } from '@/lib/integrations/registry';
import { marketplaceActorFromSession } from '@/lib/integrations/session';
import { listPublicIntegrations } from '@/lib/integrations/store';
import { motiveIsConfigured } from '@/lib/integrations/motive/config';

export const dynamic = 'force-dynamic';

export async function GET() {
    const session = await marketplaceActorFromSession();
    if (!session.ok) {
        return session.response;
    }
    const items = visibleIntegrations({ role: session.actor.role, operatingMode: session.actor.operatingMode });
    let connections: Awaited<ReturnType<typeof listPublicIntegrations>> = [];
    try {
        connections = await listPublicIntegrations(session.actor.tenantId);
    } catch {
        connections = [];
    }
    return NextResponse.json({
        items,
        connections: connections.map((row) => ({
            provider: row.provider,
            status: row.status,
            companyName: row.externalCompanyName,
            lastSyncedAt: row.lastSyncedAt,
        })),
        motiveConfigured: motiveIsConfigured(),
        canManage: session.actor.role === 'tenant_owner' || session.actor.role === 'platform_super_admin',
        operatingMode: session.actor.operatingMode,
    });
}
