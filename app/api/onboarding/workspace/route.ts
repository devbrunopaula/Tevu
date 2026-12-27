import { syncUserTenantJwt } from '@/lib/auth/sync-tenant-jwt';
import { isValidWorkspaceSlug, workspaceSlugAvailabilityMessage } from '@/lib/onboarding/slug';
import { requireVerifiedEmailApi } from '@/lib/auth/session';
import { stampSignInSession, SessionStampError } from '@/lib/auth/active-session-server';
import type { SubscriptionPlanTier } from '@/lib/billing/subscription';
import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

const PLANS = new Set<SubscriptionPlanTier>(['solo', 'fleet', 'enterprise']);

export async function POST(request: Request) {
    const gate = await requireVerifiedEmailApi();
    if (gate.response) {
        return gate.response;
    }

    let body: { name?: string; slug?: string; planTier?: string };
    try {
        body = (await request.json()) as typeof body;
    } catch {
        return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    }

    const name = body.name?.trim() ?? '';
    const slug = body.slug?.trim().toLowerCase() ?? '';
    const planTier = body.planTier as SubscriptionPlanTier;
    if (!name || name.length < 2) {
        return NextResponse.json({ error: 'Enter your company legal name.' }, { status: 400 });
    }
    if (workspaceSlugAvailabilityMessage(slug) || !isValidWorkspaceSlug(slug)) {
        return NextResponse.json({ error: 'Choose an available workspace URL.' }, { status: 400 });
    }
    if (!PLANS.has(planTier)) {
        return NextResponse.json({ error: 'Choose a plan.' }, { status: 400 });
    }

    const supabase = createClient();
    const created = await supabase.rpc('create_onboarding_workspace', {
        p_name: name,
        p_slug: slug,
        p_plan_tier: planTier,
    });
    if (created.error) {
        const message = created.error.message.includes('unavailable') ? 'That workspace URL is taken.' : 'Could not create your workspace.';
        return NextResponse.json({ error: message }, { status: 400 });
    }

    const tenantId = created.data as string;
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

    return NextResponse.json({ tenantId, slug }, { headers: { 'cache-control': 'no-store' } });
}