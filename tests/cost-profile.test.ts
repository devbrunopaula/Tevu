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

test('fleet and solo cost profile metrics match approved demo values', () => {
    const solo = calculateCostProfileMetrics({ ...COST_PROFILE_DEFAULTS, mode: 'solo' });
    assert.equal(solo.breakEvenPerMile, 1.86);
    assert.equal(solo.targetRatePerMile, 2.66);
    assert.equal(solo.fuelPerMile, 0.57);
    assert.equal(solo.variablePerMile, 1.32);
    assert.equal(solo.fixedPerMile, 0.54);

    const fleet = calculateCostProfileMetrics({ ...COST_PROFILE_DEFAULTS, mode: 'fleet' });
    assert.equal(fleet.breakEvenPerMile, 1.86);
    assert.equal(fleet.variablePerMile, 1.32);
    assert.equal(fleet.fuelPerMile, 0.57);
    assert.equal(fleet.fixedPerMile, 0.54);
});

test('cost profile patch schema validates mode-specific payloads', () => {
    const solo = parseCostProfilePatch({ mode: 'solo', fuelPricePerGallon: 3.5, fuelMpg: 7, soloAllOtherPerMile: 1.1, targetMarginPercent: 25 });
    assert.equal(solo.error, null);
    assert.equal(solo.data?.mode, 'solo');

    const bad = parseCostProfilePatch({ mode: 'solo', fuelPricePerGallon: -1, fuelMpg: 7, soloAllOtherPerMile: 1.1, targetMarginPercent: 25 });
    assert.ok(bad.error);

    const merged = mergeCostProfilePatch(COST_PROFILE_DEFAULTS, solo.data!);
    assert.equal(merged.mode, 'solo');
    assert.equal(merged.fuelPricePerGallon, 3.5);

    const fleetSynced = syncSoloAllOtherFromFleet({ ...COST_PROFILE_DEFAULTS, mode: 'fleet' });
    assert.ok(fleetSynced.soloAllOtherPerMile > 1);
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