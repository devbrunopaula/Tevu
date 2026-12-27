import type { AppRole } from '@/lib/auth/access';

export function canManageEquipmentFleet(role: AppRole | null | undefined): boolean {
    return role === 'platform_super_admin' || role === 'tenant_owner' || role === 'dispatcher';
}

export function canReadEquipment(role: AppRole | null | undefined): boolean {
    return canManageEquipmentFleet(role) || role === 'driver';
}

export function canLogEquipmentRepair(role: AppRole | null | undefined): boolean {
    return canReadEquipment(role);
}

export function canSubmitDvir(role: AppRole | null | undefined): boolean {
    return canReadEquipment(role);
}

export function canResolveDvir(role: AppRole | null | undefined): boolean {
    return canManageEquipmentFleet(role);
}

export function canDeleteEquipmentUnit(role: AppRole | null | undefined): boolean {
    return canManageEquipmentFleet(role);
}

export function canModifyPmSchedules(role: AppRole | null | undefined): boolean {
    return canManageEquipmentFleet(role);
}
