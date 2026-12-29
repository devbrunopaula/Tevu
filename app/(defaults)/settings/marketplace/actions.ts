'use server';

import { requireAccess } from '@/lib/auth/session';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { revalidatePath } from 'next/cache';

export async function confirmMotiveVehicleMove(reviewId: string, unitId: string): Promise<{ ok: true } | { ok: false; error: string }> {
    const access = await requireAccess('/settings/marketplace');
    if (!access.tenant || access.role !== 'tenant_owner') {
        return { ok: false, error: 'Only the company owner can move a Motive vehicle.' };
    }
    const admin = createServiceRoleClient();
    const { data: review } = await admin
        .from('motive_match_reviews')
        .select('id, kind, motive_id, reason, status')
        .eq('tenant_id', access.tenant.id)
        .eq('id', reviewId)
        .maybeSingle();
    if (!review || review.kind !== 'truck' || review.status !== 'open') {
        return { ok: false, error: 'That review is no longer open.' };
    }
    const motiveId = String(review.motive_id);
    const { data: current } = await admin.from('equipment_units').select('id').eq('tenant_id', access.tenant.id).eq('motive_vehicle_id', motiveId).maybeSingle();
    if (current?.id && current.id !== unitId) {
        await admin
            .from('equipment_units')
            .update({ motive_vehicle_id: null, source: 'manual', external_id: null })
            .eq('id', current.id)
            .eq('tenant_id', access.tenant.id);
    }
    const { error } = await admin
        .from('equipment_units')
        .update({ motive_vehicle_id: motiveId, source: 'motive', external_id: motiveId })
        .eq('id', unitId)
        .eq('tenant_id', access.tenant.id);
    if (error) {
        return { ok: false, error: error.message };
    }
    await admin.from('motive_vehicle_moves').insert({
        tenant_id: access.tenant.id,
        motive_vehicle_id: motiveId,
        from_unit_id: current?.id ?? null,
        to_unit_id: unitId,
        confirmed_by: access.user?.id ?? null,
    });
    await admin.from('motive_match_reviews').update({ status: 'resolved' }).eq('id', reviewId).eq('tenant_id', access.tenant.id);
    revalidatePath('/settings/marketplace/motive');
    revalidatePath('/equipment');
    return { ok: true };
}
