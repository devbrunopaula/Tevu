export const EQUIPMENT_TYPES = ['Dry Van', 'Flatbed', 'Step Deck', 'Reefer', 'RGN', 'Box Truck', 'Power Only'] as const;

export type EquipmentType = (typeof EQUIPMENT_TYPES)[number];

export type TruckShareSetup = {
    equipmentType: string | null;
    revenueSharePercent: number | null;
    setupCompletedAt: string | null;
    dismissedNudgeAt: string | null;
};

export function truckShareSetupComplete(setup: TruckShareSetup | null | undefined): boolean {
    if (!setup?.setupCompletedAt) {
        return false;
    }
    return Boolean(setup.equipmentType?.trim() && setup.revenueSharePercent != null && setup.revenueSharePercent >= 0 && setup.revenueSharePercent <= 100);
}

export function shouldShowTruckShareNudge(input: {
    status: string | null;
    setup: TruckShareSetup | null;
}): boolean {
    if (input.status !== 'trialing') {
        return false;
    }
    if (truckShareSetupComplete(input.setup)) {
        return false;
    }
    if (input.setup?.dismissedNudgeAt) {
        return false;
    }
    return true;
}

export function paidConversionBlockedWithoutTruckShare(input: {
    convertingToPaid: boolean;
    setup: TruckShareSetup | null;
}): boolean {
    return input.convertingToPaid && !truckShareSetupComplete(input.setup);
}