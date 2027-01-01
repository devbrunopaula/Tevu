import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { generateApiKey, newId } from '../lib/api/v1/keys';
import { MemoryApiStore } from '../lib/api/v1/memory-store';
import type { ApiKeyRecord, ApiScope } from '../lib/api/v1/types';
import { canSeeCompanyReports } from '../lib/reports/access';
import { buildReportSnapshot, deltaFrom, operatingCosts, settlementEquation, sheetRows, topN } from '../lib/reports/aggregate';
import { snapshotToCsv } from '../lib/reports/csv';
import { buildExportResponse } from '../lib/reports/export';
import { handleReportsExport, handleReportsSheets, handleReportsSummary } from '../lib/reports/api-handlers';
import { MemoryReportsStore } from '../lib/reports/api-store';
import { buildReportPdfBytes, fitReportLogo, TEVU_LOCKUP_PNG_PATH, TEVU_REPORT_LOGO_BOX } from '../lib/reports/pdf';
import { inflateSync } from 'node:zlib';
import { parseReportFilters, reportsHref } from '../lib/reports/query';
import { reportsVisualBundle, reportsVisualSnapshot } from '../lib/reports/visual-fixture';
import { snapshotToXlsx } from '../lib/reports/xlsx';
import type { ReportSourceBundle, ReportSourceLoad } from '../lib/reports/types';
import { canAccessPath, visibleNavHrefs } from '../lib/auth/access';

const root = process.cwd();
const now = new Date('2026-12-31T12:00:00.000Z');
const tenantA = '00000000-0000-4000-8000-0000000000b1';
const tenantB = '00000000-0000-4000-8000-0000000000b2';

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function sourceLoad(patch: Partial<ReportSourceLoad> & Pick<ReportSourceLoad, 'id' | 'tenantId'>): ReportSourceLoad {
    return {
        loadNumber: patch.id,
        status: 'delivered',
        agentCode: 'SAV',
        driverName: 'Alex',
        originCity: 'Savannah',
        originState: 'GA',
        destinationCity: 'Charlotte',
        destinationState: 'NC',
        pickupDate: '2026-06-10',
        deliveryDate: '2026-06-11',
        loadedMiles: 300,
        deadheadMiles: 20,
        linehaulCents: 100000,
        fscCents: 10000,
        accessorialsCents: 0,
        bcoGrossCents: 110000,
        rpm: 3.4,
        brokerOrAgent: 'Northline Foods',
        truckNumber: 'TRK-104',
        trailerNumber: null,
        referenceNumber: null,
        customerName: 'Northline Foods',
        shipperName: 'Portside Distribution',
        ...patch,
    };
}

function bundle(tenantId: string, loads: ReportSourceLoad[]): ReportSourceBundle {
    return {
        tenantId,
        companyName: tenantId === tenantA ? 'North Freight' : 'South Freight',
        loads,
        settlements: [],
        fuel: [],
        maintenance: [],
        costPerMile: 1.2,
        driverPayPerMile: 0.5,
        truckCostPerMile: 0.2,
    };
}

test('settlement waterfall math is gross plus refunds minus deductions', () => {
    const equation = settlementEquation(26852057, 274219, 9053364);
    assert.equal(equation.settledCents, 26852057 + 274219 - 9053364);
    const snapshot = reportsVisualSnapshot();
    assert.equal(snapshot.annual.equation.settledCents, snapshot.annual.equation.grossCents + snapshot.annual.equation.refundsCents - snapshot.annual.equation.deductionsCents);
    assert.equal(snapshot.weekly.equation.settledCents, snapshot.weekly.equation.grossCents + snapshot.weekly.equation.refundsCents - snapshot.weekly.equation.deductionsCents);
});

function assertReportInvariants(snapshot: ReturnType<typeof reportsVisualSnapshot>) {
    const weeklyGross = snapshot.weekly.freight.reduce((sum, row) => sum + row.grossCents, 0);
    const weeklyDeductions = snapshot.weekly.deductions.reduce((sum, row) => sum + row.amountCents, 0);
    assert.equal(snapshot.weekly.equation.grossCents, weeklyGross);
    assert.equal(snapshot.weekly.equation.deductionsCents, weeklyDeductions);
    assert.equal(snapshot.weekly.equation.settledCents, snapshot.weekly.equation.grossCents + snapshot.weekly.equation.refundsCents - snapshot.weekly.equation.deductionsCents);

    const annualGross = snapshot.annual.bills.reduce((sum, row) => sum + row.grossCents, 0);
    const annualDeductions = snapshot.annual.deductions.reduce((sum, row) => sum + row.amountCents, 0);
    assert.equal(snapshot.annual.equation.grossCents, annualGross);
    assert.equal(snapshot.annual.equation.deductionsCents, annualDeductions);
    assert.equal(snapshot.annual.equation.settledCents, snapshot.annual.equation.grossCents + snapshot.annual.equation.refundsCents - snapshot.annual.equation.deductionsCents);
    assert.equal(
        snapshot.annual.weeks.reduce((sum, row) => sum + row.revenueCents, 0),
        annualGross,
    );
    assert.equal(
        snapshot.annual.weeks.reduce((sum, row) => sum + row.settledCents, 0),
        snapshot.annual.equation.settledCents,
    );

    assert.ok(snapshot.kpis.netProfit.current <= snapshot.kpis.grossRevenue.current);
    assert.equal(snapshot.kpis.netProfit.current, snapshot.kpis.grossRevenue.current - snapshot.expenseTotalCents);
    assert.equal(snapshot.kpis.settledAmount.current, snapshot.annual.equation.settledCents);
    assert.equal(snapshot.settlementKpis.gross.current, snapshot.annual.equation.grossCents);
    assert.equal(snapshot.settlementKpis.deductions.current, snapshot.annual.equation.deductionsCents);
}

test('weekly, annual, and overview totals stay internally consistent', () => {
    const overview = reportsVisualSnapshot({ week: '2026-12-21', period: 'year', year: '2026' });
    const weekly = reportsVisualSnapshot({ week: '2026-12-21', period: 'year', year: '2026', sheet: 'weekly' });
    const annual = reportsVisualSnapshot({ week: '2026-12-21', period: 'year', year: '2026', tab: 'settlements', sheet: 'annual' });
    assertReportInvariants(overview);
    assertReportInvariants(weekly);
    assertReportInvariants(annual);

    const bundle = reportsVisualBundle();
    const miles = overview.kpis.billedMiles.current;
    const costs = operatingCosts(bundle, miles, bundle.fuel, bundle.maintenance, bundle.settlements);
    assert.equal(overview.expenseTotalCents, costs.total);
    assert.equal(overview.kpis.netProfit.current, overview.kpis.grossRevenue.current - costs.total);
    assert.ok(overview.kpis.grossRevenue.current - overview.expenseTotalCents < overview.kpis.grossRevenue.current || overview.expenseTotalCents === 0);

    const december = overview.revenueByMonth.find((point) => point.month === 12);
    const november = overview.revenueByMonth.find((point) => point.month === 11);
    assert.ok((december?.currentCents ?? 0) > (november?.currentCents ?? 0) * 0.5);
    assert.ok((december?.previousCents ?? 0) > 1_000_000);
    assert.equal(december?.partial, true);
    assert.equal(overview.revenueByMonth.find((point) => point.month === 1)?.currentCents != null, true);
});

test('period-over-period deltas compare the same range last year', () => {
    assert.deepEqual(deltaFrom(110, 100), { current: 110, previous: 100, deltaPercent: 10, direction: 'up' });
    assert.deepEqual(deltaFrom(90, 100), { current: 90, previous: 100, deltaPercent: -10, direction: 'down' });
    assert.equal(deltaFrom(50, 0).deltaPercent, null);
    const snapshot = buildReportSnapshot(
        bundle(tenantA, [
            sourceLoad({ id: 'now', tenantId: tenantA, pickupDate: '2026-06-10', bcoGrossCents: 200000 }),
            sourceLoad({ id: 'then', tenantId: tenantA, pickupDate: '2025-06-10', bcoGrossCents: 100000 }),
        ]),
        parseReportFilters({ period: 'year', year: '2026' }, now),
        now,
    );
    assert.equal(snapshot.kpis.grossRevenue.current, 200000);
    assert.equal(snapshot.kpis.grossRevenue.previous, 100000);
    assert.equal(snapshot.kpis.grossRevenue.deltaPercent, 100);
    assert.equal(snapshot.kpis.grossRevenue.direction, 'up');
});

test('top-N ranks customers, agencies, lanes, and shippers', () => {
    const rows = topN(
        [
            { id: 'a', value: 10 },
            { id: 'b', value: 40 },
            { id: 'c', value: 25 },
        ],
        5,
        (row) => row.value,
    );
    assert.deepEqual(
        rows.map((row) => row.id),
        ['b', 'c', 'a'],
    );
    const snapshot = reportsVisualSnapshot({ tab: 'revenue', top: '5' });
    assert.ok(snapshot.topCustomers.length <= 5);
    assert.ok(snapshot.topCustomers[0]!.revenueCents >= (snapshot.topCustomers[1]?.revenueCents ?? 0));
    assert.ok(snapshot.topAgencies.length > 0);
    assert.ok(snapshot.topLanes.length > 0);
    assert.ok(snapshot.topShippers.length > 0);
    const all = reportsVisualSnapshot({ tab: 'revenue', top: 'all' });
    assert.ok(all.topCustomers.length >= snapshot.topCustomers.length);
});

test('URL filters persist tab, sheet, and period defaults', () => {
    const overview = parseReportFilters({}, now);
    assert.equal(overview.tab, 'overview');
    assert.equal(overview.sheet, 'weekly');
    const settlements = parseReportFilters({ tab: 'settlements' }, now);
    assert.equal(settlements.sheet, 'annual');
    const revenue = parseReportFilters({ tab: 'revenue' }, now);
    assert.equal(revenue.sheet, 'loads');
    const kept = parseReportFilters({ tab: 'overview', sheet: 'expenses', truck: 'TRK-104' }, now);
    assert.equal(kept.sheet, 'expenses');
    assert.match(reportsHref(kept), /sheet=expenses/);
    assert.match(reportsHref(kept), /truck=TRK-104/);
});

test('CSV, XLSX, and PDF exports contain the active sheet and branding footer', async () => {
    const snapshot = reportsVisualSnapshot({ sheet: 'loads' });
    const csv = snapshotToCsv(snapshot, 'loads');
    assert.match(csv, /Load #/);
    assert.match(csv, /L-1042/);
    const xlsx = snapshotToXlsx(snapshot);
    assert.equal(xlsx.subarray(0, 2).toString(), 'PK');
    assert.match(xlsx.toString('utf8'), /Weekly Settlements/);
    const pdf = await buildReportPdfBytes({ snapshot, paper: 'letter' });
    assert.equal(Buffer.from(pdf.subarray(0, 4)).toString(), '%PDF');
    assert.match(read('lib/reports/pdf.ts'), /Generated by Tevu • Manage every mile • page/);
    assert.match(read('lib/reports/pdf.ts'), /Deductions/);
    assert.match(read('lib/reports/pdf.ts'), /Settled amount/);
    assert.match(read('lib/reports/pdf.ts'), /continued/);
    const { PDFDocument } = await import('pdf-lib');
    const weeklyPdf = await buildReportPdfBytes({ snapshot: reportsVisualSnapshot({ sheet: 'weekly', week: '2026-12-21' }), paper: 'letter' });
    const weeklyDoc = await PDFDocument.load(weeklyPdf);
    assert.ok(weeklyDoc.getPageCount() >= 1);
    const annualPdf = await buildReportPdfBytes({ snapshot: reportsVisualSnapshot({ sheet: 'annual', tab: 'settlements' }), paper: 'letter', includeAllTabs: true });
    const annualDoc = await PDFDocument.load(annualPdf);
    assert.ok(annualDoc.getPageCount() >= 2);
    const a4 = await buildReportPdfBytes({ snapshot, paper: 'a4' });
    assert.ok(a4.byteLength > 500);
});

function pngSize(bytes: Buffer): { width: number; height: number } {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function drawnImageSizes(pdfBytes: Uint8Array): Array<{ width: number; height: number }> {
    const raw = Buffer.from(pdfBytes).toString('latin1');
    const sizes: Array<{ width: number; height: number }> = [];
    const streamPattern = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let match: RegExpExecArray | null;
    while ((match = streamPattern.exec(raw))) {
        let content = match[1] ?? '';
        try {
            content = inflateSync(Buffer.from(content, 'latin1')).toString('latin1');
        } catch {
            // Uncompressed content streams stay as latin1 text.
        }
        const blockPattern = /q([\s\S]*?)\/Image-\S+ Do/g;
        let block: RegExpExecArray | null;
        while ((block = blockPattern.exec(content))) {
            const transforms = [...(block[1] ?? '').matchAll(/([\d.]+) 0 0 ([\d.]+) [\d.]+ [\d.]+ cm/g)];
            const scaled = transforms
                .map((item) => ({ width: Number(item[1]), height: Number(item[2]) }))
                .sort((left, right) => right.width * right.height - left.width * left.height)[0];
            if (scaled) {
                sizes.push(scaled);
            }
        }
    }
    return sizes;
}

test('PDF report logo keeps the source lockup aspect ratio', async () => {
    const source = readFileSync(path.join(root, TEVU_LOCKUP_PNG_PATH));
    const intrinsic = pngSize(source);
    assert.ok(intrinsic.width >= 600);
    const fitted = fitReportLogo(intrinsic.width, intrinsic.height, TEVU_REPORT_LOGO_BOX.width, TEVU_REPORT_LOGO_BOX.height);
    assert.ok(fitted.width >= 120 && fitted.width <= 140);
    assert.ok(fitted.height >= 50 && fitted.height <= 58);
    assert.doesNotMatch(read('lib/reports/pdf.ts'), /height: 22/);
    assert.match(read('lib/reports/pdf.ts'), /scaleToFit/);
    assert.match(read('components/reports/reports-print-view.tsx'), /h-\[54px\] w-auto/);
    assert.match(read('components/reports/reports-print-view.tsx'), /object-contain/);

    const pdf = await buildReportPdfBytes({ snapshot: reportsVisualSnapshot({ sheet: 'weekly', week: '2026-12-21' }), paper: 'letter' });
    const drawn = drawnImageSizes(pdf);
    assert.ok(drawn.length >= 1);
    const logo = drawn[0]!;
    const sourceRatio = intrinsic.width / intrinsic.height;
    const drawnRatio = logo.width / logo.height;
    assert.ok(Math.abs(drawnRatio - sourceRatio) / sourceRatio < 0.01);
    assert.ok(logo.width >= 120 && logo.width <= 140);
    assert.ok(logo.height >= 50 && logo.height <= 58);

    const companyPdf = await buildReportPdfBytes({
        snapshot: reportsVisualSnapshot({ sheet: 'weekly', week: '2026-12-21' }),
        paper: 'letter',
        logoBytes: source,
    });
    const companyLogo = drawnImageSizes(companyPdf)[0]!;
    const companyRatio = companyLogo.width / companyLogo.height;
    assert.ok(Math.abs(companyRatio - sourceRatio) / sourceRatio < 0.01);
    assert.ok(companyLogo.width <= 140);
    assert.ok(companyLogo.height <= 56);
});

test('export route denies drivers and unsigned sessions stay role-checked', async () => {
    const snapshot = reportsVisualSnapshot();
    const denied = await buildExportResponse({
        role: 'driver',
        snapshot,
        format: 'csv',
        includeAll: false,
        paper: 'letter',
        tenantId: snapshot.filters.year ? 'tenant' : null,
    });
    assert.equal(denied.status, 403);
    const allowed = await buildExportResponse({
        role: 'tenant_owner',
        snapshot,
        format: 'csv',
        includeAll: false,
        paper: 'letter',
        tenantId: null,
    });
    assert.equal(allowed.status, 200);
    assert.match(await allowed.text(), /Freight bill|Load #/);
    assert.equal(canSeeCompanyReports('dispatcher'), true);
    assert.equal(canSeeCompanyReports('driver'), false);
    assert.equal(canAccessPath('driver', '/reports'), false);
    assert.equal(visibleNavHrefs('tenant_owner').includes('/reports'), true);
});

async function addKey(memory: MemoryApiStore, tenantId: string, scopes: ApiScope[]) {
    const generated = generateApiKey();
    const record: ApiKeyRecord = {
        id: newId(),
        tenantId,
        name: 'Reports',
        keyPrefix: generated.keyPrefix,
        keyHash: generated.keyHash,
        scopes,
        expiresAt: null,
        rateLimitPerMinute: 60,
        lastUsedAt: null,
        revokedAt: null,
        createdAt: now.toISOString(),
    };
    await memory.insertKey(record, '00000000-0000-4000-8000-0000000000a1');
    return generated.plaintext;
}

function authed(url: string, token: string) {
    return new Request(url, { headers: { authorization: `Bearer ${token}` } });
}

test('Tenant A cannot read Tenant B report summary, sheets, or export', async () => {
    const memory = new MemoryApiStore();
    memory.addCompany(tenantA, 'North Freight', 'fleet');
    memory.addCompany(tenantB, 'South Freight', 'enterprise');
    const secretA = await addKey(memory, tenantA, ['reports:read']);
    const secretB = await addKey(memory, tenantB, ['loads:read']);
    const reports = new MemoryReportsStore(
        new Map([
            [tenantA, bundle(tenantA, [sourceLoad({ id: 'A-1', tenantId: tenantA, loadNumber: 'A-100', bcoGrossCents: 111000 })])],
            [tenantB, bundle(tenantB, [sourceLoad({ id: 'B-9', tenantId: tenantB, loadNumber: 'SECRET-B-99', bcoGrossCents: 999999 })])],
        ]),
    );

    const summary = await handleReportsSummary(authed('https://tevu.app/api/v1/reports/summary?period=year&year=2026', secretA), memory, reports, now);
    assert.equal(summary.status, 200);
    const summaryText = await summary.text();
    assert.match(summaryText, /111000/);
    assert.equal(summaryText.includes('999999'), false);
    assert.equal(summaryText.includes('SECRET-B-99'), false);

    const sheets = await handleReportsSheets(authed('https://tevu.app/api/v1/reports/sheets?sheet=loads&period=year&year=2026', secretA), memory, reports, now);
    const sheetsText = await sheets.text();
    assert.match(sheetsText, /A-100/);
    assert.equal(sheetsText.includes('SECRET-B-99'), false);

    const exported = await handleReportsExport(authed('https://tevu.app/api/v1/reports/export?format=csv&sheet=loads&period=year&year=2026', secretA), memory, reports, now);
    const exportText = await exported.text();
    assert.match(exportText, /A-100/);
    assert.equal(exportText.includes('SECRET-B-99'), false);

    const missingScope = await handleReportsSummary(authed('https://tevu.app/api/v1/reports/summary', secretB), memory, reports, now);
    assert.equal(missingScope.status, 403);
});

test('report queries stay tenant-scoped and the page matches the approved shell', () => {
    assert.match(read('lib/reports/queries.ts'), /listTenantLoads\(input\.tenantId\)/);
    assert.match(read('lib/reports/queries.ts'), /listSettlements\(input\.tenantId/);
    assert.match(read('lib/reports/api-store.ts'), /eq\('tenant_id', tenantId\)/);
    assert.match(read('lib/reports/queries.ts'), /signedCompanyLogoUrl/);
    assert.match(read('app/(defaults)/reports/page.tsx'), /requireAccess\('\/reports'\)/);
    assert.match(read('app/(defaults)/loads/reports/page.tsx'), /redirect\('\/reports\?tab=profitability'\)/);
    assert.match(read('components/layouts/sidebar.tsx'), /href: '\/reports'/);
    assert.match(read('components/layouts/nav-items.tsx'), /href: '\/reports'/);
    assert.match(read('components/reports/reports-table.tsx'), /Reset Defaults/);
    assert.match(read('components/reports/reports-board.tsx'), /usePersistentColumnWidths|ReportsDataTable/);
    assert.match(read('components/reports/reports-table.tsx'), /usePersistentColumnWidths/);
    assert.match(read('lib/api/v1/openapi.ts'), /Reports/);
    assert.match(read('lib/api/v1/docs-content.ts'), /reports:read/);
    assert.match(read('lib/app-version.ts'), /1\.8\.0/);
    assert.doesNotMatch(read('components/reports/reports-board.tsx'), /Landstar|BCODash/);
    assert.doesNotMatch(read('components/reports/reports-board.tsx'), /style=\{\{/);
    const weekly = sheetRows(reportsVisualSnapshot({ week: '2026-12-21' }), 'weekly');
    assert.ok(weekly.rows.length > 0);
    void reportsVisualBundle;
});
