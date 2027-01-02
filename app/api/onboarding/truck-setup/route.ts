import { signedCompanyLogoUrl } from '@/lib/account/company-logo-url';
import { mapTruckSetupRow, truckShareSetupComplete, type TruckShareSetup } from '@/lib/onboarding/truck-share';
import { buildTruckSetupPatch, validateTruckSetupCompleteBody, type TruckSetupPatchBody } from '@/lib/onboarding/truck-setup-patch';
import { requireVerifiedEmailApi } from '@/lib/auth/session';
import { recordTenantActivity } from '@/lib/activity/tenant';
import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

const SELECT_COLUMNS =
    'company_address, city, base_state, zip_code, company_phone, company_email, logo_path, mc_number, usdot_number, truck_unit_number, trailer_mode, trailer_number, equipment_type, revenue_share_percent, setup_completed_at, dismissed_nudge_at, week_start_day';

type PatchBody = TruckSetupPatchBody & { tenantId?: string; operatingMode?: string };

function blankToNull(value: string | undefined | null): string | null {
    const trimmed = (value ?? '').trim();
    return trimmed ? trimmed : null;
}

async function loadProfilePrefill(supabase: ReturnType<typeof createClient>, userId: string) {
    const { data } = await supabase
        .from('user_profiles')
        .select('address, city, location, zip_code, unit_number, trailer_number')
        .eq('id', userId)
        .maybeSingle();
    return data as {
        address?: string | null;
        city?: string | null;
        location?: string | null;
        zip_code?: string | null;
        unit_number?: string | null;
        trailer_number?: string | null;
    } | null;
}

function mergeSetupWithProfile(setup: TruckShareSetup, profile: Awaited<ReturnType<typeof loadProfilePrefill>>): TruckShareSetup {
    if (!profile) {
        return setup;
    }
    return {
        ...setup,
        companyAddress: setup.companyAddress ?? blankToNull(profile.address ?? undefined),
        city: setup.city ?? blankToNull(profile.city ?? undefined),
        baseState: setup.baseState ?? blankToNull(profile.location ?? undefined),
        zipCode: setup.zipCode ?? blankToNull(profile.zip_code ?? undefined),
        truckUnitNumber: setup.truckUnitNumber ?? blankToNull(profile.unit_number ?? undefined),
        trailerNumber: setup.trailerNumber ?? blankToNull(profile.trailer_number ?? undefined),
    };
}

async function assertTenantOwner(supabase: ReturnType<typeof createClient>, tenantId: string) {
    const allowed = await supabase.rpc('has_tenant_role', { p_tenant_id: tenantId, p_roles: ['tenant_owner'] });
    return !allowed.error && allowed.data === true;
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
    if (!(await assertTenantOwner(supabase, tenantId))) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const [{ data, error }, tenantRow] = await Promise.all([
        supabase.from('tenant_truck_setup').select(SELECT_COLUMNS).eq('tenant_id', tenantId).maybeSingle(),
        supabase.from('tenants').select('name, operating_mode').eq('id', tenantId).maybeSingle(),
    ]);
    if (error) {
        return NextResponse.json({ error: 'Could not load setup.' }, { status: 500 });
    }
    let setup = mapTruckSetupRow((data as Record<string, unknown> | null) ?? null);
    if (gate.user?.id) {
        const profile = await loadProfilePrefill(supabase, gate.user.id);
        setup = mergeSetupWithProfile(setup, profile);
    }
    const companyName = blankToNull(typeof tenantRow.data?.name === 'string' ? tenantRow.data.name : null);
    const operatingMode = tenantRow.data?.operating_mode === 'own_authority' ? 'own_authority' : 'leased_on';
    const logoUrl = await signedCompanyLogoUrl(tenantId, setup.logoPath);
    return NextResponse.json({ setup, companyName, logoUrl, operatingMode, complete: truckShareSetupComplete(setup) }, { headers: { 'cache-control': 'no-store' } });
}

export async function PATCH(request: Request) {
    const gate = await requireVerifiedEmailApi();
    if (gate.response) {
        return gate.response;
    }

    let body: PatchBody;
    try {
        body = (await request.json()) as PatchBody;
    } catch {
        return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    }

    const tenantId = body.tenantId?.trim();
    if (!tenantId) {
        return NextResponse.json({ error: 'Missing workspace.' }, { status: 400 });
    }

    const supabase = createClient();
    if (!(await assertTenantOwner(supabase, tenantId))) {
        return NextResponse.json({ error: 'You cannot update this workspace.' }, { status: 403 });
    }

    const { patch, error: buildError } = buildTruckSetupPatch(body);
    if (buildError) {
        return NextResponse.json({ error: buildError }, { status: 400 });
    }

    const completeError = validateTruckSetupCompleteBody(body);
    if (completeError) {
        return NextResponse.json({ error: completeError }, { status: 400 });
    }

    if (body.companyName !== undefined) {
        const name = body.companyName.trim();
        if (!name || name.length > 160) {
            return NextResponse.json({ error: 'Enter a company name of 160 characters or fewer.' }, { status: 400 });
        }
        const renamed = await supabase.rpc('update_workspace_company_name', { p_tenant_id: tenantId, p_name: name });
        if (renamed.error) {
            return NextResponse.json({ error: 'Could not update company name.' }, { status: 500 });
        }
    }

    if (body.operatingMode !== undefined) {
        if (body.operatingMode !== 'own_authority' && body.operatingMode !== 'leased_on') {
            return NextResponse.json({ error: 'Choose own authority or leased-on.' }, { status: 400 });
        }
        const modeSaved = await supabase.rpc('update_workspace_operating_mode', { p_tenant_id: tenantId, p_mode: body.operatingMode });
        if (modeSaved.error) {
            return NextResponse.json({ error: 'Could not update operating mode.' }, { status: 500 });
        }
    }

    if (Object.keys(patch).length === 0 && body.companyName === undefined && body.operatingMode === undefined) {
        return NextResponse.json({ error: 'Nothing to update.' }, { status: 400 });
    }

    if (Object.keys(patch).length > 0) {
        const updated = await supabase.from('tenant_truck_setup').upsert({ tenant_id: tenantId, ...patch }, { onConflict: 'tenant_id' });
        if (updated.error) {
            return NextResponse.json({ error: 'Could not save truck setup.' }, { status: 500 });
        }
    }

    await recordTenantActivity({
        tenantId,
        area: 'settings',
        action: 'settings.updated',
        summary: 'Updated company settings',
        entityType: 'settings',
        entityId: tenantId,
        after: { company_name: body.companyName ?? null, operating_mode: body.operatingMode ?? null },
    });
    return NextResponse.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
}