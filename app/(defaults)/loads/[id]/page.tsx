import LoadDetail from '@/components/loads/load-detail';
import { requireAccess } from '@/lib/auth/session';
import { isCreateLoadDraftStatus } from '@/lib/loads/create-form';
import { loadVisibleToActor, presentLoadDetail } from '@/lib/loads/detail';
import { isUuid } from '@/lib/loads/files';
import { listLoadStateMiles } from '@/lib/ifta/reports';
import { listDriverHos, listTruckPositions, positionForTruck } from '@/lib/integrations/motive/live';
import { getTenantLoad } from '@/lib/loads/queries';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import React from 'react';

export const metadata: Metadata = {
    title: 'Load',
};

const LoadDetailPage = async ({ params }: { params: { id: string } }) => {
    const access = await requireAccess('/loads');
    if (!isUuid(params.id)) {
        notFound();
    }
    const result = await getTenantLoad(params.id, { role: access.role, tenantId: access.tenant?.id ?? null });
    if (result.error) {
        return (
            <div className="panel">
                <p className="text-sm text-white-dark">{result.error}</p>
            </div>
        );
    }
    const load = result.load;
    if (!load || isCreateLoadDraftStatus(load.status) || !loadVisibleToActor({ role: access.role, tenantId: access.tenant?.id ?? null }, result.tenantId)) {
        notFound();
    }

    const view = presentLoadDetail(
        {
            id: load.id,
            loadNumber: load.loadNumber,
            status: load.status,
            agentCode: load.agentCode,
            brokerOrAgent: load.brokerOrAgent,
            driverName: load.driverName,
            truckNumber: load.truckNumber,
            originCity: load.originCity,
            originState: load.originState,
            destinationCity: load.destinationCity,
            destinationState: load.destinationState,
            pickedUpAt: load.pickedUpAt ?? null,
            deliveredAt: load.deliveredAt ?? null,
            loadedMiles: load.loadedMiles,
            deadheadMiles: load.deadheadMiles ?? null,
            hazmat: load.hazmat === true,
            linehaulCents: load.linehaulCents,
            fscCents: load.fscCents,
            accessorialsCents: load.accessorialsCents,
            bcoSharePercent: load.bcoSharePercent,
            bcoGrossCents: load.bcoGrossCents,
            rpm: load.rpm,
            documents: load.documents,
        },
        access.role,
    );
    const tenantId = result.tenantId ?? access.tenant?.id ?? null;
    if (tenantId) {
        const [positions, clocks, loadMiles] = await Promise.all([listTruckPositions(tenantId), listDriverHos(tenantId), listLoadStateMiles(tenantId, load.id)]);
        view.loadStateMiles = loadMiles.length > 0 ? loadMiles.map((row) => `${row.jurisdiction} ${row.miles.toFixed(1)} mi`).join(' · ') : null;
        const position = positionForTruck(positions, load.truckNumber);
        const hos = clocks.find((clock) => (clock.driverName ?? '').trim().toLowerCase() === (load.driverName ?? '').trim().toLowerCase()) ?? null;
        view.truckPosition = position
            ? `${position.description ?? `${position.lat.toFixed(3)}, ${position.lon.toFixed(3)}`}${position.speedMph != null ? ` · ${position.speedMph} mph` : ''}${position.heading != null ? ` · ${Math.round(position.heading)}°` : ''}`
            : null;
        view.driverHos = hos ? `Drive ${hos.driveHours ?? '—'}h · Shift ${hos.shiftHours ?? '—'}h · Cycle ${hos.cycleHours ?? '—'}h` : null;
        try {
            const admin = createServiceRoleClient();
            const { data } = await admin.from('loads').select('eld_miles_status, eld_loaded_miles, eld_deadhead_miles').eq('id', load.id).eq('tenant_id', tenantId).maybeSingle();
            if (data?.eld_miles_status === 'missing') {
                view.eldMiles = 'Missing ELD data';
            } else if (data?.eld_miles_status === 'ready') {
                const loaded = data.eld_loaded_miles == null ? 'Missing ELD data' : `${Number(data.eld_loaded_miles).toFixed(1)} loaded mi`;
                const deadhead = data.eld_deadhead_miles == null ? null : `${Number(data.eld_deadhead_miles).toFixed(1)} deadhead mi`;
                view.eldMiles = deadhead ? `${loaded} · ${deadhead}` : loaded;
            }
        } catch {
            view.eldMiles = null;
        }
    }

    return <LoadDetail view={view} />;
};

export default LoadDetailPage;
