import type { AppRole } from '@/lib/auth/access';
import type { SettlementRecord } from '@/lib/settlements/types';

export function canManageSettlements(role: AppRole | null | undefined): boolean {
    return role === 'platform_super_admin' || role === 'tenant_owner' || role === 'dispatcher';
}

export function canViewOwnPay(role: AppRole | null | undefined): boolean {
    return role === 'driver';
}

export function canAccessSettlementsOffice(role: AppRole | null | undefined): boolean {
    return canManageSettlements(role);
}

export function settlementVisibleToActor(
    settlement: Pick<SettlementRecord, 'tenantId' | 'driverUserId'>,
    actor: { role: AppRole | null; tenantId: string | null; userId: string | null },
): boolean {
    if (!actor.tenantId || settlement.tenantId !== actor.tenantId) {
        if (actor.role !== 'platform_super_admin') {
            return false;
        }
    }
    if (actor.role === 'platform_super_admin' || canManageSettlements(actor.role)) {
        return actor.role === 'platform_super_admin' ? true : settlement.tenantId === actor.tenantId;
    }
    if (actor.role === 'driver') {
        return Boolean(actor.userId) && settlement.driverUserId === actor.userId && settlement.tenantId === actor.tenantId;
    }
    return false;
}

export function filterSettlementsForActor<T extends Pick<SettlementRecord, 'tenantId' | 'driverUserId'>>(
    rows: readonly T[],
    actor: { role: AppRole | null; tenantId: string | null; userId: string | null },
): T[] {
    return rows.filter((row) => settlementVisibleToActor(row, actor));
}

export function isNecEligible(driverType: string): boolean {
    return driverType === 'owner_operator' || driverType === 'team';
}
