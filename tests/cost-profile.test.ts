import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { calculateCostProfileMetrics } from '../lib/cost-profile/calculations';
import { COST_PROFILE_DEFAULTS } from '../lib/cost-profile/defaults';
import { applyFuelAutoSources, toggleFuelLock } from '../lib/cost-profile/fuel-locks';
import { mergeCostProfilePatch, parseCostProfilePatch, syncSoloAllOtherFromFleet } from '../lib/cost-profile/schema';
import { handleGetCostProfile, handlePatchCostProfile } from '../lib/api/v1/handlers';
import { generateApiKey, hashApiKey, newId } from '../lib/api/v1/keys';
import { MemoryApiStore } from '../lib/api/v1/memory-store';
import type { ApiKeyRecord } from '../lib/api/v1/types';

const root = process.cwd();
const tenantA = '00000000-0000-4000-8000-0000000000a1';
const tenantB = '00000000-0000-4000-8000-0000000000b2';
const now = new Date('2026-12-24T15:00:00.000Z');

function readSql(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function patchFromDefaults() {
    return {
        monthlyMiles: COST_PROFILE_DEFAULTS.monthlyMiles,
        truckTrailerPaymentMonthly: COST_PROFILE_DEFAULTS.truckTrailerPaymentMonthly,
        insuranceMonthly: COST_PROFILE_DEFAULTS.insuranceMonthly,
        licensePlatesMonthly: COST_PROFILE_DEFAULTS.licensePlatesMonthly,
        permitsPrepassMonthly: COST_PROFILE_DEFAULTS.permitsPrepassMonthly,
        subscriptionsMonthly: COST_PROFILE_DEFAULTS.subscriptionsMonthly,
        parkingStorageMonthly: COST_PROFILE_DEFAULTS.parkingStorageMonthly,
        accountingOfficeMonthly: COST_PROFILE_DEFAULTS.accountingOfficeMonthly,
        miscellaneousFixedMonthly: COST_PROFILE_DEFAULTS.miscellaneousFixedMonthly,
        fuelPricePerGallon: COST_PROFILE_DEFAULTS.fuelPricePerGallon,
        fuelMpg: COST_PROFILE_DEFAULTS.fuelMpg,
        monthlyGallons: COST_PROFILE_DEFAULTS.monthlyGallons,
        fuelPriceLocked: true,
        fuelMpgLocked: true,
        monthlyGallonsLocked: true,
        maintenanceRepairsMonthly: COST_PROFILE_DEFAULTS.maintenanceRepairsMonthly,
        tiresMonthly: COST_PROFILE_DEFAULTS.tiresMonthly,
        defOilMonthly: COST_PROFILE_DEFAULTS.defOilMonthly,
        tollsScalesMonthly: COST_PROFILE_DEFAULTS.tollsScalesMonthly,
        foodLodgingMonthly: COST_PROFILE_DEFAULTS.foodLodgingMonthly,
        truckWashSuppliesMonthly: COST_PROFILE_DEFAULTS.truckWashSuppliesMonthly,
        freightRelatedMonthly: COST_PROFILE_DEFAULTS.freightRelatedMonthly,
        miscellaneousVariableMonthly: COST_PROFILE_DEFAULTS.miscellaneousVariableMonthly,
        targetMarginPercent: COST_PROFILE_DEFAULTS.targetMarginPercent,
    };
}

test('Cost Per Mile calculator matches the approved Two-Pane Live Calculator defaults', () => {
    const metrics = calculateCostProfileMetrics(COST_PROFILE_DEFAULTS);
    assert.equal(metrics.totalFixedMonthly, 4375);
    assert.equal(metrics.nonFuelVariableMonthly, 2200);
    assert.equal(metrics.fixedPerMile, 0.44);
    assert.equal(metrics.fuelPerMile, 0.56);
    assert.equal(metrics.variablePerMile, 0.22);
    assert.equal(metrics.breakEvenPerMile, 1.22);
    assert.equal(metrics.targetRatePerMile, 1.63);
    assert.equal(metrics.profitSpreadPerMile, 0.41);
    assert.equal(metrics.monthlyTotal, 12190.38);
    assert.equal(metrics.annualTotal, 146280);
    assert.equal(metrics.strongMinPerMile, 1.63);
    assert.equal(metrics.averageMinPerMile, 1.22);
    assert.equal(metrics.averageMaxPerMile, 1.62);
    assert.equal(metrics.weakMaxPerMile, 1.21);

    const zeroMiles = calculateCostProfileMetrics({ ...COST_PROFILE_DEFAULTS, monthlyMiles: 0 });
    assert.equal(zeroMiles.breakEvenPerMile, 0);
});

test('padlock lock and unlock switches fuel fields between auto and manual values', () => {
    const auto = { dieselPricePerGallon: 3.65, mpg: 6.5, monthlyGallons: 1538 };
    const unlocked = toggleFuelLock({ ...COST_PROFILE_DEFAULTS, fuelPricePerGallon: 4.1, fuelPriceLocked: true }, 'price', auto);
    assert.equal(unlocked.fuelPriceLocked, false);
    assert.equal(unlocked.fuelPricePerGallon, 4.1);

    const manual = applyFuelAutoSources({ ...unlocked, fuelPricePerGallon: 4.25 }, auto);
    assert.equal(manual.fuelPriceLocked, false);
    assert.equal(manual.fuelPricePerGallon, 4.25);

    const relocked = toggleFuelLock(manual, 'price', auto);
    assert.equal(relocked.fuelPriceLocked, true);
    assert.equal(relocked.fuelPricePerGallon, 3.65);

    const mpgUnlocked = toggleFuelLock(COST_PROFILE_DEFAULTS, 'mpg', auto);
    assert.equal(mpgUnlocked.fuelMpgLocked, false);
    const gallonsLocked = applyFuelAutoSources({ ...mpgUnlocked, fuelMpg: 5, monthlyGallonsLocked: true }, auto);
    assert.equal(Math.round(gallonsLocked.monthlyGallons), 2000);
});

test('cost profile patch schema validates Cost Per Mile payloads', () => {
    const valid = parseCostProfilePatch(patchFromDefaults());
    assert.equal(valid.error, null);

    const bad = parseCostProfilePatch({ ...valid.data, monthlyMiles: -1 });
    assert.ok(bad.error);

    const merged = mergeCostProfilePatch(COST_PROFILE_DEFAULTS, valid.data!);
    assert.equal(merged.mode, 'fleet');
    assert.equal(merged.monthlyMiles, 10_000);
    assert.equal(merged.estimatedAnnualMiles, 120_000);
    assert.equal(merged.targetMarginPercent, 25);
    assert.equal(merged.breakEvenPerMile, 1.22);
    assert.equal(merged.targetRatePerMile, 1.63);

    const fleetSynced = syncSoloAllOtherFromFleet({ ...COST_PROFILE_DEFAULTS, mode: 'fleet' });
    assert.ok(fleetSynced.soloAllOtherPerMile > 0);
});

test('cost profile screen wiring uses TevuLoader, parent back link, and settings navigation', () => {
    const page = readFileSync(path.join(root, 'app/(defaults)/settings/costs/page.tsx'), 'utf8');
    const panel = readFileSync(path.join(root, 'components/settings/cost-profile/cost-profile-panel.tsx'), 'utf8');
    const summary = readFileSync(path.join(root, 'components/settings/cost-profile/cost-per-mile-summary.tsx'), 'utf8');
    const sidebar = readFileSync(path.join(root, 'components/layouts/sidebar.tsx'), 'utf8');
    const navigation = readFileSync(path.join(root, 'lib/settings/navigation.ts'), 'utf8');
    const migration = readFileSync(path.join(root, 'supabase/migrations/20261231220000_create_cost_profiles.sql'), 'utf8');
    const itemized = readFileSync(path.join(root, 'supabase/migrations/20271224120000_cost_profiles_cost_per_mile_calculator.sql'), 'utf8');

    assert.match(page, /CostProfilePanel/);
    assert.match(page, /Cost Per Mile/);
    assert.match(panel, /TevuLoader/);
    assert.match(panel, /\/api\/settings\/cost-profile/);
    assert.match(panel, /Back to Settings/);
    assert.match(panel, /Cost Per Mile/);
    const errorState = panel.slice(panel.indexOf("load.status === 'error'"), panel.indexOf('const miles = previewProfile.monthlyMiles'));
    assert.match(errorState, /Back to Settings/);
    assert.match(errorState, /Cost Per Mile/);
    assert.match(errorState, /Try again/);
    assert.match(panel, /Tap a padlock to unlock/);
    assert.match(panel, /Save Cost Profile/);
    assert.match(page, /pb-28/);
    assert.match(page, /xl:pb-32/);
    assert.match(summary, /Profit Map Tiers/);
    assert.doesNotMatch(panel, /style=\{\{/);
    assert.match(sidebar, /SETTINGS_NAV_ITEMS/);
    assert.match(navigation, /href: '\/settings\/costs'/);
    assert.match(navigation, /href: '\/settings\/account'/);
    assert.match(migration, /cost_profiles/);
    assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
    assert.match(itemized, /fuel_price_locked/);
    assert.match(itemized, /subscriptions_monthly/);
});

test('RLS isolates cost_profiles between tenants', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261231220000_create_cost_profiles.sql'));
        await db.exec(readSql('supabase/migrations/20271223180000_cost_profiles_monthly_ledger_columns.sql'));
        await db.exec(readSql('supabase/migrations/20271224120000_cost_profiles_cost_per_mile_calculator.sql'));
        await db.exec(readSql('supabase/tests/rls_cost_profiles.sql'));
        assert.ok(true);
    } finally {
        await db.close();
    }
});

test('public Cost Per Mile API stays isolated to the key company', async () => {
    const memory = new MemoryApiStore();
    memory.addCompany(tenantA, 'North Freight', 'fleet');
    memory.addCompany(tenantB, 'South Freight', 'enterprise');
    await memory.saveCostProfile(tenantB, { ...COST_PROFILE_DEFAULTS, truckTrailerPaymentMonthly: 9999 });

    const generated = generateApiKey();
    const record: ApiKeyRecord = {
        id: newId(),
        tenantId: tenantA,
        name: 'Costs',
        keyPrefix: generated.keyPrefix,
        keyHash: hashApiKey(generated.plaintext),
        scopes: ['costs:read', 'costs:write'],
        expiresAt: null,
        rateLimitPerMinute: 60,
        lastUsedAt: null,
        revokedAt: null,
        createdAt: now.toISOString(),
    };
    await memory.insertKey(record, '00000000-0000-4000-8000-000000000101');

    const read = await handleGetCostProfile(
        new Request('https://tevu.app/api/v1/cost-profile', { headers: { authorization: `Bearer ${generated.plaintext}` } }),
        memory,
        now,
    );
    assert.equal(read.status, 200);
    const body = (await read.json()) as { data: { break_even_per_mile: number; fixed_monthly: { truck_trailer_payment: number } } };
    assert.equal(body.data.break_even_per_mile, 1.22);
    assert.equal(body.data.fixed_monthly.truck_trailer_payment, 2400);

    const write = await handlePatchCostProfile(
        new Request('https://tevu.app/api/v1/cost-profile', {
            method: 'PATCH',
            headers: { authorization: `Bearer ${generated.plaintext}`, 'content-type': 'application/json' },
            body: JSON.stringify({ ...patchFromDefaults(), truckTrailerPaymentMonthly: 2500 }),
        }),
        memory,
        now,
    );
    assert.equal(write.status, 200);
    const savedA = await memory.getCostProfile(tenantA);
    const savedB = await memory.getCostProfile(tenantB);
    assert.equal(savedA.truckTrailerPaymentMonthly, 2500);
    assert.equal(savedB.truckTrailerPaymentMonthly, 9999);

    const loadsOnly = generateApiKey();
    await memory.insertKey(
        {
            ...record,
            id: newId(),
            keyPrefix: loadsOnly.keyPrefix,
            keyHash: hashApiKey(loadsOnly.plaintext),
            scopes: ['loads:read'],
        },
        '00000000-0000-4000-8000-000000000101',
    );
    const denied = await handleGetCostProfile(
        new Request('https://tevu.app/api/v1/cost-profile', { headers: { authorization: `Bearer ${loadsOnly.plaintext}` } }),
        memory,
        now,
    );
    assert.equal(denied.status, 403);
});
