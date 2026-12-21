import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = process.cwd();

function read(relativePath: string): string {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('dispatch board renders Vristo KPI cards from a dedicated component', () => {
    const board = read('components/loads/dispatch-board.tsx');
    const cards = read('components/loads/dispatch-kpi-cards.tsx');
    assert.match(board, /<DispatchKpiCards loads=\{rows\} tablePeriod=/);
    assert.match(board, /<LoadsToolbar/);
    const tabs = read('components/loads/loads-line-tabs.tsx');
    assert.match(tabs, /border-primary text-primary/);
    assert.doesNotMatch(board, /function Kpi\(/);
    assert.match(
        cards,
        /mb-4 grid auto-rows-fr grid-cols-1 items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4/,
    );
    assert.match(cards, /panel flex h-full flex-col justify-between !p-4/);
    assert.match(cards, />Active Loads</);
    assert.match(cards, />BCO Gross</);
    assert.match(cards, />Avg Rate Per Mile</);
    assert.match(cards, /rpmSparklineSeries/);
    assert.match(cards, /grid grid-cols-2 gap-4/);
    assert.match(cards, /react-apexcharts/);
    assert.match(cards, /TevuLoader/);
    assert.match(cards, /priorKpiPeriodLabel/);
    assert.match(cards, />Fuel Surcharge</);
    assert.match(cards, /compareFuelSurchargePeriod/);
    assert.match(cards, /from-\[#00ab55\] to-\[#1abc9c\]/);
    assert.match(cards, /text-\[#009688\]/);
    assert.match(cards, /sumKpiBcoLinehaulShareCents/);
    assert.match(cards, /from '@\/components\/dropdown'/);
});

test('loads page passes canDeleteLoads for carrier owners and platform admins', () => {
    const page = read('app/(defaults)/loads/page.tsx');
    assert.match(page, /canDeleteLoads=\{access\.role === 'tenant_owner' \|\| access\.role === 'platform_super_admin'\}/);
});

test('loads table keeps city and state on one nowrap segment', () => {
    const route = read('components/loads/load-route-text.tsx');
    const board = read('components/loads/dispatch-board.tsx');
    const fixture = read('lib/loads/visual-fixture-loads.ts');
    assert.match(route, /data-loads-city-state/);
    assert.match(route, /whitespace-nowrap/);
    assert.match(board, /LoadsPlaceLine/);
    assert.match(board, /LoadRouteNowrap/);
    assert.match(board, /loads-dispatch-datatable datatables hidden min-w-0 w-full overflow-x-auto md:block/);
    assert.match(board, /panel !p-3 sm:!p-5/);
    const contentAnimation = read('components/layouts/content-animation.tsx');
    assert.match(contentAnimation, /pathname\?\.startsWith\('\/loads'\)/);
    assert.match(contentAnimation, /px-3 pb-5 pt-5 sm:px-4 sm:pb-6 sm:pt-6 xl:p-6/);
    const dispatch = read('lib/loads/dispatch.ts');
    assert.match(dispatch, /DISPATCH_COLUMN_WIDTH/);
    assert.match(dispatch, /LOADS_TABLE_PREVIEW_COLUMNS/);
    assert.match(read('styles/tailwind.css'), /loads-dispatch-datatable .mantine-datatable-table/);
    assert.match(read('styles/tailwind.css'), /width: 100%/);
    assert.match(read('styles/tailwind.css'), /min-width: max-content/);
    assert.match(dispatch, /DISPATCH_COLUMN_WIDTH_TABLET/);
    assert.match(fixture, /originCity: 'Orlando'/);
    assert.match(fixture, /destinationCity: 'Charlotte'/);
    assert.match(fixture, /destinationState: 'NC'/);
    assert.match(fixture, /originCity: 'Tampa'/);
    assert.match(fixture, /destinationCity: 'Savannah'/);
    assert.match(fixture, /destinationState: 'GA'/);
});

test('loads toolbar uses container queries for compact selects and row layout', () => {
    const toolbar = read('components/loads/loads-toolbar.tsx');
    const css = read('styles/tailwind.css');
    assert.match(toolbar, /loads-toolbar/);
    assert.match(css, /container-name: loads-toolbar/);
    assert.match(css, /@container loads-toolbar \(min-width: 500px\) and \(max-width: 639px\)/);
    assert.match(css, /@container loads-toolbar \(min-width: 640px\)/);
    assert.match(css, /@container loads-toolbar \(min-width: 900px\)/);
    assert.match(css, /max-width: 22\.5rem/);
});

test('dispatch board uses company week definition for period filters', () => {
    const board = read('components/loads/dispatch-board.tsx');
    const page = read('app/(defaults)/loads/page.tsx');
    assert.match(page, /weekDefinition=\{weekDefinition \?\? DEFAULT_WEEK_DEFINITION\}/);
    assert.match(board, /weekDef: weekDefinition/);
    assert.match(board, /DEFAULT_LOADS_APPLIED_FILTERS/);
    const dispatch = read('lib/loads/dispatch.ts');
    assert.match(dispatch, /last_week: 'Last Week'/);
});