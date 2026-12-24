import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { calculateCostProfileMetrics } from '../lib/cost-profile/calculations';
import { COST_PROFILE_DEFAULTS } from '../lib/cost-profile/defaults';
import { mergeCostProfilePatch, parseCostProfilePatch, syncSoloAllOtherFromFleet } from '../lib/cost-profile/schema';

const root = process.cwd();

function readSql(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('monthly ledger cost profile metrics match the Two-Pane Live Calculator defaults', () => {
    const metrics = calculateCostProfileMetrics(COST_PROFILE_DEFAULTS);
    assert.equal(metrics.totalFixedMonthly, 4179);
    assert.equal(metrics.totalVariableMonthly, 6086);
    assert.equal(metrics.fixedPerMile, 0.42);
    assert.equal(metrics.fuelPerMile, 0.29);
    assert.equal(metrics.variablePerMile, 0.61);
    assert.equal(metrics.breakEvenPerMile, 1.03);
    assert.equal(metrics.targetRatePerMile, 1.47);

    const zeroMiles = calculateCostProfileMetrics({ ...COST_PROFILE_DEFAULTS, monthlyMiles: 0 });
    assert.equal(zeroMiles.breakEvenPerMile, 0);
});

test('cost profile patch schema validates monthly ledger payloads', () => {
    const valid = parseCostProfilePatch({
        monthlyMiles: 10_000,
        truckTrailerPaymentMonthly: 2_850,
        insuranceMonthly: 1_150,
        licensePlatesMonthly: 154,
        permitsPrepassMonthly: 25,
        fuelMonthly: 2_908,
        foodMonthly: 350,
        freightCostsMonthly: 2_000,
        maintenanceTiresMonthly: 628,
        miscVariableMonthly: 200,
        targetMarginPercent: 25,
    });
    assert.equal(valid.error, null);

    const bad = parseCostProfilePatch({ ...valid.data, monthlyMiles: -1 });
    assert.ok(bad.error);

    const merged = mergeCostProfilePatch(COST_PROFILE_DEFAULTS, valid.data!);
    assert.equal(merged.mode, 'fleet');
    assert.equal(merged.monthlyMiles, 10_000);
    assert.equal(merged.estimatedAnnualMiles, 120_000);
    assert.equal(merged.targetMarginPercent, 25);

    const fleetSynced = syncSoloAllOtherFromFleet({ ...COST_PROFILE_DEFAULTS, mode: 'fleet' });
    assert.ok(fleetSynced.soloAllOtherPerMile > 0);
});

test('cost profile screen wiring uses TevuLoader and settings navigation', () => {
    const page = readFileSync(path.join(root, 'app/(defaults)/settings/costs/page.tsx'), 'utf8');
    const panel = readFileSync(path.join(root, 'components/settings/cost-profile/cost-profile-panel.tsx'), 'utf8');
    const sidebar = readFileSync(path.join(root, 'components/layouts/sidebar.tsx'), 'utf8');
    const navigation = readFileSync(path.join(root, 'lib/settings/navigation.ts'), 'utf8');
    const migration = readFileSync(path.join(root, 'supabase/migrations/20261231220000_create_cost_profiles.sql'), 'utf8');

    assert.match(page, /CostProfilePanel/);
    assert.match(page, /SettingsBreadcrumb/);
    assert.match(panel, /TevuLoader/);
    assert.match(panel, /\/api\/settings\/cost-profile/);
    assert.match(sidebar, /SETTINGS_NAV_ITEMS/);
    assert.match(navigation, /href: '\/settings\/costs'/);
    assert.match(navigation, /href: '\/settings\/account'/);
    assert.match(migration, /cost_profiles/);
    assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
});

test('RLS isolates cost_profiles between tenants', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261231220000_create_cost_profiles.sql'));
        await db.exec(readSql('supabase/tests/rls_cost_profiles.sql'));
        assert.ok(true);
    } finally {
        await db.close();
    }
});