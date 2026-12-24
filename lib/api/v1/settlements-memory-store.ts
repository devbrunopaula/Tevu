import { breakdownFromItems, nextStatementNumber } from '@/lib/settlements/calc';
import type { DeductionRuleRecord, PayPlanRecord, SettlementRecord } from '@/lib/settlements/types';
import { newId } from '@/lib/api/v1/keys';
import type { DeductionWrite, PayPlanWrite, SettlementWrite, SettlementsApiStore } from '@/lib/api/v1/settlements-store';

export class MemorySettlementsStore implements SettlementsApiStore {
    settlements: SettlementRecord[] = [];
    plans: PayPlanRecord[] = [];
    deductions: DeductionRuleRecord[] = [];

    async listSettlements(tenantId: string): Promise<SettlementRecord[]> {
        return this.settlements.filter((row) => row.tenantId === tenantId);
    }

    async getSettlement(tenantId: string, id: string): Promise<SettlementRecord | null> {
        return this.settlements.find((row) => row.tenantId === tenantId && row.id === id) ?? null;
    }

    async createSettlement(tenantId: string, input: SettlementWrite, now: Date): Promise<SettlementRecord> {
        const items = (input.items ?? []).map((item, index) => ({
            ...item,
            id: item.id || newId(),
            tenantId,
            settlementId: '',
            sortOrder: item.sortOrder ?? index,
        }));
        const totals = breakdownFromItems(items);
        const record: SettlementRecord = {
            id: newId(),
            tenantId,
            statementNumber: nextStatementNumber(
                this.settlements.filter((row) => row.tenantId === tenantId).map((row) => row.statementNumber),
                now.getUTCFullYear(),
            ),
            driverUserId: input.driverUserId ?? null,
            driverName: input.driverName,
            truckLabel: input.truckLabel ?? null,
            driverType: input.driverType,
            payPlanId: input.payPlanId ?? null,
            periodStart: input.periodStart,
            periodEnd: input.periodEnd,
            status: input.status ?? 'draft',
            loadsCount: totals.loadsCount,
            grossPayCents: totals.grossPayCents,
            additionsCents: totals.additionsCents,
            fuelDeductionsCents: totals.fuelDeductionsCents,
            recurringEscrowCents: totals.recurringEscrowCents,
            deductionsCents: totals.deductionsCents,
            netPayCents: totals.netPayCents,
            paymentMethod: input.paymentMethod ?? null,
            paymentReference: input.paymentReference ?? null,
            approvedAt: input.status === 'approved' || input.status === 'paid' ? now.toISOString() : null,
            paidAt: input.status === 'paid' ? now.toISOString() : null,
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
            items: items.map((item) => ({ ...item, settlementId: '' })),
        };
        record.items = record.items.map((item) => ({ ...item, settlementId: record.id }));
        this.settlements.push(record);
        return record;
    }

    async updateSettlement(tenantId: string, id: string, input: Partial<SettlementWrite>, now: Date): Promise<SettlementRecord | null> {
        const current = await this.getSettlement(tenantId, id);
        if (!current) {
            return null;
        }
        const items = input.items ?? current.items;
        const totals = breakdownFromItems(items);
        const next: SettlementRecord = {
            ...current,
            driverUserId: input.driverUserId === undefined ? current.driverUserId : input.driverUserId,
            driverName: input.driverName ?? current.driverName,
            truckLabel: input.truckLabel === undefined ? current.truckLabel : input.truckLabel,
            driverType: input.driverType ?? current.driverType,
            payPlanId: input.payPlanId === undefined ? current.payPlanId : input.payPlanId,
            periodStart: input.periodStart ?? current.periodStart,
            periodEnd: input.periodEnd ?? current.periodEnd,
            status: input.status ?? current.status,
            paymentMethod: input.paymentMethod === undefined ? current.paymentMethod : input.paymentMethod,
            paymentReference: input.paymentReference === undefined ? current.paymentReference : input.paymentReference,
            loadsCount: totals.loadsCount,
            grossPayCents: totals.grossPayCents,
            additionsCents: totals.additionsCents,
            fuelDeductionsCents: totals.fuelDeductionsCents,
            recurringEscrowCents: totals.recurringEscrowCents,
            deductionsCents: totals.deductionsCents,
            netPayCents: totals.netPayCents,
            approvedAt: input.status === 'approved' || input.status === 'paid' ? current.approvedAt ?? now.toISOString() : current.approvedAt,
            paidAt: input.status === 'paid' ? now.toISOString() : current.paidAt,
            updatedAt: now.toISOString(),
            items,
        };
        this.settlements = this.settlements.map((row) => (row.id === id && row.tenantId === tenantId ? next : row));
        return next;
    }

    async listPayPlans(tenantId: string): Promise<PayPlanRecord[]> {
        return this.plans.filter((row) => row.tenantId === tenantId);
    }

    async createPayPlan(tenantId: string, input: PayPlanWrite, now: Date): Promise<PayPlanRecord> {
        const record: PayPlanRecord = {
            id: newId(),
            tenantId,
            name: input.name,
            planType: input.planType,
            driverType: input.driverType,
            percentOfGross: input.percentOfGross ?? null,
            percentOfFsc: input.percentOfFsc ?? null,
            percentOfAccessorials: input.percentOfAccessorials ?? null,
            loadedCentsPerMile: input.loadedCentsPerMile ?? null,
            emptyCentsPerMile: input.emptyCentsPerMile ?? null,
            flatCentsPerLoad: input.flatCentsPerLoad ?? null,
            isDefault: Boolean(input.isDefault),
            isActive: true,
            assignedDriverUserIds: input.assignedDriverUserIds ?? [],
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
        };
        this.plans.push(record);
        return record;
    }

    async listDeductions(tenantId: string): Promise<DeductionRuleRecord[]> {
        return this.deductions.filter((row) => row.tenantId === tenantId);
    }

    async createDeduction(tenantId: string, input: DeductionWrite, now: Date): Promise<DeductionRuleRecord> {
        const record: DeductionRuleRecord = {
            id: newId(),
            tenantId,
            name: input.name,
            category: input.category,
            frequency: input.frequency,
            amountCents: input.amountCents,
            driverUserId: input.driverUserId ?? null,
            driverName: input.driverName ?? null,
            truckLabel: input.truckLabel ?? null,
            isActive: input.isActive !== false,
            isEscrow: Boolean(input.isEscrow) || input.category === 'maintenance_escrow',
            escrowBalanceCents: 0,
            escrowHistory: [],
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
        };
        this.deductions.push(record);
        return record;
    }
}
