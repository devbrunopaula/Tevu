import { breakdownFromItems, cents } from '@/lib/settlements/calc';
import type { SettlementItemRecord, SettlementRecord } from '@/lib/settlements/types';

export type SettlementYtdTotals = {
    grossEarningsCents: number;
    totalDeductionsCents: number;
    netPaymentCents: number;
};

export type ItemYtdKey = string;

export function settlementYtdWindow(settlement: Pick<SettlementRecord, 'periodEnd'>): { year: number; through: string } {
    const through = settlement.periodEnd;
    const year = Number(through.slice(0, 4));
    return { year: Number.isFinite(year) ? year : new Date().getUTCFullYear(), through };
}

export function settlementsInDriverYtd(
    rows: readonly SettlementRecord[],
    anchor: Pick<SettlementRecord, 'tenantId' | 'driverUserId' | 'driverName' | 'periodEnd'>,
): SettlementRecord[] {
    const { year, through } = settlementYtdWindow(anchor);
    const yearPrefix = `${year}-`;
    return rows.filter((row) => {
        if (row.tenantId !== anchor.tenantId) {
            return false;
        }
        if (row.status === 'draft') {
            return false;
        }
        if (!row.periodEnd.startsWith(yearPrefix) || row.periodEnd > through) {
            return false;
        }
        if (anchor.driverUserId) {
            return row.driverUserId === anchor.driverUserId;
        }
        return row.driverName.trim().toLowerCase() === anchor.driverName.trim().toLowerCase();
    });
}

export function totalsFromSettlements(rows: readonly SettlementRecord[]): SettlementYtdTotals {
    let grossEarningsCents = 0;
    let totalDeductionsCents = 0;
    let netPaymentCents = 0;
    for (const row of rows) {
        grossEarningsCents += row.grossPayCents + row.additionsCents;
        totalDeductionsCents += row.deductionsCents;
        netPaymentCents += row.netPayCents;
    }
    return { grossEarningsCents, totalDeductionsCents, netPaymentCents };
}

export function itemYtdKey(item: Pick<SettlementItemRecord, 'kind' | 'loadId' | 'fuelPurchaseId' | 'deductionRuleId' | 'description'>): ItemYtdKey {
    if (item.loadId) {
        return `load:${item.loadId}`;
    }
    if (item.fuelPurchaseId) {
        return `fuel:${item.fuelPurchaseId}`;
    }
    if (item.deductionRuleId) {
        return `rule:${item.deductionRuleId}`;
    }
    const slug = item.description.trim().toLowerCase().replace(/\s+/g, ' ');
    return `${item.kind}:${slug}`;
}

export function itemYtdAmounts(
    settlements: readonly SettlementRecord[],
    anchor: Pick<SettlementRecord, 'tenantId' | 'driverUserId' | 'driverName' | 'periodEnd'>,
): Map<ItemYtdKey, number> {
    const map = new Map<ItemYtdKey, number>();
    for (const settlement of settlementsInDriverYtd(settlements, anchor)) {
        for (const item of settlement.items) {
            if (!item.included) {
                continue;
            }
            const key = itemYtdKey(item);
            const signed =
                item.kind === 'load' || item.kind === 'addition' ? cents(item.amountCents) : -Math.abs(cents(item.amountCents));
            map.set(key, (map.get(key) ?? 0) + signed);
        }
    }
    return map;
}

/** Statement-period totals from line items (penny-accurate with breakdownFromItems). */
export function periodTotalsFromItems(items: readonly SettlementItemRecord[]) {
    return breakdownFromItems(items);
}