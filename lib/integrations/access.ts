import type { AppRole } from '@/lib/auth/access';
import { canManageIntegrations, canSeeMarketplace, canOpenIntegration } from '@/lib/integrations/registry';
import { parseOperatingMode, type OperatingMode } from '@/lib/integrations/operating-mode';
import { createClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export type MarketplaceActor = {
    userId: string;
    role: AppRole;
    tenantId: string;
    operatingMode: OperatingMode;
};

export async function loadOperatingMode(tenantId: string): Promise<OperatingMode> {
    try {
        const admin = createServiceRoleClient();
        const { data } = await admin.from('tenants').select('operating_mode').eq('id', tenantId).maybeSingle();
        return parseOperatingMode(data?.operating_mode);
    } catch {
        const supabase = createClient();
        const { data } = await supabase.from('tenants').select('operating_mode').eq('id', tenantId).maybeSingle();
        return parseOperatingMode(data?.operating_mode);
    }
}

export async function requireMarketplaceActor(input: {
    userId: string;
    role: AppRole | null;
    tenantId: string | null | undefined;
}): Promise<{ ok: true; actor: MarketplaceActor } | { ok: false; status: number; error: string }> {
    if (!input.role || !canSeeMarketplace(input.role)) {
        return { ok: false, status: 403, error: 'Marketplace is not available for this account.' };
    }
    if (!input.tenantId) {
        return { ok: false, status: 403, error: 'Choose a workspace to open Marketplace.' };
    }
    const operatingMode = await loadOperatingMode(input.tenantId);
    return {
        ok: true,
        actor: { userId: input.userId, role: input.role, tenantId: input.tenantId, operatingMode },
    };
}

export function denyHiddenIntegration(actor: MarketplaceActor, slug: string): { status: number; error: string } | null {
    if (!canOpenIntegration({ slug, role: actor.role, operatingMode: actor.operatingMode })) {
        return { status: 404, error: 'Integration not found.' };
    }
    return null;
}

export function denyManage(actor: MarketplaceActor): { status: number; error: string } | null {
    if (!canManageIntegrations(actor.role)) {
        return { status: 403, error: 'Only the company owner can change this connection.' };
    }
    return null;
}
