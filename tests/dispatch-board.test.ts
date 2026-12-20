import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = process.cwd();

function read(relativePath: string): string {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('dispatch board KPI cards use equal-height grid and flex layout', () => {
    const board = read('components/loads/dispatch-board.tsx');
    assert.match(
        board,
        /mb-6 grid auto-rows-fr grid-cols-1 items-stretch gap-6 sm:grid-cols-2 xl:grid-cols-4/,
    );
    assert.match(board, /panel flex h-full min-h-\[116px\] flex-col justify-between/);
    assert.match(board, /<Kpi title="Active Loads"/);
    assert.match(board, /<Kpi title=\{`BCO Gross · \$\{periodLabel\}`\}/);
    assert.match(board, /<Kpi title=\{`Avg RPM · \$\{periodLabel\}`\}/);
    assert.match(board, /<Kpi title="Missing PODs"/);
});

test('loads page passes canDeleteLoads for carrier owners and platform admins', () => {
    const page = read('app/(defaults)/loads/page.tsx');
    assert.match(page, /canDeleteLoads=\{access\.role === 'tenant_owner' \|\| access\.role === 'platform_super_admin'\}/);
});

test('dispatch board uses company week definition for period filters', () => {
    const board = read('components/loads/dispatch-board.tsx');
    const page = read('app/(defaults)/loads/page.tsx');
    assert.match(page, /weekDefinition=\{weekDefinition \?\? DEFAULT_WEEK_DEFINITION\}/);
    assert.match(board, /loadsInPeriod\(rows, period, now, weekDefinition\)/);
    assert.match(board, /weekDef: weekDefinition/);
    assert.match(board, /DISPATCH_PERIODS\.map/);
    const dispatch = read('lib/loads/dispatch.ts');
    assert.match(dispatch, /last_week: 'Last Week'/);
});