import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
    emptyLoadsColumnWidthsProfile,
    parseLoadsColumnWidthsProfile,
    patchLoadsColumnWidthsProfile,
    readLoadsColumnWidthsForBucket,
} from '../lib/account/loads-column-widths';
import { loadsDispatchColumnDefsForBucket } from '../lib/loads/resizable-table-columns';
import { DISPATCH_COLUMN_WIDTH_TABLET } from '../lib/loads/dispatch';
import {
    clampColumnWidth,
    columnWidthLocalStorageKey,
    layoutWidthBucket,
    LAYOUT_WIDTH_BUCKET_BREAKPOINT_PX,
    resolveColumnWidths,
    sanitizeStoredOverrides,
    widthsDifferFromDefaults,
} from '../lib/table/column-width-persistence';

const root = process.cwd();
const DESKTOP_COLUMNS = loadsDispatchColumnDefsForBucket('desktop');
const TABLET_COLUMNS = loadsDispatchColumnDefsForBucket('tablet');
const SAMPLE_COLUMNS = DESKTOP_COLUMNS.slice(0, 2);
const pickupDef = DESKTOP_COLUMNS.find((col) => col.id === 'pickup')!;

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('layout buckets separate at 1200px', () => {
    assert.equal(LAYOUT_WIDTH_BUCKET_BREAKPOINT_PX, 1200);
    assert.equal(layoutWidthBucket(1199), 'tablet');
    assert.equal(layoutWidthBucket(1200), 'desktop');
    assert.equal(layoutWidthBucket(1440), 'desktop');
});

test('clampColumnWidth respects per-column min and max', () => {
    assert.equal(clampColumnWidth(40, pickupDef), pickupDef.minWidth);
    assert.equal(clampColumnWidth(999, pickupDef), pickupDef.maxWidth);
    assert.equal(clampColumnWidth(150, pickupDef), 150);
});

test('resolveColumnWidths fills defaults and ignores unknown ids', () => {
    const resolved = resolveColumnWidths(SAMPLE_COLUMNS, { freightBill: 180, unknown: 50 });
    assert.equal(resolved.freightBill, 180);
    assert.equal(resolved.status, SAMPLE_COLUMNS[1].defaultWidth);
    assert.equal(resolved.unknown, undefined);
});

test('reset width map matches defaults', () => {
    const custom = resolveColumnWidths(DESKTOP_COLUMNS, { pickup: 200, delivery: 200 });
    assert.equal(widthsDifferFromDefaults(DESKTOP_COLUMNS, custom), true);
    const reset = resolveColumnWidths(DESKTOP_COLUMNS, null);
    assert.equal(widthsDifferFromDefaults(DESKTOP_COLUMNS, reset), false);
});

test('tablet bucket defaults sum under iPad landscape card width', () => {
    const sum = TABLET_COLUMNS.reduce((total, col) => total + col.defaultWidth, 0);
    const expected =
        DISPATCH_COLUMN_WIDTH_TABLET.freightBill +
        DISPATCH_COLUMN_WIDTH_TABLET.status +
        DISPATCH_COLUMN_WIDTH_TABLET.agent +
        DISPATCH_COLUMN_WIDTH_TABLET.driver +
        DISPATCH_COLUMN_WIDTH_TABLET.pickup +
        DISPATCH_COLUMN_WIDTH_TABLET.delivery +
        DISPATCH_COLUMN_WIDTH_TABLET.rpm;
    assert.equal(sum, expected);
    assert.equal(sum, 634);
});

test('sanitizeStoredOverrides drops default-equivalent widths', () => {
    const freight = DESKTOP_COLUMNS.find((col) => col.id === 'freightBill')!;
    const onlyDefault = sanitizeStoredOverrides(DESKTOP_COLUMNS, { freightBill: freight.defaultWidth });
    assert.equal(onlyDefault, null);
    const custom = sanitizeStoredOverrides(DESKTOP_COLUMNS, { freightBill: freight.defaultWidth + 10 });
    assert.deepEqual(custom, { freightBill: freight.defaultWidth + 10 });
});

test('localStorage keys include user, tenant, and bucket', () => {
    const key = columnWidthLocalStorageKey('loads-dispatch', 'user-a', 'tenant-b', 'tablet');
    assert.match(key, /loads-dispatch/);
    assert.match(key, /user-a/);
    assert.match(key, /tenant-b/);
    assert.match(key, /tablet$/);
});

test('loads column widths profile parses and patches per tenant bucket', () => {
    const tenant = '22222222-2222-4222-8222-222222222202';
    const parsed = parseLoadsColumnWidthsProfile({
        v: 2,
        byTenant: {
            [tenant]: {
                desktop: { pickup: 160 },
                tablet: { pickup: 130, delivery: 140 },
            },
        },
    });
    assert.deepEqual(readLoadsColumnWidthsForBucket(parsed, tenant, 'desktop'), { pickup: 160 });
    assert.deepEqual(readLoadsColumnWidthsForBucket(parsed, tenant, 'tablet'), { pickup: 130, delivery: 140 });
    const cleared = patchLoadsColumnWidthsProfile(parsed, tenant, 'desktop', null);
    assert.equal(cleared.byTenant[tenant]?.desktop, undefined);
    assert.ok(cleared.byTenant[tenant]?.tablet);
    const empty = patchLoadsColumnWidthsProfile(emptyLoadsColumnWidthsProfile(), tenant, 'tablet', null);
    assert.deepEqual(empty.byTenant, {});
});

test('migration adds loads_column_widths with authenticated update grant', () => {
    const migration = read('supabase/migrations/20261221163000_user_profiles_loads_column_widths.sql');
    assert.match(migration, /loads_column_widths jsonb/);
    assert.match(migration, /GRANT UPDATE \(loads_column_widths\)/);
});

test('dispatch board wires resizable headers and table preferences hook', () => {
    const board = read('components/loads/dispatch-board.tsx');
    assert.match(board, /useLoadsDispatchTablePreferences/);
    assert.match(board, /ResizableColumnHeader/);
    assert.doesNotMatch(board, /Reset widths/);
});