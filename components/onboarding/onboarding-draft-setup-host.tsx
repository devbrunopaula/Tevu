'use client';

import FirstVisitSetupModal from '@/components/dashboard/first-visit-setup-modal';
import type { TruckShareSetup } from '@/lib/onboarding/truck-share';

export function OnboardingDraftSetupHost({ initialSetup }: { initialSetup: TruckShareSetup }) {
    return <FirstVisitSetupModal initialSetup={initialSetup} persistence="draft" onClosed={() => undefined} />;
}