'use client';

import IconCalendar from '@/components/icon/icon-calendar';
import { LoadsLineTabs } from '@/components/loads/loads-line-tabs';
import { LOADS_PAGE_TITLE } from '@/components/loads/loads-tab-header';
import { ResizableColumnHeader } from '@/components/table/resizable-column-header';
import {
    REPORTS_COLUMNS,
    REPORTS_COLUMN_LABELS,
    REPORTS_DATE_PRESETS,
    REPORTS_DATE_PRESET_LABELS,
    type ReportsColumnId,
    type ReportsTruckRow,
} from '@/lib/loads/reports';

/** Approved Figma 4502:2 sample rows for Playwright screenshots. */
const FIGMA_ROWS: Array<Pick<ReportsTruckRow, 'id' | 'truckLabel' | 'loadCount' | 'miles' | 'revenueCents' | 'driverCents' | 'fuelCents' | 'truckCostCents' | 'netEarningsCents' | 'netPerMile'>> = [
    { id: '104', truckLabel: 'TRK-104', loadCount: 6, miles: 7180, revenueCents: 1842000, driverCents: 520000, fuelCents: 410000, truckCostCents: 280000, netEarningsCents: 632000, netPerMile: 0.88 },
    { id: '208', truckLabel: 'TRK-208', loadCount: 5, miles: 6060, revenueCents: 1564000, driverCents: 448000, fuelCents: 352000, truckCostCents: 240000, netEarningsCents: 524000, netPerMile: 0.86 },
    { id: '312', truckLabel: 'TRK-312', loadCount: 3, miles: 3520, revenueCents: 880000, driverCents: 246000, fuelCents: 198000, truckCostCents: 150000, netEarningsCents: 286000, netPerMile: 0.81 },
];

const TOTAL = {
    truckCount: 3,
    loadCount: 14,
    miles: 16760,
    revenueCents: 4286000,
    driverCents: 1214000,
    fuelCents: 960000,
    truckCostCents: 670000,
    netEarningsCents: 1442000,
    netPerMile: 0.86,
};

function dollars(cents: number): string {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(cents / 100);
}

function miles(value: number, suffix = false): string {
    const body = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(value));
    return suffix ? `${body} mi` : body;
}

function netMi(value: number): string {
    return `$${value.toFixed(2)}/mi`;
}

function moneyTone(cents: number): string {
    if (cents > 0) {
        return 'text-[#00ab55]';
    }
    if (cents < 0) {
        return 'text-[#e7515a]';
    }
    return 'text-[#0e1726]';
}

function cell(row: (typeof FIGMA_ROWS)[number], id: ReportsColumnId) {
    switch (id) {
        case 'truck':
            return (
                <span className="inline-flex items-center gap-2 whitespace-nowrap font-bold text-[#0e1726]">
                    <span aria-hidden className="inline-block h-6 w-[3px] rounded-[2px] bg-[#4361ee]" />
                    {row.truckLabel}
                </span>
            );
        case 'loads':
            return <span className="whitespace-nowrap tabular-nums">{row.loadCount}</span>;
        case 'miles':
            return <span className="whitespace-nowrap tabular-nums">{miles(row.miles)}</span>;
        case 'revenue':
            return <span className="whitespace-nowrap tabular-nums">{dollars(row.revenueCents)}</span>;
        case 'driver':
            return <span className="whitespace-nowrap tabular-nums">{dollars(row.driverCents)}</span>;
        case 'fuel':
            return <span className="whitespace-nowrap tabular-nums">{dollars(row.fuelCents)}</span>;
        case 'truckCost':
            return <span className="whitespace-nowrap tabular-nums">{dollars(row.truckCostCents)}</span>;
        case 'netEarnings':
            return <span className={`whitespace-nowrap font-semibold tabular-nums ${moneyTone(row.netEarningsCents)}`}>{dollars(row.netEarningsCents)}</span>;
        case 'netPerMile':
            return <span className="whitespace-nowrap font-semibold tabular-nums text-primary">{netMi(row.netPerMile ?? 0)}</span>;
        default: {
            const exhaustive: never = id;
            return exhaustive;
        }
    }
}

function footer(id: ReportsColumnId) {
    switch (id) {
        case 'truck':
            return 'Total';
        case 'loads':
            return String(TOTAL.loadCount);
        case 'miles':
            return miles(TOTAL.miles);
        case 'revenue':
            return dollars(TOTAL.revenueCents);
        case 'driver':
            return dollars(TOTAL.driverCents);
        case 'fuel':
            return dollars(TOTAL.fuelCents);
        case 'truckCost':
            return dollars(TOTAL.truckCostCents);
        case 'netEarnings':
            return dollars(TOTAL.netEarningsCents);
        case 'netPerMile':
            return netMi(TOTAL.netPerMile);
        default: {
            const exhaustive: never = id;
            return exhaustive;
        }
    }
}

const COL_WIDTH: Record<ReportsColumnId, string> = {
    truck: '12%',
    loads: '8%',
    miles: '9%',
    revenue: '11%',
    driver: '9%',
    fuel: '8%',
    truckCost: '14%',
    netEarnings: '16%',
    netPerMile: '13%',
};

function ExportButton() {
    return (
        <button type="button" className="btn btn-outline-primary h-[38px] min-h-[38px] whitespace-nowrap px-4 text-sm">
            Export CSV
        </button>
    );
}

function DateField({ label, value }: { label: string; value: string }) {
    return (
        <div className="min-w-0">
            <p className="mb-1 text-[12px] font-semibold text-[#888ea8]">{label}</p>
            <button type="button" className="flex h-9 min-w-[148px] items-center justify-between gap-2 rounded-[6px] border border-[#e0e6ed] bg-white px-3 text-left text-[13px] font-semibold text-[#3b3f5c]">
                <span className="truncate">{value}</span>
                <IconCalendar className="h-4 w-4 shrink-0 text-[#888ea8]" />
            </button>
        </div>
    );
}

function Kpi({ label, value, detail }: { label: string; value: string; detail: string }) {
    return (
        <article className="rounded-[6px] bg-white px-4 py-3 shadow-[0px_2px_6px_0px_rgba(0,0,0,0.04)] md:min-h-[104px] md:px-5 md:py-4">
            <p className="text-[13px] font-semibold text-[#888ea8]">{label}</p>
            <p className="mt-1 text-2xl font-bold leading-none text-[#0e1726] tabular-nums md:text-[24px]">{value}</p>
            <p className="mt-2 text-xs text-[#888ea8]">{detail}</p>
        </article>
    );
}

function MobileStat({ label, value, valueClass = '' }: { label: string; value: string; valueClass?: string }) {
    return (
        <div className="flex items-baseline justify-between gap-2">
            <dt className="text-[#888ea8]">{label}</dt>
            <dd className={`font-semibold tabular-nums text-[#0e1726] ${valueClass}`.trim()}>{value}</dd>
        </div>
    );
}

/** Playwright / SSR fixture: same chrome, cards, and truck rows as ReportsBoard. */
export function LoadsVisualReportsPreview() {
    return (
        <div data-reports-preview className="pb-24 md:pb-0">
            <div className="mb-6 flex min-w-0 flex-col gap-4 lg:mb-8">
                <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <h1 className={LOADS_PAGE_TITLE}>Reports</h1>
                    <div className="hidden min-w-0 justify-end lg:flex">
                        <ExportButton />
                    </div>
                </div>
                <LoadsLineTabs role="tenant_owner" />
                <div className="flex min-w-0 justify-end lg:hidden">
                    <ExportButton />
                </div>
            </div>
            <div className="mb-4 grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
                <Kpi label="Gross" value="$42,860" detail="14 loads · Last 30 Days" />
                <Kpi label="Loaded Miles" value="14,920 mi" detail="89% loaded" />
                <Kpi label="Deadhead Miles" value="1,840 mi" detail="11% deadhead" />
                <Kpi label="Rate per Mile" value="$2.87 / mi" detail="Gross ÷ loaded miles" />
            </div>
            <div className="panel relative !p-3 md:!p-4 xl:!p-5">
                <div className="mb-4 flex min-w-0 flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
                    <div className="flex min-w-0 flex-wrap gap-2">
                        {REPORTS_DATE_PRESETS.map((item) => {
                            const active = item === 'last_30';
                            return (
                                <button
                                    key={item}
                                    type="button"
                                    className={`inline-flex h-9 items-center rounded-full border px-3 text-[13px] font-semibold ${
                                        active ? 'border-[#4361ee] bg-[#4361ee] text-white' : 'border-[#e0e6ed] bg-white text-[#3b3f5c]'
                                    }`}
                                >
                                    {REPORTS_DATE_PRESET_LABELS[item]}
                                </button>
                            );
                        })}
                    </div>
                    <div className="flex min-w-0 items-end justify-end gap-2">
                        <button type="button" className="h-9 shrink-0 text-[13px] font-semibold text-primary">
                            Columns
                        </button>
                        <DateField label="From" value="Nov 21, 2026" />
                        <DateField label="To" value="Dec 21, 2026" />
                    </div>
                </div>
                <p className="mb-3 text-[12px] text-[#888ea8]">Changing the date range updates the 4 cards above and this table.</p>
                <div className="reports-profit-cards space-y-3">
                    {FIGMA_ROWS.map((row) => (
                        <article key={row.id} className="relative rounded-md border border-[#e0e6ed] p-3">
                            <span aria-hidden className="absolute left-0 top-4 h-6 w-[3px] rounded-[2px] bg-[#4361ee]" />
                            <div className="flex items-start justify-between gap-2 ps-2">
                                <p className="font-bold text-[#0e1726]">{row.truckLabel}</p>
                                <p className="text-[13px] font-semibold tabular-nums text-primary">{netMi(row.netPerMile ?? 0)}</p>
                            </div>
                            <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 ps-2 text-sm">
                                <MobileStat label="Loads" value={String(row.loadCount)} />
                                <MobileStat label="Miles" value={miles(row.miles)} />
                                <MobileStat label="Revenue" value={dollars(row.revenueCents)} />
                                <MobileStat label="Driver" value={dollars(row.driverCents)} />
                                <MobileStat label="Fuel" value={dollars(row.fuelCents)} />
                                <MobileStat label="Truck Cost" value={dollars(row.truckCostCents)} />
                                <MobileStat label="Net Earnings" value={dollars(row.netEarningsCents)} valueClass={moneyTone(row.netEarningsCents)} />
                                <MobileStat label="Net / Mile" value={netMi(row.netPerMile ?? 0)} valueClass="text-primary" />
                            </dl>
                        </article>
                    ))}
                    <article className="rounded-md border border-[#e0e6ed] bg-[#f6f8fa] p-3">
                        <p className="font-bold">Total · {TOTAL.truckCount} trucks</p>
                        <p className="mt-2 text-sm">
                            Loads {TOTAL.loadCount} · Miles {miles(TOTAL.miles)}
                        </p>
                        <p className="text-sm">Revenue {dollars(TOTAL.revenueCents)}</p>
                        <p className="text-sm">
                            Driver {dollars(TOTAL.driverCents)} · Fuel {dollars(TOTAL.fuelCents)}
                        </p>
                        <p className="text-sm">Truck Cost {dollars(TOTAL.truckCostCents)}</p>
                        <div className="mt-2 flex items-center justify-between gap-2 text-sm font-semibold">
                            <span className={moneyTone(TOTAL.netEarningsCents)}>Net {dollars(TOTAL.netEarningsCents)}</span>
                            <span className="text-primary">{netMi(TOTAL.netPerMile)}</span>
                        </div>
                    </article>
                </div>
                <div className="reports-profit-table loads-dispatch-datatable datatables min-w-0 w-full overflow-x-auto">
                    <table className="mantine-datatable-table w-full" style={{ tableLayout: 'fixed', minWidth: '100%' }}>
                        <thead className="mantine-datatable-header !bg-[#f6f8fa]">
                            <tr>
                                {REPORTS_COLUMNS.map((id) => (
                                    <th key={id} style={{ width: COL_WIDTH[id] }} className="text-left">
                                        <ResizableColumnHeader
                                            label={REPORTS_COLUMN_LABELS[id]}
                                            resizable
                                            noTruncate
                                            active={false}
                                            onResizePointerDown={() => {}}
                                            onResizeDoubleClick={() => {}}
                                        />
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {FIGMA_ROWS.map((row) => (
                                <tr key={row.id} className="mantine-datatable-row">
                                    {REPORTS_COLUMNS.map((id) => (
                                        <td key={id}>{cell(row, id)}</td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="mantine-datatable-footer !bg-[#f6f8fa] font-bold">
                            <tr>
                                {REPORTS_COLUMNS.map((id) => (
                                    <td key={id}>
                                        <span className={`whitespace-nowrap font-bold tabular-nums ${id === 'netEarnings' ? moneyTone(TOTAL.netEarningsCents) : id === 'netPerMile' ? 'text-primary' : ''}`}>
                                            {footer(id)}
                                        </span>
                                    </td>
                                ))}
                            </tr>
                        </tfoot>
                    </table>
                </div>
                <div className="mt-4 flex flex-col gap-1 pr-24 text-left text-[12px] text-[#888ea8] sm:flex-row sm:items-start sm:justify-between sm:pr-28 md:pr-0">
                    <p>Each row is one truck for the selected range. Miles = loaded + deadhead (14,920 + 1,840).</p>
                    <p className="text-left sm:text-right">Net Earnings = Revenue − Driver − Fuel − Truck Cost</p>
                </div>
            </div>
        </div>
    );
}
