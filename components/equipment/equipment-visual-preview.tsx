'use client';

import { EquipmentBoard } from '@/components/equipment/equipment-board';
import { FIXTURE_DVIRS, FIXTURE_LOGS, FIXTURE_SCHEDULES, FIXTURE_TODAY, FIXTURE_UNITS } from '@/lib/equipment/fixture';

export function EquipmentVisualPreview() {
    return (
        <EquipmentBoard
            units={FIXTURE_UNITS}
            logs={FIXTURE_LOGS}
            schedules={FIXTURE_SCHEDULES}
            dvirs={FIXTURE_DVIRS}
            error={null}
            companyName="Demo Carrier"
            role="tenant_owner"
            today={FIXTURE_TODAY}
            preview
        />
    );
}
