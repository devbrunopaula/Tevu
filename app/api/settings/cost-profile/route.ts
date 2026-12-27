import { loadCostProfileAutoSources } from '@/lib/cost-profile/auto-sources';
import { calculateCostProfileMetrics } from '@/lib/cost-profile/calculations';
import { COST_PROFILE_DEFAULTS } from '@/lib/cost-profile/defaults';
import { applyFuelAutoSources } from '@/lib/cost-profile/fuel-locks';
import {
    COST_PROFILE_SELECT_COLUMNS,
    costProfileToRow,
    mapCostProfileRow,
    mergeCostProfilePatch,
    parseCostProfilePatch,
    syncSoloAllOtherFromFleet,
} from '@/lib/cost-profile/schema';
import { requireVerifiedEmailApi } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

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

function responsePayload(profile: ReturnType<typeof mapCostProfileRow>, canEdit: boolean, auto: Awaited<ReturnType<typeof loadCostProfileAutoSources>>) {
    const live = applyFuelAutoSources(profile, auto);
    return {
        profile: live,
        metrics: calculateCostProfileMetrics(live),
        canEdit,
        auto,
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

    const { data, error } = await supabase.from('cost_profiles').select(COST_PROFILE_SELECT_COLUMNS).eq('tenant_id', tenantId).maybeSingle();
    if (error) {
        return NextResponse.json({ error: 'Could not load cost profile.' }, { status: 500 });
    }

    let profile = mapCostProfileRow((data as Record<string, unknown> | null) ?? null);
    if (!data) {
        profile = { ...COST_PROFILE_DEFAULTS };
    }

    const [canEdit, auto] = await Promise.all([assertTenantOwner(supabase, tenantId), loadCostProfileAutoSources(tenantId)]);
    return NextResponse.json(responsePayload(profile, canEdit, auto), { headers: { 'cache-control': 'no-store' } });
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

    const { data: existing, error: loadError } = await supabase.from('cost_profiles').select(COST_PROFILE_SELECT_COLUMNS).eq('tenant_id', tenantId).maybeSingle();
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

    const auto = await loadCostProfileAutoSources(tenantId);
    let profile = mergeCostProfilePatch(current, patch);
    profile = applyFuelAutoSources(profile, auto);
    profile = mergeCostProfilePatch(profile, {
        ...patch,
        fuelPricePerGallon: profile.fuelPricePerGallon,
        fuelMpg: profile.fuelMpg,
        monthlyGallons: profile.monthlyGallons,
        fuelMonthly: profile.fuelMonthly,
    });
    profile = syncSoloAllOtherFromFleet(profile);

    const row = { tenant_id: tenantId, ...costProfileToRow(profile) };
    const { data: saved, error: saveError } = await supabase.from('cost_profiles').upsert(row, { onConflict: 'tenant_id' }).select(COST_PROFILE_SELECT_COLUMNS).single();

    if (saveError) {
        return NextResponse.json({ error: 'Could not save cost profile.' }, { status: 500 });
    }

    profile = mapCostProfileRow((saved as Record<string, unknown>) ?? null);
    return NextResponse.json(responsePayload(profile, true, auto));
}
