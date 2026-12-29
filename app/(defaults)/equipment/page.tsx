import { EquipmentBoard } from '@/components/equipment/equipment-board';
import { requireAccess } from '@/lib/auth/session';
import { listEquipmentBoard } from '@/lib/equipment/queries';
import { motiveFeedLocks } from '@/lib/integrations/motive/locks';
import { listFaultAlerts } from '@/lib/integrations/motive/live';
import { Metadata } from 'next';
import React from 'react';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
    title: 'Equipment & Maintenance',
};

const EquipmentPage = async () => {
    const access = await requireAccess('/equipment');
    const listed = access.tenant
        ? await listEquipmentBoard(access.tenant.id)
        : { units: [], logs: [], schedules: [], dvirs: [], error: null };

    return (
        <EquipmentBoard
            units={listed.units}
            logs={listed.logs}
            schedules={listed.schedules}
            dvirs={listed.dvirs}
            error={listed.error}
            companyName={access.tenant?.name ?? 'Your company'}
            role={access.role}
            today={new Date().toISOString().slice(0, 10)}
            faultAlerts={access.tenant ? await listFaultAlerts(access.tenant.id) : []}
            vehiclesLocked={access.tenant ? (await motiveFeedLocks(access.tenant.id)).vehicles : false}
        />
    );
};

export default EquipmentPage;
