import { cityState, laneLabel } from '@/lib/reports/format';
import { defaultWeekStart, inRange, monthLabel, previousYearRange, rangeForFilters, weekBounds } from '@/lib/reports/periods';
import type {
    AnnualBillRow,
    AnnualWeekRow,
    DateRange,
    DeductionRow,
    ExpenseRow,
    ExpenseSlice,
    KeyMetrics,
    KpiDelta,
    LoadsDetailRow,
    MonthPoint,
    ProfitabilityRow,
    ReportFilters,
    ReportKpis,
    ReportSnapshot,
    ReportSourceBundle,
    ReportSourceFuel,
    ReportSourceLoad,
    ReportSourceMaintenance,
    ReportSourceSettlement,
    SettlementEquation,
    TopLimit,
    TopMetric,
    TopRow,
    WaterfallStep,
    WeeklyFreightRow,
} from '@/lib/reports/types';

const EXCLUDED = new Set(['draft', 'canceled', 'cancelled']);

export function isReportableLoad(load: Pick<ReportSourceLoad, 'status'>): boolean {
    const status = load.status.trim().toLowerCase();
    return status.length > 0 && !EXCLUDED.has(status);
}

export function loadGrossCents(load: Pick<ReportSourceLoad, 'bcoGrossCents' | 'linehaulCents' | 'fscCents' | 'accessorialsCents'>): number {
    if (load.bcoGrossCents != null && Number.isFinite(load.bcoGrossCents)) {
        return Math.max(0, Math.round(load.bcoGrossCents));
    }
    return Math.max(0, Math.round((load.linehaulCents ?? 0) + (load.fscCents ?? 0) + (load.accessorialsCents ?? 0)));
}

export function loadMiles(load: Pick<ReportSourceLoad, 'loadedMiles' | 'deadheadMiles'>): number {
    const loaded = load.loadedMiles != null && Number.isFinite(load.loadedMiles) ? Math.max(0, load.loadedMiles) : 0;
    const deadhead = load.deadheadMiles != null && Number.isFinite(load.deadheadMiles) ? Math.max(0, load.deadheadMiles) : 0;
    return loaded + deadhead;
}

export function loadDate(load: Pick<ReportSourceLoad, 'pickupDate' | 'deliveryDate'>): string | null {
    return load.pickupDate?.slice(0, 10) || load.deliveryDate?.slice(0, 10) || null;
}

export function deltaFrom(current: number, previous: number): KpiDelta {
    if (previous === 0) {
        return {
            current,
            previous,
            deltaPercent: current === 0 ? 0 : null,
            direction: current === 0 ? 'flat' : current > 0 ? 'up' : 'down',
        };
    }
    const deltaPercent = Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
    return {
        current,
        previous,
        deltaPercent,
        direction: deltaPercent > 0 ? 'up' : deltaPercent < 0 ? 'down' : 'flat',
    };
}

export function settlementEquation(grossCents: number, refundsCents: number, deductionsCents: number): SettlementEquation {
    const gross = Math.round(grossCents);
    const refunds = Math.round(refundsCents);
    const deductions = Math.round(deductionsCents);
    return {
        grossCents: gross,
        refundsCents: refunds,
        deductionsCents: deductions,
        settledCents: gross + refunds - deductions,
    };
}

export function topN<T>(rows: readonly T[], limit: TopLimit, score: (row: T) => number): T[] {
    const sorted = [...rows].sort((left, right) => score(right) - score(left) || 0);
    if (limit === 'all') {
        return sorted;
    }
    return sorted.slice(0, limit);
}

function matchesTruck(value: string | null | undefined, truck: string): boolean {
    if (truck === 'all') {
        return true;
    }
    return (value ?? '').trim().toLowerCase() === truck.trim().toLowerCase();
}

function matchesDriver(value: string | null | undefined, driver: string): boolean {
    if (driver === 'all') {
        return true;
    }
    return (value ?? '').trim().toLowerCase() === driver.trim().toLowerCase();
}

function filterLoads(loads: readonly ReportSourceLoad[], filters: ReportFilters, range: DateRange): ReportSourceLoad[] {
    return loads.filter((load) => {
        if (!isReportableLoad(load)) {
            return false;
        }
        if (!inRange(loadDate(load), range)) {
            return false;
        }
        if (!matchesTruck(load.truckNumber, filters.truck)) {
            return false;
        }
        if (!matchesDriver(load.driverName, filters.driver)) {
            return false;
        }
        return true;
    });
}

function filterSettlements(rows: readonly ReportSourceSettlement[], filters: ReportFilters, range: DateRange): ReportSourceSettlement[] {
    return rows.filter((row) => {
        if (row.status === 'draft') {
            return false;
        }
        if (!inRange(row.periodEnd, range) && !inRange(row.periodStart, range)) {
            return false;
        }
        if (!matchesTruck(row.truckLabel, filters.truck)) {
            return false;
        }
        if (!matchesDriver(row.driverName, filters.driver)) {
            return false;
        }
        return true;
    });
}

function filterFuel(rows: readonly ReportSourceFuel[], filters: ReportFilters, range: DateRange): ReportSourceFuel[] {
    return rows.filter((row) => inRange(row.purchasedAt, range) && matchesTruck(row.vehicleExternalId, filters.truck));
}

function filterMaintenance(rows: readonly ReportSourceMaintenance[], filters: ReportFilters, range: DateRange): ReportSourceMaintenance[] {
    return rows.filter((row) => inRange(row.serviceDate, range) && matchesTruck(row.unitLabel, filters.truck));
}

function sumGross(loads: readonly ReportSourceLoad[]): number {
    return loads.reduce((sum, load) => sum + loadGrossCents(load), 0);
}

function sumMiles(loads: readonly ReportSourceLoad[]): number {
    return loads.reduce((sum, load) => sum + loadMiles(load), 0);
}

function refundsFrom(settlements: readonly ReportSourceSettlement[]): number {
    return settlements.reduce((sum, row) => sum + Math.max(0, row.additionsCents), 0);
}

function settlementDeductionItems(settlements: readonly ReportSourceSettlement[]) {
    const items: Array<{ kind: string; description: string; amountCents: number }> = [];
    for (const settlement of settlements) {
        for (const item of settlement.items) {
            if (!item.included || item.kind === 'load' || item.kind === 'addition') {
                continue;
            }
            items.push({ kind: item.kind, description: item.description, amountCents: Math.max(0, item.amountCents) });
        }
    }
    return items;
}

function deductionCategory(kind: string, description: string): 'fuel' | 'insurance' | 'equipment' | 'other' {
    if (kind === 'fuel') {
        return 'fuel';
    }
    const text = description.toLowerCase();
    if (kind === 'recurring' || text.includes('insur')) {
        return 'insurance';
    }
    if (text.includes('trailer') || text.includes('lease') || text.includes('equip')) {
        return 'equipment';
    }
    return 'other';
}

function deductionsFromRows(rows: readonly DeductionRow[]): { total: number; fuel: number; insurance: number; equipment: number; other: number } {
    const parts = { total: 0, fuel: 0, insurance: 0, equipment: 0, other: 0 };
    for (const row of rows) {
        const amount = Math.max(0, row.amountCents);
        parts.total += amount;
        if (row.category === 'Fuel') {
            parts.fuel += amount;
        } else if (row.category === 'Insurance') {
            parts.insurance += amount;
        } else if (row.category === 'Equipment') {
            parts.equipment += amount;
        } else {
            parts.other += amount;
        }
    }
    return parts;
}

export function operatingCosts(
    bundle: Pick<ReportSourceBundle, 'costPerMile' | 'driverPayPerMile' | 'truckCostPerMile'>,
    miles: number,
    fuel: readonly ReportSourceFuel[],
    maintenance: readonly ReportSourceMaintenance[],
    settlements: readonly ReportSourceSettlement[],
): { fuel: number; driverPay: number; truckPayment: number; maintenance: number; insurance: number; other: number; total: number } {
    const items = settlementDeductionItems(settlements);
    const fuelPurchases = fuel.reduce((sum, row) => sum + Math.max(0, row.totalCents), 0);
    const settlementFuel = items.filter((item) => item.kind === 'fuel').reduce((sum, item) => sum + item.amountCents, 0);
    const fuelCents = fuelPurchases > 0 ? fuelPurchases : settlementFuel;
    const maintenanceCents = maintenance.reduce((sum, row) => sum + Math.max(0, row.costCents), 0);
    let insurance = 0;
    let other = 0;
    for (const item of items) {
        if (item.kind === 'fuel') {
            continue;
        }
        const category = deductionCategory(item.kind, item.description);
        if (category === 'insurance') {
            insurance += item.amountCents;
        } else {
            other += item.amountCents;
        }
    }
    const driverPay = Math.round(Math.max(0, bundle.driverPayPerMile) * miles * 100);
    const truckPayment = Math.round(Math.max(0, bundle.truckCostPerMile) * miles * 100);
    let total = fuelCents + driverPay + truckPayment + maintenanceCents + insurance + other;
    if (total === 0 && bundle.costPerMile > 0 && miles > 0) {
        total = Math.round(bundle.costPerMile * miles * 100);
    }
    return { fuel: fuelCents, driverPay, truckPayment, maintenance: maintenanceCents, insurance, other, total };
}

function netProfitCents(gross: number, costs: number): number {
    return gross - Math.max(0, costs);
}

function monthSeries(
    year: number,
    currentLoads: readonly ReportSourceLoad[],
    previousLoads: readonly ReportSourceLoad[],
    pick: (loads: readonly ReportSourceLoad[], month: number) => number,
    now: Date,
): MonthPoint[] {
    const todayYear = now.getUTCFullYear();
    const todayMonth = now.getUTCMonth();
    return Array.from({ length: 12 }, (_, month) => {
        const future = year > todayYear || (year === todayYear && month > todayMonth);
        const partial = year === todayYear && month === todayMonth;
        return {
            month: month + 1,
            label: monthLabel(month),
            currentCents: future ? null : pick(currentLoads, month),
            previousCents: pick(previousLoads, month),
            partial,
        };
    });
}

function loadsInMonth(loads: readonly ReportSourceLoad[], year: number, month: number): ReportSourceLoad[] {
    return loads.filter((load) => {
        const iso = loadDate(load);
        if (!iso) {
            return false;
        }
        return Number(iso.slice(0, 4)) === year && Number(iso.slice(5, 7)) === month + 1;
    });
}

function expenseSlices(parts: { fuel: number; driverPay: number; truckPayment: number; maintenance: number; insurance: number; other: number }): {
    slices: ExpenseSlice[];
    total: number;
} {
    const rows: Array<Omit<ExpenseSlice, 'percent'>> = [
        { id: 'fuel', label: 'Fuel & DEF', cents: parts.fuel },
        { id: 'driver', label: 'Driver pay', cents: parts.driverPay },
        { id: 'truck', label: 'Truck payment', cents: parts.truckPayment },
        { id: 'maint', label: 'Maintenance', cents: parts.maintenance },
        { id: 'ins', label: 'Insurance & permits', cents: parts.insurance },
        { id: 'other', label: 'Other', cents: parts.other },
    ].filter((row) => row.cents > 0);
    const total = rows.reduce((sum, row) => sum + row.cents, 0);
    return {
        total,
        slices: rows.map((row) => ({
            ...row,
            percent: total > 0 ? Math.round((row.cents / total) * 100) : 0,
        })),
    };
}

function waterfallSteps(equation: SettlementEquation, parts: ReturnType<typeof deductionsFromRows>): WaterfallStep[] {
    return [
        { id: 'gross', label: 'Gross revenue', cents: equation.grossCents, kind: 'gross' },
        { id: 'refunds', label: 'Refunds', cents: equation.refundsCents, kind: 'add' },
        { id: 'fuel', label: 'Fuel & DEF', cents: parts.fuel, kind: 'deduct' },
        { id: 'ins', label: 'Insurance', cents: parts.insurance, kind: 'deduct' },
        { id: 'equip', label: 'Equipment', cents: parts.equipment, kind: 'deduct' },
        { id: 'other', label: 'Other charges', cents: parts.other, kind: 'deduct' },
        { id: 'settled', label: 'Settled amount', cents: equation.settledCents, kind: 'total' },
    ];
}

function sumDeductionRows(rows: readonly DeductionRow[]): number {
    return rows.reduce((sum, row) => sum + Math.max(0, row.amountCents), 0);
}

function monthRange(year: number, month: number): DateRange {
    const startIso = `${year}-${String(month + 1).padStart(2, '0')}-01`;
    const endDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const endIso = `${year}-${String(month + 1).padStart(2, '0')}-${String(endDay).padStart(2, '0')}`;
    return { startIso, endIso, label: startIso };
}

function metricValue(row: TopRow, metric: TopMetric): number {
    if (metric === 'loads') {
        return row.loads;
    }
    if (metric === 'miles') {
        return row.miles;
    }
    if (metric === 'rpm') {
        return row.rpm ?? 0;
    }
    return row.revenueCents;
}

function groupTop(
    loads: readonly ReportSourceLoad[],
    keyOf: (load: ReportSourceLoad) => string,
    labelOf: (load: ReportSourceLoad) => string,
    metric: TopMetric,
    limit: TopLimit,
): TopRow[] {
    const map = new Map<string, TopRow>();
    for (const load of loads) {
        const id = keyOf(load);
        const current = map.get(id) ?? {
            id,
            label: labelOf(load),
            revenueCents: 0,
            loads: 0,
            miles: 0,
            rpm: null,
            value: 0,
        };
        current.revenueCents += loadGrossCents(load);
        current.loads += 1;
        current.miles += loadMiles(load);
        map.set(id, current);
    }
    const rows = Array.from(map.values()).map((row) => ({
        ...row,
        rpm: row.miles > 0 ? Math.round((row.revenueCents / 100 / row.miles) * 100) / 100 : null,
        value: 0,
    }));
    const scored = rows.map((row) => ({ ...row, value: metricValue(row, metric) }));
    return topN(scored, limit, (row) => row.value);
}

function uniqueSorted(values: Array<string | null | undefined>): string[] {
    return Array.from(new Set(values.map((value) => value?.trim()).filter((value): value is string => Boolean(value)))).sort((a, b) => a.localeCompare(b));
}

function freightBill(load: ReportSourceLoad): string {
    return load.referenceNumber?.trim() || load.loadNumber?.trim() || load.id.slice(0, 8).toUpperCase();
}

function statusLabel(status: string): string {
    const key = status.trim().toLowerCase();
    if (key === 'in_route') {
        return 'In Route';
    }
    if (key === 'picked_up') {
        return 'Picked Up';
    }
    return key ? key.charAt(0).toUpperCase() + key.slice(1) : '—';
}

function weeklyFreight(loads: readonly ReportSourceLoad[]): WeeklyFreightRow[] {
    return loads
        .slice()
        .sort((left, right) => (loadDate(left) ?? '').localeCompare(loadDate(right) ?? ''))
        .map((load) => ({
            id: load.id,
            freightBill: freightBill(load),
            loadNumber: load.loadNumber ?? '—',
            pickupDate: loadDate(load) ?? '—',
            origin: cityState(load.originCity, load.originState),
            destination: cityState(load.destinationCity, load.destinationState),
            miles: load.loadedMiles != null && Number.isFinite(load.loadedMiles) ? Math.max(0, load.loadedMiles) : loadMiles(load),
            linehaulCents: load.linehaulCents ?? 0,
            fscCents: load.fscCents ?? 0,
            grossCents: loadGrossCents(load),
            truck: load.truckNumber?.trim() || '—',
            status: statusLabel(load.status),
        }));
}

function deductionRows(settlements: readonly ReportSourceSettlement[], fuel: readonly ReportSourceFuel[], maintenance: readonly ReportSourceMaintenance[]): DeductionRow[] {
    const rows: DeductionRow[] = [];
    for (const settlement of settlements) {
        for (const item of settlement.items) {
            if (!item.included || item.kind === 'load' || item.kind === 'addition') {
                continue;
            }
            rows.push({
                id: item.id,
                deduction: item.description,
                category: item.kind === 'fuel' ? 'Fuel' : item.kind === 'escrow' ? 'Escrow' : item.kind === 'recurring' ? 'Insurance' : item.kind === 'one_time_deduction' ? 'Equipment' : 'Deduction',
                date: settlement.periodStart,
                reference: item.kind === 'fuel' ? 'Fuel card' : 'Weekly',
                amountCents: item.amountCents,
            });
        }
    }
    const hasFuel = rows.some((row) => row.category === 'Fuel');
    const hasMaintenance = rows.some((row) => row.category === 'Maintenance');
    if (!hasFuel) {
        for (const purchase of fuel) {
            rows.push({
                id: purchase.id,
                deduction: `${purchase.fuelType.toUpperCase()} purchase`,
                category: 'Fuel',
                date: purchase.purchasedAt.slice(0, 10),
                reference: purchase.vehicleExternalId ?? 'Fuel',
                amountCents: purchase.totalCents,
            });
        }
    }
    if (!hasMaintenance) {
        for (const log of maintenance) {
            rows.push({
                id: log.id,
                deduction: log.title,
                category: 'Maintenance',
                date: log.serviceDate,
                reference: log.unitLabel ?? 'Shop',
                amountCents: log.costCents,
            });
        }
    }
    return rows;
}

function profitabilityRows(loads: readonly ReportSourceLoad[], bundle: ReportSourceBundle, range: DateRange): ProfitabilityRow[] {
    const map = new Map<string, ProfitabilityRow & { days: Set<string> }>();
    for (const load of loads) {
        const label = load.truckNumber?.trim() || 'No truck';
        const current = map.get(label) ?? {
            id: label,
            truckLabel: label,
            loadCount: 0,
            miles: 0,
            revenueCents: 0,
            rpm: null,
            cpm: bundle.costPerMile || null,
            netEarningsCents: 0,
            profitPerLoadCents: null,
            profitPerDayCents: null,
            days: new Set<string>(),
        };
        current.loadCount += 1;
        current.miles += loadMiles(load);
        current.revenueCents += loadGrossCents(load);
        const day = loadDate(load);
        if (day) {
            current.days.add(day);
        }
        map.set(label, current);
    }
    const dayCount = Math.max(1, Math.round((Date.parse(`${range.endIso}T00:00:00Z`) - Date.parse(`${range.startIso}T00:00:00Z`)) / 86400000) + 1);
    return Array.from(map.values())
        .map((row) => {
            const cost = Math.round(bundle.costPerMile * row.miles * 100);
            const net = row.revenueCents - cost;
            return {
                id: row.id,
                truckLabel: row.truckLabel,
                loadCount: row.loadCount,
                miles: row.miles,
                revenueCents: row.revenueCents,
                rpm: row.miles > 0 ? Math.round((row.revenueCents / 100 / row.miles) * 100) / 100 : null,
                cpm: bundle.costPerMile || null,
                netEarningsCents: net,
                profitPerLoadCents: row.loadCount > 0 ? Math.round(net / row.loadCount) : null,
                profitPerDayCents: Math.round(net / Math.max(row.days.size, 1, Math.min(dayCount, row.days.size || 1))),
            };
        })
        .sort((left, right) => right.revenueCents - left.revenueCents);
}

export function buildReportSnapshot(bundle: ReportSourceBundle, filters: ReportFilters, now = new Date()): ReportSnapshot {
    const range = rangeForFilters(filters, now);
    const previousRange = previousYearRange(range);
    const yearLoads = bundle.loads.filter((load) => isReportableLoad(load) && matchesTruck(load.truckNumber, filters.truck) && matchesDriver(load.driverName, filters.driver));
    const loads = filterLoads(bundle.loads, filters, range);
    const previousLoads = filterLoads(bundle.loads, filters, previousRange);
    const settlements = filterSettlements(bundle.settlements, filters, range);
    const previousSettlements = filterSettlements(bundle.settlements, filters, previousRange);
    const fuel = filterFuel(bundle.fuel, filters, range);
    const previousFuel = filterFuel(bundle.fuel, filters, previousRange);
    const maintenance = filterMaintenance(bundle.maintenance, filters, range);
    const previousMaintenance = filterMaintenance(bundle.maintenance, filters, previousRange);

    const gross = sumGross(loads);
    const previousGross = sumGross(previousLoads);
    const miles = sumMiles(loads);
    const previousMiles = sumMiles(previousLoads);
    const refunds = refundsFrom(settlements);
    const previousRefunds = refundsFrom(previousSettlements);
    const periodDeductionRows = deductionRows(settlements, fuel, maintenance);
    const previousDeductionRows = deductionRows(previousSettlements, previousFuel, previousMaintenance);
    const deductionParts = deductionsFromRows(periodDeductionRows);
    const previousDeductionParts = deductionsFromRows(previousDeductionRows);
    const equation = settlementEquation(gross, refunds, deductionParts.total);
    const previousEquation = settlementEquation(previousGross, previousRefunds, previousDeductionParts.total);
    const fuelCents = fuel.reduce((sum, row) => sum + row.totalCents, 0);
    const costs = operatingCosts(bundle, miles, fuel, maintenance, settlements);
    const previousCosts = operatingCosts(bundle, previousMiles, previousFuel, previousMaintenance, previousSettlements);
    const profit = netProfitCents(gross, costs.total);
    const previousProfit = netProfitCents(previousGross, previousCosts.total);

    const kpis: ReportKpis = {
        grossRevenue: deltaFrom(gross, previousGross),
        settledAmount: deltaFrom(equation.settledCents, previousEquation.settledCents),
        loads: deltaFrom(loads.length, previousLoads.length),
        billedMiles: deltaFrom(miles, previousMiles),
        netProfit: deltaFrom(profit, previousProfit),
        deliveredCount: loads.filter((load) => load.status === 'delivered' || load.status === 'settled').length,
        inRouteCount: loads.filter((load) => load.status === 'in_route' || load.status === 'picked_up').length,
    };

    const yearCurrent = yearLoads.filter((load) => (loadDate(load) ?? '').startsWith(String(filters.year)));
    const yearPrevious = yearLoads.filter((load) => (loadDate(load) ?? '').startsWith(String(filters.year - 1)));
    const revenueByMonth = monthSeries(
        filters.year,
        yearCurrent,
        yearPrevious,
        (rows, month) => sumGross(loadsInMonth(rows, rows === yearCurrent ? filters.year : filters.year - 1, month)),
        now,
    );
    const partialMonth = revenueByMonth.find((point) => point.partial) ?? null;

    const expenses = expenseSlices({
        fuel: costs.fuel,
        driverPay: costs.driverPay,
        truckPayment: costs.truckPayment,
        maintenance: costs.maintenance,
        insurance: costs.insurance,
        other: costs.other,
    });
    if (expenses.total === 0 && costs.total > 0) {
        expenses.slices.push({ id: 'other', label: 'Other', cents: costs.total, percent: 100 });
        expenses.total = costs.total;
    }

    const settledByMonth = monthSeries(
        filters.year,
        yearCurrent,
        yearPrevious,
        (rows, month) => {
            const year = rows === yearCurrent ? filters.year : filters.year - 1;
            const range = monthRange(year, month);
            const monthLoads = loadsInMonth(rows, year, month);
            const monthSettlements = filterSettlements(bundle.settlements, filters, range);
            const monthFuel = filterFuel(bundle.fuel, filters, range);
            const monthMaint = filterMaintenance(bundle.maintenance, filters, range);
            const monthRows = deductionRows(monthSettlements, monthFuel, monthMaint);
            return settlementEquation(sumGross(monthLoads), refundsFrom(monthSettlements), sumDeductionRows(monthRows)).settledCents;
        },
        now,
    );

    const latestLoadIso = loads
        .map((load) => loadDate(load))
        .filter((iso): iso is string => Boolean(iso))
        .sort()
        .at(-1);
    const weekStart = defaultWeekStart(range, filters.week, latestLoadIso);
    const week = weekBounds(weekStart);
    const weekLoads = filterLoads(bundle.loads, filters, { startIso: week.startIso, endIso: week.endIso, label: week.startIso });
    const weekSettlements = filterSettlements(bundle.settlements, filters, { startIso: week.startIso, endIso: week.endIso, label: week.startIso });
    const weekFuel = filterFuel(bundle.fuel, filters, { startIso: week.startIso, endIso: week.endIso, label: week.startIso });
    const weekMaint = filterMaintenance(bundle.maintenance, filters, { startIso: week.startIso, endIso: week.endIso, label: week.startIso });
    const weekDeductionRows = deductionRows(weekSettlements, weekFuel, weekMaint);
    const weekFreight = weeklyFreight(weekLoads);
    const weekEquation = settlementEquation(
        weekFreight.reduce((sum, row) => sum + row.grossCents, 0),
        refundsFrom(weekSettlements),
        sumDeductionRows(weekDeductionRows),
    );

    const annualWeeksMap = new Map<string, AnnualWeekRow>();
    const ensureAnnualWeek = (iso: string) => {
        const start = weekBounds(iso).startIso;
        const current = annualWeeksMap.get(start) ?? {
            id: start,
            weekEnding: weekBounds(iso).endIso,
            freightBills: 0,
            revenueCents: 0,
            settledCents: 0,
        };
        annualWeeksMap.set(start, current);
        return current;
    };
    for (const load of loads) {
        const iso = loadDate(load);
        if (!iso) {
            continue;
        }
        const current = ensureAnnualWeek(iso);
        current.freightBills += 1;
        current.revenueCents += loadGrossCents(load);
    }
    for (const row of periodDeductionRows) {
        ensureAnnualWeek(row.date.slice(0, 10));
    }
    for (const settlement of settlements) {
        if (settlement.additionsCents > 0) {
            ensureAnnualWeek(settlement.periodEnd);
        }
    }
    const annualWeeks = Array.from(annualWeeksMap.values())
        .map((row) => {
            const weekRows = periodDeductionRows.filter((deduction) => weekBounds(deduction.date.slice(0, 10)).startIso === row.id);
            const weekRefunds = settlements
                .filter((settlement) => weekBounds(settlement.periodEnd).startIso === row.id)
                .reduce((sum, settlement) => sum + Math.max(0, settlement.additionsCents), 0);
            return {
                ...row,
                settledCents: settlementEquation(row.revenueCents, weekRefunds, sumDeductionRows(weekRows)).settledCents,
            };
        })
        .sort((left, right) => right.weekEnding.localeCompare(left.weekEnding));

    const annualBills: AnnualBillRow[] = loads
        .slice()
        .sort((left, right) => (loadDate(right) ?? '').localeCompare(loadDate(left) ?? ''))
        .map((load) => ({
            id: load.id,
            freightBill: freightBill(load),
            date: loadDate(load) ?? '—',
            lane: laneLabel(load.originCity, load.originState, load.destinationCity, load.destinationState),
            truck: load.truckNumber?.trim() || '—',
            grossCents: loadGrossCents(load),
        }));

    let loadsDetail: LoadsDetailRow[] = loads
        .slice()
        .sort((left, right) => loadGrossCents(right) - loadGrossCents(left))
        .map((load) => {
            const milesValue = loadMiles(load);
            const revenue = loadGrossCents(load);
            return {
                id: load.id,
                loadNumber: load.loadNumber ?? '—',
                date: loadDate(load) ?? '—',
                customer: load.customerName?.trim() || load.brokerOrAgent?.trim() || '—',
                origin: cityState(load.originCity, load.originState),
                destination: cityState(load.destinationCity, load.destinationState),
                miles: milesValue,
                revenueCents: revenue,
                rpm: milesValue > 0 ? Math.round((revenue / 100 / milesValue) * 100) / 100 : load.rpm,
                truck: load.truckNumber?.trim() || '—',
                status: statusLabel(load.status),
            };
        });
    if (filters.customer !== 'all') {
        loadsDetail = loadsDetail.filter((row) => row.customer === filters.customer);
    }
    if (filters.lane !== 'all') {
        loadsDetail = loadsDetail.filter((row) => `${row.origin} → ${row.destination}` === filters.lane);
    }

    const expensesSheet: ExpenseRow[] = [
        ...fuel.map((row) => ({
            id: row.id,
            date: row.purchasedAt.slice(0, 10),
            category: 'Fuel & DEF',
            description: `${row.fuelType} · ${row.gallons.toFixed(1)} gal`,
            truck: row.vehicleExternalId ?? '—',
            amountCents: row.totalCents,
        })),
        ...maintenance.map((row) => ({
            id: row.id,
            date: row.serviceDate,
            category: 'Maintenance',
            description: row.title,
            truck: row.unitLabel ?? '—',
            amountCents: row.costCents,
        })),
    ].sort((left, right) => right.date.localeCompare(left.date));

    const topCustomers = groupTop(
        loads,
        (load) => load.customerName?.trim() || 'Unknown customer',
        (load) => load.customerName?.trim() || 'Unknown customer',
        filters.metric,
        filters.top,
    );
    const topAgencies = groupTop(
        loads,
        (load) => load.agentCode?.trim() || load.brokerOrAgent?.trim() || 'Unknown agency',
        (load) => `Agency · ${load.agentCode?.trim() || load.brokerOrAgent?.trim() || 'Unknown'}`,
        filters.metric,
        filters.top,
    );
    const topLanes = groupTop(
        loads,
        (load) => laneLabel(load.originCity, load.originState, load.destinationCity, load.destinationState),
        (load) => laneLabel(load.originCity, load.originState, load.destinationCity, load.destinationState),
        filters.metric,
        filters.top,
    );
    const shipperRows = groupTop(
        loads,
        (load) => load.shipperName?.trim() || load.customerName?.trim() || 'Unknown shipper',
        (load) => load.shipperName?.trim() || load.customerName?.trim() || 'Unknown shipper',
        filters.metric,
        filters.top === 'all' ? 'all' : filters.top,
    );
    const topShippers =
        filters.top === 'all' || shipperRows.length <= (filters.top === 10 ? 10 : 5)
            ? shipperRows
            : [
                  ...shipperRows.slice(0, (filters.top === 10 ? 10 : 5) - 1),
                  {
                      id: 'other',
                      label: `Other shippers (${Math.max(0, new Set(loads.map((load) => load.shipperName || load.customerName)).size - ((filters.top === 10 ? 10 : 5) - 1))})`,
                      revenueCents: shipperRows.slice((filters.top === 10 ? 10 : 5) - 1).reduce((sum, row) => sum + row.revenueCents, 0),
                      loads: shipperRows.slice((filters.top === 10 ? 10 : 5) - 1).reduce((sum, row) => sum + row.loads, 0),
                      miles: shipperRows.slice((filters.top === 10 ? 10 : 5) - 1).reduce((sum, row) => sum + row.miles, 0),
                      rpm: null,
                      value: shipperRows.slice((filters.top === 10 ? 10 : 5) - 1).reduce((sum, row) => sum + row.value, 0),
                  },
              ];

    const topCustomer = topCustomers[0];
    const topLane = topLanes[0];
    const previousTopLane = groupTop(previousLoads, (load) => laneLabel(load.originCity, load.originState, load.destinationCity, load.destinationState), (load) => laneLabel(load.originCity, load.originState, load.destinationCity, load.destinationState), 'rpm', 5)[0];
    const customers = uniqueSorted(loads.map((load) => load.customerName));
    const previousCustomers = new Set(previousLoads.map((load) => load.customerName?.trim()).filter(Boolean));
    const gallons = fuel.reduce((sum, row) => sum + row.gallons, 0);
    const loadedMiles = loads.reduce((sum, load) => sum + (load.loadedMiles ?? 0), 0);
    const deadheadMiles = loads.reduce((sum, load) => sum + (load.deadheadMiles ?? 0), 0);

    const metrics: KeyMetrics = {
        rpm: miles > 0 ? Math.round((gross / 100 / miles) * 100) / 100 : null,
        cpm: bundle.costPerMile || null,
        deadheadPercent: miles > 0 ? Math.round((deadheadMiles / miles) * 100) : 0,
        loadedPercent: miles > 0 ? Math.round((loadedMiles / miles) * 100) : 0,
        avgRevenuePerLoadCents: loads.length > 0 ? Math.round(gross / loads.length) : null,
        profitMarginPercent: gross > 0 ? Math.round((profit / gross) * 1000) / 10 : null,
    };

    const hasData = loads.length > 0 || settlements.length > 0 || fuel.length > 0 || maintenance.length > 0;

    return {
        filters,
        range,
        previousRange,
        companyName: bundle.companyName,
        trucks: uniqueSorted(bundle.loads.map((load) => load.truckNumber)),
        drivers: uniqueSorted(bundle.loads.map((load) => load.driverName)),
        customers: uniqueSorted(bundle.loads.map((load) => load.customerName)),
        lanes: uniqueSorted(bundle.loads.map((load) => laneLabel(load.originCity, load.originState, load.destinationCity, load.destinationState))),
        kpis,
        revenueByMonth,
        partialMonthLabel: partialMonth ? `${partialMonth.label} is partial` : null,
        expenses: expenses.slices,
        expenseTotalCents: expenses.total,
        waterfall: waterfallSteps(equation, deductionParts),
        settledByMonth,
        settlementKpis: {
            gross: deltaFrom(gross, previousGross),
            refundsCents: refunds,
            deductions: deltaFrom(deductionParts.total, previousDeductionParts.total),
            settled: deltaFrom(equation.settledCents, previousEquation.settledCents),
            statementCount: annualWeeks.length,
        },
        revenueKpis: {
            topCustomerShare: gross > 0 && topCustomer ? Math.round((topCustomer.revenueCents / gross) * 100) : 0,
            topCustomerName: topCustomer?.label ?? '—',
            topCustomerRevenueCents: topCustomer?.revenueCents ?? 0,
            topLane: topLane?.label ?? '—',
            topLaneRpm: topLane?.rpm ?? null,
            topLaneDelta: topLane?.rpm != null && previousTopLane?.rpm != null ? deltaFrom(Math.round(topLane.rpm * 100), Math.round(previousTopLane.rpm * 100)).deltaPercent : null,
            avgRevenuePerLoadCents: loads.length > 0 ? Math.round(gross / loads.length) : 0,
            avgRevenueDelta: deltaFrom(loads.length > 0 ? Math.round(gross / loads.length) : 0, previousLoads.length > 0 ? Math.round(previousGross / previousLoads.length) : 0).deltaPercent,
            loadCount: loads.length,
            activeCustomers: customers.length,
            newCustomers: customers.filter((name) => !previousCustomers.has(name)).length,
        },
        topCustomers,
        topAgencies,
        topLanes,
        topShippers,
        weekly: {
            weekStartIso: week.startIso,
            weekEndIso: week.endIso,
            weekLabel: `Settlement week of ${week.startIso} – ${week.endIso}`,
            equation: weekEquation,
            freight: weekFreight,
            deductions: weekDeductionRows,
        },
        annual: {
            equation: settlementEquation(
                annualBills.reduce((sum, row) => sum + row.grossCents, 0),
                refunds,
                deductionParts.total,
            ),
            weeks: annualWeeks,
            bills: annualBills,
            deductions: periodDeductionRows,
        },
        loadsDetail,
        expensesSheet,
        profitability: profitabilityRows(loads, bundle, range),
        fuel: {
            gallons,
            fuelCents,
            avgPrice: gallons > 0 ? Math.round((fuelCents / gallons) * 10) / 1000 : null,
            iftaMiles: miles,
            mpg: gallons > 0 ? Math.round((miles / gallons) * 10) / 10 : null,
        },
        metrics,
        hasData,
        emptyMessage: hasData ? null : 'No report data for this period yet.',
    };
}

export function sheetRows(snapshot: ReportSnapshot, sheet = snapshot.filters.sheet): { headers: string[]; rows: string[][] } {
    if (sheet === 'weekly') {
        return {
            headers: ['Freight bill', 'Load #', 'Pickup date', 'Origin', 'Destination', 'Miles', 'Linehaul', 'FSC', 'Gross', 'Truck'],
            rows: snapshot.weekly.freight.map((row) => [
                row.freightBill,
                row.loadNumber,
                row.pickupDate,
                row.origin,
                row.destination,
                String(row.miles),
                String(row.linehaulCents / 100),
                String(row.fscCents / 100),
                String(row.grossCents / 100),
                row.truck,
            ]),
        };
    }
    if (sheet === 'annual') {
        return {
            headers: ['Settlement week', 'Freight bills', 'Revenue', 'Settled'],
            rows: snapshot.annual.weeks.map((row) => [row.weekEnding, String(row.freightBills), String(row.revenueCents / 100), String(row.settledCents / 100)]),
        };
    }
    if (sheet === 'expenses') {
        return {
            headers: ['Date', 'Category', 'Description', 'Truck', 'Amount'],
            rows: snapshot.expensesSheet.map((row) => [row.date, row.category, row.description, row.truck, String(row.amountCents / 100)]),
        };
    }
    return {
        headers: ['Load #', 'Date', 'Customer', 'Origin', 'Destination', 'Miles', 'Revenue', 'RPM', 'Truck', 'Status'],
        rows: snapshot.loadsDetail.map((row) => [
            row.loadNumber,
            row.date,
            row.customer,
            row.origin,
            row.destination,
            String(row.miles),
            String(row.revenueCents / 100),
            row.rpm == null ? '' : String(row.rpm),
            row.truck,
            row.status,
        ]),
    };
}
