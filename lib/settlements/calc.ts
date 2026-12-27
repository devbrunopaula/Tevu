import type {
    DeductionRuleRecord,
    EligibleFuelStop,
    EligibleLoad,
    PayPlanRecord,
    SettlementBreakdown,
    SettlementItemRecord,
} from '@/lib/settlements/types';

export function cents(value: number | null | undefined): number {
    if (value == null || !Number.isFinite(value)) {
        return 0;
    }
    return Math.round(value);
}

export function percentOf(amountCents: number, percent: number | null | undefined): number {
    if (percent == null || !Number.isFinite(percent)) {
        return 0;
    }
    return Math.round((cents(amountCents) * percent) / 100);
}

export function loadGrossPayCents(load: EligibleLoad, plan: PayPlanRecord): number {
    if (plan.planType === 'percent_of_gross') {
        const linehaulShare = percentOf(cents(load.linehaulCents), plan.percentOfGross ?? 0);
        const fscShare = percentOf(cents(load.fscCents), plan.percentOfFsc ?? 100);
        const accessorialShare = percentOf(cents(load.accessorialsCents), plan.percentOfAccessorials ?? 100);
        return linehaulShare + fscShare + accessorialShare;
    }
    if (plan.planType === 'per_mile') {
        const loaded = Math.max(0, load.loadedMiles ?? 0);
        const empty = Math.max(0, load.deadheadMiles ?? 0);
        return Math.round(loaded * cents(plan.loadedCentsPerMile)) + Math.round(empty * cents(plan.emptyCentsPerMile));
    }
    return cents(plan.flatCentsPerLoad);
}

export function namesMatch(left: string | null | undefined, right: string | null | undefined): boolean {
    const a = (left ?? '').trim().toLowerCase();
    const b = (right ?? '').trim().toLowerCase();
    return Boolean(a) && a === b;
}

export function loadInPeriod(load: EligibleLoad, periodStart: string, periodEnd: string): boolean {
    const stamp = (load.deliveredAt ?? load.deliveryDate ?? '').slice(0, 10);
    if (!stamp) {
        return false;
    }
    return stamp >= periodStart && stamp <= periodEnd;
}

export function isEligibleUnsettledLoad(load: EligibleLoad): boolean {
    return load.status === 'delivered';
}

export function filterEligibleLoads(
    loads: readonly EligibleLoad[],
    input: { driverName: string; truckLabel: string | null; viewMode: 'driver' | 'truck'; periodStart: string; periodEnd: string },
): EligibleLoad[] {
    return loads.filter((load) => {
        if (!isEligibleUnsettledLoad(load) || !loadInPeriod(load, input.periodStart, input.periodEnd)) {
            return false;
        }
        if (input.viewMode === 'truck') {
            return namesMatch(load.truckNumber, input.truckLabel);
        }
        return namesMatch(load.driverName, input.driverName);
    });
}

export function fuelInPeriod(stop: EligibleFuelStop, periodStart: string, periodEnd: string): boolean {
    const stamp = stop.purchasedAt.slice(0, 10);
    return stamp >= periodStart && stamp <= periodEnd;
}

export function filterEligibleFuel(
    stops: readonly EligibleFuelStop[],
    input: { truckLabel: string | null; periodStart: string; periodEnd: string },
): EligibleFuelStop[] {
    return stops.filter((stop) => {
        if (stop.deductedSettlementId) {
            return false;
        }
        if (!fuelInPeriod(stop, input.periodStart, input.periodEnd)) {
            return false;
        }
        if (!input.truckLabel) {
            return true;
        }
        if (!stop.vehicleExternalId) {
            return true;
        }
        return namesMatch(stop.vehicleExternalId, input.truckLabel);
    });
}

export function ruleAppliesToTarget(
    rule: DeductionRuleRecord,
    input: { driverUserId: string | null; driverName: string; truckLabel: string | null },
): boolean {
    if (!rule.isActive) {
        return false;
    }
    if (rule.driverUserId && input.driverUserId && rule.driverUserId !== input.driverUserId) {
        return false;
    }
    if (rule.driverName && !namesMatch(rule.driverName, input.driverName) && !rule.driverUserId) {
        return false;
    }
    if (rule.truckLabel && input.truckLabel && !namesMatch(rule.truckLabel, input.truckLabel)) {
        return false;
    }
    if (rule.truckLabel && !input.truckLabel && !rule.driverUserId && !rule.driverName) {
        return false;
    }
    return true;
}

export function frequencyApplies(rule: DeductionRuleRecord, periodStart: string, periodEnd: string): boolean {
    if (rule.frequency === 'one_time') {
        return rule.escrowHistory.length === 0;
    }
    if (rule.frequency === 'per_settlement' || rule.frequency === 'weekly' || rule.frequency === 'monthly') {
        void periodStart;
        void periodEnd;
        return true;
    }
    return true;
}

export function applicableDeductionRules(
    rules: readonly DeductionRuleRecord[],
    input: { driverUserId: string | null; driverName: string; truckLabel: string | null; periodStart: string; periodEnd: string },
): DeductionRuleRecord[] {
    return rules.filter((rule) => ruleAppliesToTarget(rule, input) && frequencyApplies(rule, input.periodStart, input.periodEnd));
}

export function itemSignedAmount(item: Pick<SettlementItemRecord, 'kind' | 'amountCents' | 'included'>): number {
    if (!item.included) {
        return 0;
    }
    const amount = Math.abs(cents(item.amountCents));
    if (item.kind === 'load' || item.kind === 'addition') {
        return amount;
    }
    return -amount;
}

export function breakdownFromItems(items: readonly Pick<SettlementItemRecord, 'kind' | 'amountCents' | 'included'>[]): SettlementBreakdown {
    let grossPayCents = 0;
    let additionsCents = 0;
    let fuelDeductionsCents = 0;
    let recurringEscrowCents = 0;
    let otherDeductionsCents = 0;
    let loadsCount = 0;

    for (const item of items) {
        if (!item.included) {
            continue;
        }
        const amount = Math.abs(cents(item.amountCents));
        if (item.kind === 'load') {
            grossPayCents += amount;
            loadsCount += 1;
        } else if (item.kind === 'addition') {
            additionsCents += amount;
        } else if (item.kind === 'fuel') {
            fuelDeductionsCents += amount;
        } else if (item.kind === 'recurring' || item.kind === 'escrow') {
            recurringEscrowCents += amount;
        } else {
            otherDeductionsCents += amount;
        }
    }

    const deductionsCents = fuelDeductionsCents + recurringEscrowCents + otherDeductionsCents;
    return {
        grossPayCents,
        additionsCents,
        fuelDeductionsCents,
        recurringEscrowCents,
        deductionsCents,
        netPayCents: grossPayCents + additionsCents - deductionsCents,
        loadsCount,
    };
}

export function buildDraftItems(input: {
    loads: readonly EligibleLoad[];
    plan: PayPlanRecord;
    fuel: readonly EligibleFuelStop[];
    rules: readonly DeductionRuleRecord[];
}): Array<Omit<SettlementItemRecord, 'id' | 'tenantId' | 'settlementId'>> {
    const items: Array<Omit<SettlementItemRecord, 'id' | 'tenantId' | 'settlementId'>> = [];
    let sort = 0;
    for (const load of input.loads) {
        items.push({
            kind: 'load',
            loadId: load.id,
            fuelPurchaseId: null,
            deductionRuleId: null,
            description: `Load ${load.loadNumber ?? load.id.slice(0, 8)}`,
            amountCents: loadGrossPayCents(load, input.plan),
            included: true,
            sortOrder: sort++,
        });
    }
    for (const stop of input.fuel) {
        items.push({
            kind: 'fuel',
            loadId: null,
            fuelPurchaseId: stop.id,
            deductionRuleId: null,
            description: `Fuel ${stop.vendor ?? 'card'} · ${stop.gallons.toFixed(2)} gal`,
            amountCents: cents(stop.totalCents),
            included: true,
            sortOrder: sort++,
        });
    }
    for (const rule of input.rules) {
        items.push({
            kind: rule.isEscrow || rule.category === 'maintenance_escrow' ? 'escrow' : 'recurring',
            loadId: null,
            fuelPurchaseId: null,
            deductionRuleId: rule.id,
            description: rule.name,
            amountCents: cents(rule.amountCents),
            included: true,
            sortOrder: sort++,
        });
    }
    return items;
}

export function nextStatementNumber(existing: readonly string[], year: number): string {
    const prefix = `ST-${year}-`;
    let max = 0;
    for (const value of existing) {
        if (!value.startsWith(prefix)) {
            continue;
        }
        const n = Number(value.slice(prefix.length));
        if (Number.isFinite(n) && n > max) {
            max = n;
        }
    }
    return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

export function statementsToCsv(
    rows: ReadonlyArray<{
        statementNumber: string;
        driverName: string;
        truckLabel: string | null;
        driverType: string;
        periodStart: string;
        periodEnd: string;
        loadsCount: number;
        grossPayCents: number;
        deductionsCents: number;
        netPayCents: number;
        status: string;
    }>,
): string {
    const header = ['Statement #', 'Driver', 'Truck', 'Driver Type', 'Period Start', 'Period End', 'Loads', 'Gross Pay', 'Deductions', 'Net Pay', 'Status'];
    const lines = [header.join(',')];
    for (const row of rows) {
        lines.push(
            [
                csvCell(row.statementNumber),
                csvCell(row.driverName),
                csvCell(row.truckLabel ?? ''),
                csvCell(row.driverType),
                csvCell(row.periodStart),
                csvCell(row.periodEnd),
                String(row.loadsCount),
                (row.grossPayCents / 100).toFixed(2),
                (row.deductionsCents / 100).toFixed(2),
                (row.netPayCents / 100).toFixed(2),
                csvCell(row.status),
            ].join(','),
        );
    }
    return `${lines.join('\n')}\n`;
}

export function yearEndToCsv(
    rows: ReadonlyArray<{
        driverName: string;
        driverType: string;
        grossPaidCents: number;
        deductionsCents: number;
        netPaidCents: number;
        statementCount: number;
        necEligible: boolean;
    }>,
): string {
    const header = ['Driver', 'Driver Type', 'YTD Gross Paid', 'YTD Deductions', 'YTD Net Paid', 'Statements', '1099-NEC Eligible'];
    const lines = [header.join(',')];
    for (const row of rows) {
        lines.push(
            [
                csvCell(row.driverName),
                csvCell(row.driverType),
                (row.grossPaidCents / 100).toFixed(2),
                (row.deductionsCents / 100).toFixed(2),
                (row.netPaidCents / 100).toFixed(2),
                String(row.statementCount),
                row.necEligible ? 'Yes' : 'No',
            ].join(','),
        );
    }
    return `${lines.join('\n')}\n`;
}

function csvCell(value: string): string {
    if (/[",\n]/.test(value)) {
        return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
}
