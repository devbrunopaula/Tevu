import { createClient } from '@/lib/supabase/server';
import { requireVerifiedEmailApi } from '@/lib/auth/session';
import { NextResponse } from 'next/server';

export async function POST() {
    const gate = await requireVerifiedEmailApi();
    if (gate.response) {
        return gate.response;
    }

    const supabase = createClient();
    const { data: membership, error } = await supabase
        .from('tenant_memberships')
        .select('tenant_id, role')
        .eq('user_id', gate.user.id)
        .eq('status', 'active')
        .eq('role', 'tenant_owner')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

    if (error || !membership) {
        return NextResponse.json({ error: 'Create a workspace first.' }, { status: 403 });
    }

    const tenantId = (membership as { tenant_id: string }).tenant_id;
    const updated = await supabase
        .from('tenant_memberships')
        .update({ onboarding_launch_completed_at: new Date().toISOString() })
        .eq('user_id', gate.user.id)
        .eq('tenant_id', tenantId);

    if (updated.error) {
        return NextResponse.json({ error: 'Could not save launch progress.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
}