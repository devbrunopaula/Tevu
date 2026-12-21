import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
    companyMpg,
    formatNationalPeriodChangeLabel,
    formatVsNationalBadge,
    fuelCostSharePercent,
    weightedAvgPricePerGallon,
} from '../lib/fuel/calculations';
import { nationalComparisonSuffix, nationalPeriodDeltaCents } from '../lib/fuel/national-aggregate';
import { buildNationalBenchmark, fallbackNationalDieselWeeks, getNationalDieselBenchmark, resetNationalDieselCacheForTests } from '../lib/fuel/national-diesel';
import { buildFuelMpgSnapshot } from '../lib/fuel/snapshot';
import type { FuelPurchaseRecord } from '../lib/fuel/types';
import { sumTotalGrossCents } from '../lib/fleet-overview/metrics';
import type { DispatchLoad } from '../lib/loads/dispatch';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function purchase(gallons: number, totalCents: number, purchasedAt: string): FuelPurchaseRecord {
    return {
        id: `p-${gallons}-${totalCents}`,
        purchasedAt: new Date(purchasedAt),
        gallons,
        totalCents,
        fuelType: 'diesel',
    };
}

test('weighted average $/gal and MPG handle typical and zero-division cases', () => {
    const purchases = [purchase(100, 37900, '2026-12-18T12:00:00Z'), purchase(312, 118368, '2026-12-19T12:00:00Z')];
    const avg = weightedAvgPricePerGallon(purchases);
    assert.equal(avg, 3.79);
    assert.equal(companyMpg(2925.2, 412), 7.1);
    assert.equal(weightedAvgPricePerGallon([]), null);
    assert.equal(companyMpg(0, 100), null);
    assert.equal(companyMpg(500, 0), null);
});

test('vs national badge formatting respects polarity and neutral states', () => {
    assert.deepEqual(formatVsNationalBadge(3.79, 3.94, true), { tone: 'below', label: '-15¢ below avg' });
    assert.deepEqual(formatVsNationalBadge(4.05, 3.94, true), { tone: 'above', label: '+11¢ above avg' });
    assert.deepEqual(formatVsNationalBadge(3.94, 3.94, true), { tone: 'neutral', label: 'At national avg' });
    assert.deepEqual(formatVsNationalBadge(null, 3.94, false), { tone: 'neutral', label: 'At national avg' });
});

test('national period comparison labels switch with the fuel snapshot period', () => {
    assert.equal(nationalComparisonSuffix('week'), 'last wk');
    assert.equal(nationalComparisonSuffix('month'), 'last mo');
    assert.equal(nationalComparisonSuffix('last_month'), 'prior mo');
    assert.equal(nationalComparisonSuffix('30_days'), 'prior 30d');
    assert.equal(nationalComparisonSuffix('ytd'), 'last yr');

    assert.deepEqual(formatNationalPeriodChangeLabel(-4, 'week'), { label: '-4¢ vs last wk', tone: 'success' });
    assert.deepEqual(formatNationalPeriodChangeLabel(-4, 'month'), { label: '-4¢ vs last mo', tone: 'success' });
    assert.deepEqual(formatNationalPeriodChangeLabel(6, 'last_month'), { label: '+6¢ vs prior mo', tone: 'danger' });
    assert.deepEqual(formatNationalPeriodChangeLabel(3, '30_days'), { label: '+3¢ vs prior 30d', tone: 'danger' });
    assert.deepEqual(formatNationalPeriodChangeLabel(-2, 'ytd'), { label: '-2¢ vs last yr', tone: 'success' });
    assert.deepEqual(formatNationalPeriodChangeLabel(0, 'week'), { label: 'Flat vs last wk', tone: 'muted' });
    assert.equal(nationalPeriodDeltaCents(3.94, 3.98), -4);
});

test('fuel cost share clamps at zero when gross is zero', () => {
    assert.equal(fuelCostSharePercent(156_100, 628_500), 24.8);
    assert.equal(fuelCostSharePercent(10_000, 0), 0);
    assert.equal(fuelCostSharePercent(0, 50_000), 0);
});

test('national diesel fallback always returns a populated weekly series', async () => {
    resetNationalDieselCacheForTests();
    const fallbackWeeks = fallbackNationalDieselWeeks(new Date('2026-12-20T12:00:00Z'));
    assert.ok(fallbackWeeks.length >= 2);
    const benchmark = await getNationalDieselBenchmark(new Date('2026-12-20T12:00:00Z'));
    assert.ok(benchmark.weeks.length >= 2);
    assert.ok(benchmark.source === 'reference' || benchmark.source === 'database');
    assert.ok(benchmark.weeks.every((week) => week.dollarsPerGallon > 0));
    assert.ok(buildNationalBenchmark(fallbackWeeks, 'reference').weeks.length >= 2);
});

test('fuel purchases receipt-fields migration adds columns, constraints, and receipt dedup index', () => {
    const migration = read('supabase/migrations/20270203120000_fuel_purchases_receipt_fields.sql');
    const columns = [
        'vehicle_external_id',
        'receipt_number',
        'invoice_number',
        'auth_code',
        'pump_price_per_gallon',
        'carrier_discount_price_per_gallon',
        'discount_cents',
        'payment_method',
        'station_city',
        'station_address',
        'receipt_storage_path',
        'odometer',
    ];
    for (const column of columns) {
        assert.match(migration, new RegExp(`ADD COLUMN IF NOT EXISTS ${column}`));
        assert.match(migration, new RegExp(`COMMENT ON COLUMN public\\.fuel_purchases\\.${column}`));
    }
    assert.doesNotMatch(migration, /\bprice_per_gallon\b/);
    assert.match(migration, /pump_price_per_gallon numeric\(8, 4\)[\s\S]*pump_price_per_gallon > 0/);
    assert.match(migration, /carrier_discount_price_per_gallon numeric\(8, 4\)[\s\S]*carrier_discount_price_per_gallon > 0/);
    assert.match(migration, /discount_cents bigint[\s\S]*discount_cents >= 0/);
    assert.match(migration, /odometer integer[\s\S]*odometer >= 0/);
    assert.match(migration, /CREATE UNIQUE INDEX IF NOT EXISTS fuel_purchases_tenant_receipt_dedup_idx/);
    assert.match(migration, /\(tenant_id, receipt_number, fuel_type\)/);
    assert.match(migration, /WHERE receipt_number IS NOT NULL/);
    assert.doesNotMatch(migration, /DROP POLICY|DISABLE ROW LEVEL SECURITY/i);
    const types = read('lib/fuel/types.ts');
    assert.match(types, /pumpPricePerGallon/);
    assert.match(types, /carrierDiscountPricePerGallon/);
    assert.match(types, /FuelPurchaseReceiptMetadata/);
});

test('profitability panel wires Fuel & MPG snapshot between weekly stats and documents', () => {
    const panel = read('components/dashboard/fleet-overview/fleet-profitability.tsx');
    assert.match(panel, /FleetFuelMpgSnapshot/);
    assert.match(panel, /border-t border-white-light/);
    const queries = read('lib/fleet-overview/queries.ts');
    assert.match(queries, /listTenantFuelPurchases/);
    assert.match(queries, /buildFuelMpgSnapshot/);
    const route = read('app/api/benchmarks/us-diesel/route.ts');
    assert.match(route, /getNationalDieselBenchmark/);
    assert.match(read('lib/fuel/national-diesel.ts'), /getNationalDieselPricesFromDb/);
    assert.match(read('package.json'), /tests\/fuel-mpg-snapshot\.test\.ts/);
});

test('snapshot builder ties fuel spend to gross revenue for each period', () => {
    const now = new Date('2026-12-20T12:00:00Z');
    const loads: DispatchLoad[] = [
        {
            id: 'l1',
            loadNumber: '1',
            status: 'delivered',
            agentCode: 'A',
            driverName: 'D',
            dispatchStatus: 'confirmed',
            originCity: 'X',
            originState: 'TX',
            destinationCity: 'Y',
            destinationState: 'OK',
            pickupDate: '2026-12-15',
            deliveryDate: '2026-12-16',
            pickupAt: '2026-12-15T10:00:00Z',
            deliveryAt: '2026-12-16T10:00:00Z',
            loadedMiles: 500,
            linehaulCents: 500_000,
            fscCents: 0,
            accessorialsCents: 0,
            bcoSharePercent: 100,
            bcoGrossCents: 500_000,
            rpm: 1,
            brokerOrAgent: 'B',
            stopCount: 2,
            stops: [],
            hasPod: false,
            rateConfirmationId: null,
            documents: [],
            createdAt: '2026-12-15T10:00:00Z',
            updatedAt: '2026-12-15T10:00:00Z',
        },
    ];
    const purchases = [purchase(100, 37_900, '2026-12-16T08:00:00Z')];
    const benchmark = buildNationalBenchmark(fallbackNationalDieselWeeks(now), 'reference');
    const snapshot = buildFuelMpgSnapshot({ loads, purchases, benchmark, now });
    const slice = snapshot.byPeriod['30_days'];
    assert.equal(slice.gallons, 100);
    assert.equal(slice.avgPricePerGallon, 3.79);
    assert.equal(slice.mpg, 5);
    assert.equal(slice.grossRevenueCents, sumTotalGrossCents(loads));
    assert.ok(slice.fuelCostSharePct > 0);

    const monthSlice = snapshot.byPeriod.month;
    const priorMonthSlice = snapshot.byPeriod.last_month;
    assert.notEqual(monthSlice.nationalAvgPerGallon, priorMonthSlice.nationalAvgPerGallon);
});