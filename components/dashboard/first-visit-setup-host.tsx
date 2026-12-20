'use client';

import FirstVisitSetupModal from '@/components/dashboard/first-visit-setup-modal';
import type { TruckShareSetup } from '@/lib/onboarding/truck-share';
import { useState } from 'react';

export function FirstVisitSetupHost({ tenantId, initialSetup, showOnMount }: { tenantId: string; initialSetup: TruckShareSetup; showOnMount: boolean }) {
    const [open, setOpen] = useState(showOnMount);
    if (!open) {
        return null;
    }
    return <FirstVisitSetupModal tenantId={tenantId} initialSetup={initialSetup} onClosed={() => setOpen(false)} />;
}