import TruckShareNudge from '@/components/dashboard/truck-share-nudge';
import { shouldShowTruckShareNudge, type TruckShareSetup } from '@/lib/onboarding/truck-share';
import { createClient } from '@/lib/supabase/server';

export async function DashboardTruckShareNudge({ tenantId, subscriptionStatus }: { tenantId: string; subscriptionStatus: string | null }) {
    const supabase = createClient();
    const { data } = await supabase.from('tenant_truck_setup').select('equipment_type, revenue_share_percent, setup_completed_at, dismissed_nudge_at').eq('tenant_id', tenantId).maybeSingle();
    const setup: TruckShareSetup = {
        equipmentType: (data as { equipment_type?: string } | null)?.equipment_type ?? null,
        revenueSharePercent: (data as { revenue_share_percent?: number } | null)?.revenue_share_percent ?? null,
        setupCompletedAt: (data as { setup_completed_at?: string } | null)?.setup_completed_at ?? null,
        dismissedNudgeAt: (data as { dismissed_nudge_at?: string } | null)?.dismissed_nudge_at ?? null,
    };
    if (!shouldShowTruckShareNudge({ status: subscriptionStatus, setup })) {
        return null;
    }
    return <TruckShareNudge tenantId={tenantId} />;
}