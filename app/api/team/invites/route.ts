import { inviteRoleToMembershipRole, INVITE_UI_ROLES, type InviteUiRole } from '@/lib/onboarding/invite-roles';
import { requireVerifiedEmailApi } from '@/lib/auth/session';
import { recordTenantActivity } from '@/lib/activity/tenant';
import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

const ROLES = new Set(INVITE_UI_ROLES);

export async function POST(request: Request) {
    const gate = await requireVerifiedEmailApi();
    if (gate.response) {
        return gate.response;
    }

    let body: { tenantId?: string; mode?: string; email?: string; role?: InviteUiRole; message?: string | null };
    try {
        body = (await request.json()) as typeof body;
    } catch {
        return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    }

    const tenantId = body.tenantId?.trim();
    const mode = body.mode;
    const role = body.role;
    if (!tenantId || !mode || !role || !ROLES.has(role)) {
        return NextResponse.json({ error: 'Missing invite details.' }, { status: 400 });
    }

    const supabase = createClient();
    const allowed = await supabase.rpc('has_tenant_role', {
        p_tenant_id: tenantId,
        p_roles: ['tenant_owner'],
    });
    if (allowed.error || allowed.data !== true) {
        return NextResponse.json({ error: 'You cannot invite for this workspace.' }, { status: 403 });
    }

    const membershipRole = inviteRoleToMembershipRole(role);

    if (mode === 'email') {
        const email = body.email?.trim().toLowerCase();
        if (!email || !email.includes('@')) {
            return NextResponse.json({ error: 'Enter a valid email.' }, { status: 400 });
        }
        const inserted = await supabase
            .from('tenant_invites')
            .insert({
                tenant_id: tenantId,
                created_by: gate.user.id,
                invited_email: email,
                invite_role: role,
                message: body.message ?? null,
                status: 'pending',
            })
            .select('id')
            .single();
        if (inserted.error) {
            return NextResponse.json({ error: 'Could not send the invite.' }, { status: 500 });
        }
        void membershipRole;
        await recordTenantActivity({
            tenantId,
            area: 'users',
            action: 'user.invited',
            summary: `Invited ${email} as ${role}`,
            entityType: 'invite',
            entityId: (inserted.data as { id: string } | null)?.id ?? null,
            after: { email, role },
        });
        return NextResponse.json({ ok: true });
    }

    if (mode === 'link') {
        const inserted = await supabase
            .from('tenant_invites')
            .insert({
                tenant_id: tenantId,
                created_by: gate.user.id,
                invited_email: null,
                invite_role: role,
                status: 'pending',
            })
            .select('invite_token')
            .single();
        if (inserted.error || !inserted.data) {
            return NextResponse.json({ error: 'Could not create a link.' }, { status: 500 });
        }
        await recordTenantActivity({
            tenantId,
            area: 'users',
            action: 'user.invited',
            summary: `Created an invite link for ${role}`,
            entityType: 'invite',
            after: { role, mode: 'link' },
        });
        const token = (inserted.data as { invite_token: string }).invite_token;
        const origin = new URL(request.url).origin;
        return NextResponse.json({ link: `${origin}/auth/signup?invite=${encodeURIComponent(token)}` });
    }

    return NextResponse.json({ error: 'Unknown invite mode.' }, { status: 400 });
}