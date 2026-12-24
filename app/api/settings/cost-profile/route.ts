import { calculateCostProfileMetrics } from '@/lib/cost-profile/calculations';
import { COST_PROFILE_DEFAULTS } from '@/lib/cost-profile/defaults';
import {
    costProfileToRow,
    mapCostProfileRow,
    mergeCostProfilePatch,
    parseCostProfilePatch,
    syncSoloAllOtherFromFleet,
} from '@/lib/cost-profile/schema';
import { requireVerifiedEmailApi } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

const SELECT_COLUMNS =
    'tenant_id, mode, monthly_miles, estimated_annual_miles, truck_trailer_payment_monthly, insurance_monthly, license_plates_monthly, permits_prepass_monthly, permits_annual, eld_software_monthly, fuel_monthly, food_monthly, freight_costs_monthly, maintenance_tires_monthly, misc_variable_monthly, fuel_price_per_gallon, fuel_mpg, maintenance_per_mile, tires_per_mile, driver_pay_per_mile, target_margin_percent, solo_all_other_per_mile';

async function assertTenantMember(supabase: ReturnType<typeof createClient>, tenantId: string) {
    const [member, admin] = await Promise.all([
        supabase.rpc('has_tenant_role', { p_tenant_id: tenantId, p_roles: ['tenant_owner', 'dispatcher'] }),
        supabase.rpc('is_platform_super_admin'),
    ]);
  return (!member.error && member.data === true) || (!admin.error && admin.data === true);
}

async function assertTenantOwner(supabase: ReturnType<typeof createClient>, tenantId: string) {
    const { data, error } = await supabase.rpc('has_tenant_role', { p_tenant_id: tenantId, p_roles: ['tenant_owner'] });
    return !error && data === true;
}

function responsePayload(profile: ReturnType<typeof mapCostProfileRow>, canEdit: boolean) {
    return {
        profile,
        metrics: calculateCostProfileMetrics(profile),
        canEdit,
    };
}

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
    if (!(await assertTenantMember(supabase, tenantId))) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { data, error } = await supabase.from('cost_profiles').select(SELECT_COLUMNS).eq('tenant_id', tenantId).maybeSingle();
    if (error) {
        return NextResponse.json({ error: 'Could not load cost profile.' }, { status: 500 });
    }

    let profile = mapCostProfileRow((data as Record<string, unknown> | null) ?? null);
    if (!data) {
        profile = { ...COST_PROFILE_DEFAULTS };
    }

    const canEdit = await assertTenantOwner(supabase, tenantId);
    return NextResponse.json(responsePayload(profile, canEdit), { headers: { 'cache-control': 'no-store' } });
}

export async function PATCH(request: Request) {
    const gate = await requireVerifiedEmailApi();
    if (gate.response) {
        return gate.response;
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    }

    const tenantId = typeof body === 'object' && body !== null && 'tenantId' in body ? String((body as { tenantId?: string }).tenantId ?? '').trim() : '';
    if (!tenantId) {
        return NextResponse.json({ error: 'Missing workspace.' }, { status: 400 });
    }

    const supabase = createClient();
    if (!(await assertTenantOwner(supabase, tenantId))) {
        return NextResponse.json({ error: 'You cannot update this workspace.' }, { status: 403 });
    }

    const { data: existing, error: loadError } = await supabase.from('cost_profiles').select(SELECT_COLUMNS).eq('tenant_id', tenantId).maybeSingle();
    if (loadError) {
        return NextResponse.json({ error: 'Could not load cost profile.' }, { status: 500 });
    }

    const current = mapCostProfileRow((existing as Record<string, unknown> | null) ?? null);
    const patchBody = typeof body === 'object' && body !== null ? { ...(body as Record<string, unknown>) } : {};
    delete patchBody.tenantId;

    const { data: patch, error: parseError } = parseCostProfilePatch(patchBody);
    if (parseError || !patch) {
        return NextResponse.json({ error: parseError ?? 'Invalid cost profile.' }, { status: 400 });
    }

    let profile = mergeCostProfilePatch(current, patch);
    if (patch.mode === 'fleet') {
        profile = syncSoloAllOtherFromFleet(profile);
    }

    const row = { tenant_id: tenantId, ...costProfileToRow(profile) };
    const { data: saved, error: saveError } = await supabase.from('cost_profiles').upsert(row, { onConflict: 'tenant_id' }).select(SELECT_COLUMNS).single();

    if (saveError) {
        return NextResponse.json({ error: 'Could not save cost profile.' }, { status: 500 });
    }

    profile = mapCostProfileRow((saved as Record<string, unknown>) ?? null);
    return NextResponse.json(responsePayload(profile, true));
}