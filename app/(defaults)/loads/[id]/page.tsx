import LoadDetail from '@/components/loads/load-detail';
import { requireAccess } from '@/lib/auth/session';
import { isCreateLoadDraftStatus } from '@/lib/loads/create-form';
import { loadVisibleToActor, presentLoadDetail } from '@/lib/loads/detail';
import { isUuid } from '@/lib/loads/files';
import { getTenantLoad } from '@/lib/loads/queries';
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
    if (!result.load || isCreateLoadDraftStatus(result.load.status) || !loadVisibleToActor({ role: access.role, tenantId: access.tenant?.id ?? null }, result.tenantId)) {
        notFound();
    }

    const view = presentLoadDetail(
        {
            id: result.load.id,
            loadNumber: result.load.loadNumber,
            status: result.load.status,
            agentCode: result.load.agentCode,
            brokerOrAgent: result.load.brokerOrAgent,
            driverName: result.load.driverName,
            truckNumber: result.load.truckNumber,
            originCity: result.load.originCity,
            originState: result.load.originState,
            destinationCity: result.load.destinationCity,
            destinationState: result.load.destinationState,
            pickedUpAt: result.load.pickedUpAt ?? null,
            deliveredAt: result.load.deliveredAt ?? null,
            loadedMiles: result.load.loadedMiles,
            deadheadMiles: result.load.deadheadMiles ?? null,
            hazmat: result.load.hazmat === true,
            linehaulCents: result.load.linehaulCents,
            fscCents: result.load.fscCents,
            accessorialsCents: result.load.accessorialsCents,
            bcoSharePercent: result.load.bcoSharePercent,
            bcoGrossCents: result.load.bcoGrossCents,
            rpm: result.load.rpm,
            documents: result.load.documents,
        },
        access.role,
    );

    return <LoadDetail view={view} />;
};

export default LoadDetailPage;
