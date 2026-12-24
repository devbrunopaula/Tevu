import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { patchLoadsHiddenColumnsProfile, parseLoadsTablePreferencesProfile, readLoadsHiddenColumns } from '../lib/account/loads-column-widths';
import {
    defaultLoadsColumnVisibility,
    isDispatchDataColumnVisible,
    isLoadsColumnOfferedInPicker,
    loadsColumnVisibilityDiffersFromDefault,
    loadsColumnVisibilityFromHidden,
    sanitizeHiddenLoadsColumns,
    LOADS_ANCHOR_COLUMN,
} from '../lib/loads/column-visibility';
import { canSeeLoadsFinancialColumns } from '../lib/loads/navigation';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('freight bill anchor column stays visible and locked', () => {
    const hidden = loadsColumnVisibilityFromHidden(['status', 'pickup']);
    assert.equal(isDispatchDataColumnVisible(LOADS_ANCHOR_COLUMN, hidden, 'tenant_owner'), true);
    assert.equal(isDispatchDataColumnVisible(LOADS_ANCHOR_COLUMN, hidden, 'driver'), true);
});

test('toggleable column visibility round-trips through hidden ids', () => {
    const visibility = { ...defaultLoadsColumnVisibility(), driver: false, delivery: false };
    assert.equal(loadsColumnVisibilityDiffersFromDefault(visibility), true);
    const hidden = sanitizeHiddenLoadsColumns(['driver', 'delivery']);
    assert.deepEqual(hidden, ['driver', 'delivery']);
    const restored = loadsColumnVisibilityFromHidden(hidden);
    assert.equal(restored.driver, false);
    assert.equal(restored.delivery, false);
    assert.equal(restored.status, true);
});

test('rpm is hidden from drivers in picker and table regardless of visibility prefs', () => {
    const visibility = defaultLoadsColumnVisibility();
    assert.equal(canSeeLoadsFinancialColumns('driver'), false);
    assert.equal(isLoadsColumnOfferedInPicker('rpm', 'driver'), false);
    assert.equal(isDispatchDataColumnVisible('rpm', visibility, 'driver'), false);
    assert.equal(isDispatchDataColumnVisible('rpm', { ...visibility, rpm: false }, 'tenant_owner'), false);
    assert.equal(isDispatchDataColumnVisible('rpm', visibility, 'tenant_owner'), true);
});

test('reset visibility clears stored hidden columns on profile', () => {
    const tenant = 'tenant-a';
    const profile = parseLoadsTablePreferencesProfile({
        v: 2,
        byTenant: {
            [tenant]: { hiddenColumns: ['driver'], desktop: { pickup: 150 } },
        },
    });
    const cleared = patchLoadsHiddenColumnsProfile(profile, tenant, null);
    assert.equal(readLoadsHiddenColumns(cleared, tenant), null);
    assert.equal(cleared.byTenant[tenant]?.desktop?.pickup, 150);
});

test('filter modal renders columns section with reset affordance', () => {
    const modal = read('components/loads/loads-filter-modal.tsx');
    assert.match(modal, /Columns/);
    assert.match(modal, /Reset Defaults/);
    assert.match(modal, /LOADS_FILTER_COLUMN_ROWS/);
    assert.match(modal, /Always on/);
});

test('dispatch board filters DataTable columns by visibility', () => {
    const board = read('components/loads/dispatch-board.tsx');
    assert.match(board, /useLoadsDispatchTablePreferences/);
    assert.match(board, /isColumnVisible\(column\.accessor/);
});