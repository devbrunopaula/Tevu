import { syncUserTenantJwt } from '@/lib/auth/sync-tenant-jwt';
import { stampSignInSession, SessionStampError } from '@/lib/auth/active-session-server';
import { requireVerifiedEmailApi } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

export async function POST() {
    const gate = await requireVerifiedEmailApi();
    if (gate.response) {
        return gate.response;
    }

    const supabase = createClient();
    const completed = await supabase.rpc('complete_onboarding_from_draft');
    if (completed.error) {
        const message = completed.error.message.includes('unavailable')
            ? 'That workspace URL is no longer available. Update it in onboarding.'
            : completed.error.message.includes('finish truck setup')
              ? 'Finish truck and company setup before launching.'
              : completed.error.message.includes('no onboarding draft')
                ? 'Start onboarding again from the workspace step.'
                : 'Could not finish onboarding. Try again.';
        return NextResponse.json({ error: message }, { status: 400 });
    }

    const tenantId = completed.data as string;
    try {
        const { createServiceRoleClient } = await import('@/lib/supabase/service-role');
        const service = createServiceRoleClient();
        const settings = await service.from('platform_settings').select('signup_approval_required').eq('id', true).maybeSingle();
        if ((settings.data as { signup_approval_required?: boolean } | null)?.signup_approval_required) {
            await service.from('tenants').update({ status: 'pending' }).eq('id', tenantId);
        }
    } catch {
        // Approval is applied when platform settings are available.
    }
    try {
        await syncUserTenantJwt(gate.user.id, tenantId);
    } catch {
        return NextResponse.json({ error: 'Workspace created but session could not be updated. Sign in again.' }, { status: 503 });
    }

    try {
        await stampSignInSession(supabase);
    } catch (caught) {
        const status = caught instanceof SessionStampError ? caught.status : 503;
        return NextResponse.json({ error: 'Workspace created but session could not be started.' }, { status });
    }

    const { data: tenant } = await supabase.from('tenants').select('slug').eq('id', tenantId).maybeSingle();

    return NextResponse.json({ ok: true, tenantId, slug: tenant?.slug ?? null }, { headers: { 'cache-control': 'no-store' } });
}