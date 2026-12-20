import { truckShareSetupComplete, type TruckShareSetup } from '@/lib/onboarding/truck-share';
import { requireVerifiedEmailApi } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';
import { EQUIPMENT_TYPES } from '@/lib/onboarding/truck-share';

export async function GET(request: Request) {
    const gate = await requireVerifiedEmailApi();
    if (gate.response) {
        return gate.response;
    }
    const tenantId = new URL(request.url).searchParams.get('tenantId')?.trim();
    if (!tenantId) {
        return NextResponse.json({ error: 'Missing workspace.' }, { status: 400 });
    }
    const supabase = createClient();
    const allowed = await supabase.rpc('has_tenant_role', { p_tenant_id: tenantId, p_roles: ['tenant_owner'] });
    if (allowed.error || allowed.data !== true) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const { data, error } = await supabase.from('tenant_truck_setup').select('equipment_type, revenue_share_percent, setup_completed_at, dismissed_nudge_at').eq('tenant_id', tenantId).maybeSingle();
    if (error) {
        return NextResponse.json({ error: 'Could not load setup.' }, { status: 500 });
    }
    const setup: TruckShareSetup = {
        equipmentType: (data as { equipment_type?: string } | null)?.equipment_type ?? null,
        revenueSharePercent: (data as { revenue_share_percent?: number } | null)?.revenue_share_percent ?? null,
        setupCompletedAt: (data as { setup_completed_at?: string } | null)?.setup_completed_at ?? null,
        dismissedNudgeAt: (data as { dismissed_nudge_at?: string } | null)?.dismissed_nudge_at ?? null,
    };
    return NextResponse.json({ setup, complete: truckShareSetupComplete(setup) }, { headers: { 'cache-control': 'no-store' } });
}

export async function PATCH(request: Request) {
    const gate = await requireVerifiedEmailApi();
    if (gate.response) {
        return gate.response;
    }

    let body: { tenantId?: string; equipmentType?: string; revenueSharePercent?: number; complete?: boolean; dismissNudge?: boolean };
    try {
        body = (await request.json()) as typeof body;
    } catch {
        return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    }

    const tenantId = body.tenantId?.trim();
    if (!tenantId) {
        return NextResponse.json({ error: 'Missing workspace.' }, { status: 400 });
    }

    const supabase = createClient();
    const allowed = await supabase.rpc('has_tenant_role', { p_tenant_id: tenantId, p_roles: ['tenant_owner'] });
    if (allowed.error || allowed.data !== true) {
        return NextResponse.json({ error: 'You cannot update this workspace.' }, { status: 403 });
    }

    const patch: Record<string, unknown> = {};
    if (body.equipmentType) {
        if (!(EQUIPMENT_TYPES as readonly string[]).includes(body.equipmentType)) {
            return NextResponse.json({ error: 'Choose an equipment type.' }, { status: 400 });
        }
        patch.equipment_type = body.equipmentType;
    }
    if (typeof body.revenueSharePercent === 'number') {
        if (body.revenueSharePercent < 0 || body.revenueSharePercent > 100) {
            return NextResponse.json({ error: 'Enter a revenue share between 0 and 100.' }, { status: 400 });
        }
        patch.revenue_share_percent = body.revenueSharePercent;
    }
    if (body.dismissNudge) {
        patch.dismissed_nudge_at = new Date().toISOString();
    }
    if (body.complete) {
        patch.setup_completed_at = new Date().toISOString();
    }

    const updated = await supabase.from('tenant_truck_setup').upsert({ tenant_id: tenantId, ...patch }, { onConflict: 'tenant_id' });
    if (updated.error) {
        return NextResponse.json({ error: 'Could not save truck setup.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
}