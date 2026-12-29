import { getAccessContext } from '@/lib/auth/session';
import { requireMarketplaceActor, type MarketplaceActor } from '@/lib/integrations/access';

export async function marketplaceActorFromSession(): Promise<
    { ok: true; actor: MarketplaceActor } | { ok: false; response: Response }
> {
    const access = await getAccessContext();
    if (!access.user || !access.role) {
        return { ok: false, response: Response.json({ error: 'Sign in to continue.' }, { status: 401 }) };
    }
    const gate = await requireMarketplaceActor({
        userId: access.user.id,
        role: access.role,
        tenantId: access.tenant?.id,
    });
    if (!gate.ok) {
        return { ok: false, response: Response.json({ error: gate.error }, { status: gate.status }) };
    }
    return { ok: true, actor: gate.actor };
}
