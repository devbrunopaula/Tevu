import { syncUserTenantJwt } from '@/lib/auth/sync-tenant-jwt';
import { isValidWorkspaceSlug, workspaceSlugAvailabilityMessage } from '@/lib/onboarding/slug';
import { requireVerifiedEmailApi } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

export async function POST(request: Request) {
    const gate = await requireVerifiedEmailApi();
    if (gate.response) {
        return gate.response;
    }

    let body: { name?: string; slug?: string; action?: string; tenantId?: string };
    try {
        body = (await request.json()) as typeof body;
    } catch {
        return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    }

    const supabase = createClient();

    if (body.action === 'switch') {
        const tenantId = body.tenantId?.trim();
        if (!tenantId) {
            return NextResponse.json({ error: 'Choose a workspace.' }, { status: 400 });
        }
        const allowed = await supabase.rpc('has_tenant_role', { p_tenant_id: tenantId, p_roles: ['tenant_owner', 'dispatcher', 'driver'] });
        if (allowed.error || allowed.data !== true) {
            return NextResponse.json({ error: 'You are not a member of that workspace.' }, { status: 403 });
        }
        const updated = await supabase.from('user_profiles').update({ active_tenant_id: tenantId }).eq('id', gate.user.id);
        if (updated.error) {
            return NextResponse.json({ error: 'Could not switch workspace.' }, { status: 500 });
        }
        await syncUserTenantJwt(gate.user.id, tenantId);
        return NextResponse.json({ ok: true });
    }

    const name = body.name?.trim() ?? '';
    const slug = body.slug?.trim().toLowerCase() ?? '';
    if (!name || workspaceSlugAvailabilityMessage(slug) || !isValidWorkspaceSlug(slug)) {
        return NextResponse.json({ error: 'Enter a valid company name and workspace URL.' }, { status: 400 });
    }

    const created = await supabase.rpc('create_additional_workspace', { p_name: name, p_slug: slug });
    if (created.error) {
        const code = created.error.message.includes('enterprise') ? 'Upgrade to Enterprise to add another company workspace.' : 'Could not create workspace.';
        return NextResponse.json({ error: code }, { status: 400 });
    }

    const tenantId = created.data as string;
    await syncUserTenantJwt(gate.user.id, tenantId);
    return NextResponse.json({ tenantId, slug });
}