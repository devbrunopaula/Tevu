import { FirstVisitSetupHost } from '@/components/dashboard/first-visit-setup-host';
import { mapTruckSetupRow, shouldShowFirstVisitSetupModal, type TruckShareSetup } from '@/lib/onboarding/truck-share';
import { createClient } from '@/lib/supabase/server';

const SELECT_COLUMNS =
    'company_address, city, base_state, zip_code, mc_number, usdot_number, truck_unit_number, trailer_mode, trailer_number, equipment_type, revenue_share_percent, setup_completed_at, dismissed_nudge_at';

function blankToNull(value: string | undefined | null): string | null {
    const trimmed = (value ?? '').trim();
    return trimmed ? trimmed : null;
}

async function mergeProfilePrefill(setup: TruckShareSetup, userId: string): Promise<TruckShareSetup> {
    const supabase = createClient();
    const { data } = await supabase
        .from('user_profiles')
        .select('address, city, location, zip_code, unit_number, trailer_number')
        .eq('id', userId)
        .maybeSingle();
    const profile = data as {
        address?: string | null;
        city?: string | null;
        location?: string | null;
        zip_code?: string | null;
        unit_number?: string | null;
        trailer_number?: string | null;
    } | null;
    if (!profile) {
        return setup;
    }
    return {
        ...setup,
        companyAddress: setup.companyAddress ?? blankToNull(profile.address),
        city: setup.city ?? blankToNull(profile.city),
        baseState: setup.baseState ?? blankToNull(profile.location),
        zipCode: setup.zipCode ?? blankToNull(profile.zip_code),
        truckUnitNumber: setup.truckUnitNumber ?? blankToNull(profile.unit_number),
        trailerNumber: setup.trailerNumber ?? blankToNull(profile.trailer_number),
    };
}

export async function DashboardFirstVisitSetup({ tenantId, userId }: { tenantId: string; userId: string }) {
    const supabase = createClient();
    const { data } = await supabase.from('tenant_truck_setup').select(SELECT_COLUMNS).eq('tenant_id', tenantId).maybeSingle();
    let setup = mapTruckSetupRow((data as Record<string, unknown> | null) ?? null);
    setup = await mergeProfilePrefill(setup, userId);
    const showOnMount = shouldShowFirstVisitSetupModal(setup);
    if (!showOnMount) {
        return null;
    }
    return <FirstVisitSetupHost tenantId={tenantId} initialSetup={setup} showOnMount />;
}