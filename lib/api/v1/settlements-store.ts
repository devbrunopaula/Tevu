import type { DeductionRuleRecord, PayPlanRecord, SettlementRecord } from '@/lib/settlements/types';

export type SettlementWrite = {
    driverUserId?: string | null;
    driverName: string;
    truckLabel?: string | null;
    driverType: SettlementRecord['driverType'];
    payPlanId?: string | null;
    periodStart: string;
    periodEnd: string;
    status?: SettlementRecord['status'];
    paymentMethod?: string | null;
    paymentReference?: string | null;
    items?: SettlementRecord['items'];
};

export type PayPlanWrite = {
    name: string;
    planType: PayPlanRecord['planType'];
    driverType: PayPlanRecord['driverType'];
    percentOfGross?: number | null;
    percentOfFsc?: number | null;
    percentOfAccessorials?: number | null;
    loadedCentsPerMile?: number | null;
    emptyCentsPerMile?: number | null;
    flatCentsPerLoad?: number | null;
    isDefault?: boolean;
    assignedDriverUserIds?: string[];
};

export type DeductionWrite = {
    name: string;
    category: DeductionRuleRecord['category'];
    frequency: DeductionRuleRecord['frequency'];
    amountCents: number;
    driverUserId?: string | null;
    driverName?: string | null;
    truckLabel?: string | null;
    isActive?: boolean;
    isEscrow?: boolean;
};

export type SettlementsApiStore = {
    listSettlements(tenantId: string): Promise<SettlementRecord[]>;
    getSettlement(tenantId: string, id: string): Promise<SettlementRecord | null>;
    createSettlement(tenantId: string, input: SettlementWrite, now: Date): Promise<SettlementRecord>;
    updateSettlement(tenantId: string, id: string, input: Partial<SettlementWrite>, now: Date): Promise<SettlementRecord | null>;
    listPayPlans(tenantId: string): Promise<PayPlanRecord[]>;
    createPayPlan(tenantId: string, input: PayPlanWrite, now: Date): Promise<PayPlanRecord>;
    listDeductions(tenantId: string): Promise<DeductionRuleRecord[]>;
    createDeduction(tenantId: string, input: DeductionWrite, now: Date): Promise<DeductionRuleRecord>;
};
