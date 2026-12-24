'use client';

import { importLoadSettlement, saveLoadInvoice } from '@/app/(defaults)/loads/actions';
import { toast } from '@/lib/ui/toast';
import { TevuLoader } from '@/components/elements/tevu-loader';
import IconFilter from '@/components/icon/icon-filter';
import IconSearch from '@/components/icon/icon-search';
import IconX from '@/components/icon/icon-x';
import { LoadsFilterCalendar, formatFilterDisplayDate } from '@/components/loads/loads-filter-calendar';
import { LOADS_PAGE_TITLE, LoadsTabHeader } from '@/components/loads/loads-tab-header';
import { ResizableColumnHeader } from '@/components/table/resizable-column-header';
import { useFillTableColumnWidths } from '@/hooks/use-fill-table-column-widths';
import { usePersistentColumnWidths } from '@/hooks/use-persistent-column-widths';
import type { WeekDefinition } from '@/lib/account/week-definition';
import {
    BILLING_FILTERS,
    BILLING_FILTER_LABELS,
    BILLING_PAGE_SIZE,
    BILLING_SEARCH_PLACEHOLDER,
    BILLING_STATUS_BADGE,
    billingKpis,
    billingStatus,
    billingStatusCounts,
    filterBillingLoads,
    formatBillingDate,
    formatBillingDollars,
    formatCurrencyInput,
    localIsoDate,
    openBalanceCents,
    parseCurrencyInput,
    receivedCents,
    validateIsoDate,
    validateLoadNumber,
    type BillingFilter,
    type BillingStatus,
} from '@/lib/loads/billing';
import { agentLabel, type DispatchLoad } from '@/lib/loads/dispatch';
import { formatCents } from '@/lib/ratecon-parser';
import { filledTableLayoutMode } from '@/lib/table/fill-table-column-layout';
import type { ColumnWidthDef } from '@/lib/table/column-width-persistence';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { MantineProvider, createTheme } from '@mantine/core';
import '@mantine/core/styles.layer.css';
import { DataTable } from 'mantine-datatable';
import 'mantine-datatable/styles.layer.css';
import { useBodyDarkMantineScheme } from '@/hooks/use-body-dark-mantine-scheme';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';

const BILLING_TABLE_ID = 'loads-billing';

const BILLING_COLUMN_DEFS: ColumnWidthDef[] = [
    { id: 'loadNumber', defaultWidth: 120, minWidth: 88, maxWidth: 220 },
    { id: 'agent', defaultWidth: 100, minWidth: 72, maxWidth: 180 },
    { id: 'paymentDue', defaultWidth: 150, minWidth: 120, maxWidth: 220 },
    { id: 'amountReceived', defaultWidth: 160, minWidth: 120, maxWidth: 240 },
    { id: 'openBalance', defaultWidth: 150, minWidth: 110, maxWidth: 220 },
    { id: 'billingStatus', defaultWidth: 150, minWidth: 110, maxWidth: 220 },
];

const TOGGLEABLE = ['agent', 'paymentDue', 'amountReceived', 'openBalance', 'billingStatus'] as const;
type ToggleableBillingColumn = (typeof TOGGLEABLE)[number];

const COLUMN_LABELS: Record<string, string> = {
    loadNumber: 'Load #',
    agent: 'Agent',
    paymentDue: 'Payment Due',
    amountReceived: 'Amount Received',
    openBalance: 'Open Balance',
    billingStatus: 'Billing Status',
};

const mantineTheme = createTheme({
    primaryColor: 'vristo',
    colors: {
        vristo: ['#eaf1ff', '#d4e2ff', '#a8c4ff', '#7ca5ff', '#5087ff', '#4361ee', '#3b56d6', '#3149b8', '#283c9a', '#1f2f7c'],
    },
});

function visibilityKey(userId: string, tenantId: string) {
    return `tevu:billing-columns:v1:${userId}:${tenantId}`;
}

function defaultVisibility(): Record<ToggleableBillingColumn, boolean> {
    return { agent: true, paymentDue: true, amountReceived: true, openBalance: true, billingStatus: true };
}

export function BillingBoard({
    loads,
    error,
    hasCarrier,
    tenantId,
    userId,
    weekDefinition,
}: {
    loads: DispatchLoad[];
    error: string | null;
    hasCarrier: boolean;
    tenantId: string;
    userId: string;
    weekDefinition: WeekDefinition;
}) {
    const router = useRouter();
    const mantineScheme = useBodyDarkMantineScheme();
    const now = useMemo(() => new Date(), []);
    const today = localIsoDate(now);
    const [query, setQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<BillingFilter>('all');
    const [page, setPage] = useState(1);
    const [filterOpen, setFilterOpen] = useState(false);
    const [draftFrom, setDraftFrom] = useState<string | null>(null);
    const [draftTo, setDraftTo] = useState<string | null>(null);
    const [appliedFrom, setAppliedFrom] = useState<string | null>(null);
    const [appliedTo, setAppliedTo] = useState<string | null>(null);
    const [calendarMonth, setCalendarMonth] = useState(() => new Date());
    const [invoiceOpen, setInvoiceOpen] = useState(false);
    const [settlementOpen, setSettlementOpen] = useState(false);
    const [visibility, setVisibility] = useState(defaultVisibility);

    useEffect(() => {
        if (!userId || !tenantId) {
            return;
        }
        try {
            const raw = window.localStorage.getItem(visibilityKey(userId, tenantId));
            if (!raw) {
                return;
            }
            const parsed = JSON.parse(raw) as Partial<Record<ToggleableBillingColumn, boolean>>;
            setVisibility({ ...defaultVisibility(), ...parsed });
        } catch {
            setVisibility(defaultVisibility());
        }
    }, [tenantId, userId]);

    const persistVisibility = (next: Record<ToggleableBillingColumn, boolean>) => {
        setVisibility(next);
        if (userId && tenantId) {
            window.localStorage.setItem(visibilityKey(userId, tenantId), JSON.stringify(next));
        }
    };

    const widths = usePersistentColumnWidths({
        tableId: BILLING_TABLE_ID,
        userId,
        tenantId,
        columns: BILLING_COLUMN_DEFS,
        syncToProfile: false,
    });

    const visibleColumnIds = useMemo(
        () => ['loadNumber', ...TOGGLEABLE.filter((id) => visibility[id])],
        [visibility],
    );

    const baseWidths = useMemo(() => {
        const out: Record<string, number> = {};
        for (const id of visibleColumnIds) {
            out[id] = widths.getWidth(id);
        }
        return out;
    }, [visibleColumnIds, widths]);

    const { containerRef, filledWidths, fillToContainer } = useFillTableColumnWidths(
        baseWidths,
        visibleColumnIds,
        widths.bucket === 'desktop' && !widths.isCustom,
        undefined,
        widths.bucket === 'tablet' && !widths.isCustom,
    );
    const sum = visibleColumnIds.reduce((total, id) => total + (filledWidths[id] ?? 0), 0);
    const layout = filledTableLayoutMode(fillToContainer);
    const columnWidth = (id: string) => {
        const px = filledWidths[id] ?? widths.getWidth(id);
        return layout === 'percent' && sum > 0 ? `${(px / sum) * 100}%` : px;
    };

    const counts = useMemo(() => billingStatusCounts(loads, today), [loads, today]);
    const kpis = useMemo(() => billingKpis(loads, now, weekDefinition), [loads, now, weekDefinition]);
    const filtered = useMemo(() => {
        return filterBillingLoads(loads, statusFilter, query, today).filter((load) => {
            if (!appliedFrom && !appliedTo) {
                return true;
            }
            if (!load.paymentDue) {
                return false;
            }
            if (appliedFrom && load.paymentDue < appliedFrom) {
                return false;
            }
            if (appliedTo && load.paymentDue > appliedTo) {
                return false;
            }
            return true;
        });
    }, [appliedFrom, appliedTo, loads, query, statusFilter, today]);

    const pageCount = Math.max(1, Math.ceil(filtered.length / BILLING_PAGE_SIZE));
    const safePage = Math.min(page, pageCount);
    const pageRows = filtered.slice((safePage - 1) * BILLING_PAGE_SIZE, safePage * BILLING_PAGE_SIZE);
    const from = filtered.length === 0 ? 0 : (safePage - 1) * BILLING_PAGE_SIZE + 1;
    const to = Math.min(filtered.length, safePage * BILLING_PAGE_SIZE);

    useEffect(() => {
        setPage(1);
    }, [query, statusFilter, appliedFrom, appliedTo]);

    const header = (id: string) => (
        <ResizableColumnHeader
            label={COLUMN_LABELS[id]}
            resizable
            active={widths.activeResizeColumnId === id}
            onResizePointerDown={(event) => widths.beginResize(id, event)}
            onResizeDoubleClick={widths.onResizeDoubleClick}
        />
    );

    const columns = [
        {
            accessor: 'loadNumber',
            title: header('loadNumber'),
            width: columnWidth('loadNumber'),
            render: (load: DispatchLoad) => (
                <span className="inline-flex items-center gap-2 whitespace-nowrap font-bold text-[#0e1726] dark:text-white-light">
                    <span aria-hidden className={`inline-block h-6 w-[3px] rounded-[2px] ${BILLING_STATUS_BADGE[billingStatus(load, today)].bar}`} />
                    {load.loadNumber || '—'}
                </span>
            ),
        },
        {
            accessor: 'agent',
            title: header('agent'),
            width: columnWidth('agent'),
            render: (load: DispatchLoad) => <span className="whitespace-nowrap font-semibold">{agentLabel(load.agentCode)}</span>,
        },
        {
            accessor: 'paymentDue',
            title: header('paymentDue'),
            width: columnWidth('paymentDue'),
            render: (load: DispatchLoad) => <span className="whitespace-nowrap">{formatBillingDate(load.paymentDue)}</span>,
        },
        {
            accessor: 'amountReceived',
            title: header('amountReceived'),
            width: columnWidth('amountReceived'),
            render: (load: DispatchLoad) => <span className="whitespace-nowrap tabular-nums">{formatCents(receivedCents(load))}</span>,
        },
        {
            accessor: 'openBalance',
            title: header('openBalance'),
            width: columnWidth('openBalance'),
            render: (load: DispatchLoad) => <span className="whitespace-nowrap tabular-nums">{formatCents(openBalanceCents(load))}</span>,
        },
        {
            accessor: 'billingStatus',
            title: header('billingStatus'),
            width: columnWidth('billingStatus'),
            render: (load: DispatchLoad) => <BillingBadge status={billingStatus(load, today)} />,
        },
    ].filter((column) => column.accessor === 'loadNumber' || visibility[column.accessor as ToggleableBillingColumn]);

    const actions = () => (
        <div className="flex min-w-0 flex-wrap items-stretch justify-end gap-2">
            <button type="button" className="btn btn-primary h-[38px] min-h-[38px] flex-1 whitespace-nowrap px-3 text-sm sm:flex-none" onClick={() => setInvoiceOpen(true)}>
                + New Invoice
            </button>
            <button type="button" className="btn btn-outline-primary h-[38px] min-h-[38px] flex-1 whitespace-nowrap px-3 text-sm sm:flex-none" onClick={() => setSettlementOpen(true)}>
                Import Settlement
            </button>
        </div>
    );

    return (
        <>
            <LoadsTabHeader title={<h1 className={LOADS_PAGE_TITLE}>Billing</h1>} actions={actions} />
            {!hasCarrier ? (
                <div className="panel">
                    <h2 className="text-lg font-semibold text-black dark:text-white-light">No active carrier</h2>
                    <p className="mt-2 text-sm text-white-dark">Billing is stored on a carrier account. This profile does not have an active membership.</p>
                </div>
            ) : error ? (
                <div className="panel">
                    <p className="text-sm text-white-dark">{error}</p>
                </div>
            ) : (
                <>
                    <div className="mb-4 grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
                        <BillingKpi label="Year to Date" value={formatBillingDollars(kpis.yearCents)} detail={`${kpis.yearCount} loads billed`} />
                        <BillingKpi label="Outstanding" value={formatBillingDollars(kpis.outstandingCents)} detail={`${kpis.outstandingCount} loads unpaid`} />
                        <BillingKpi label="Paid This Month" value={formatBillingDollars(kpis.paidMonthCents)} detail={`${kpis.paidMonthCount} loads settled`} />
                        <BillingKpi label="Overdue" value={formatBillingDollars(kpis.overdueCents)} detail={`${kpis.overdueCount} loads overdue`} />
                    </div>
                    <div className="panel relative !p-3 md:!p-4 xl:!p-5">
                        <div className="mb-3 flex flex-wrap gap-2">
                            {BILLING_FILTERS.map((filter) => {
                                const active = statusFilter === filter;
                                return (
                                    <button
                                        key={filter}
                                        type="button"
                                        className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold ${
                                            active ? 'border-[#4361ee] bg-[#4361ee] text-white' : 'border-[#e0e6ed] bg-white text-[#3b3f5c] dark:border-[#17263c] dark:bg-black dark:text-white-light'
                                        }`}
                                        onClick={() => setStatusFilter(filter)}
                                    >
                                        {BILLING_FILTER_LABELS[filter]}
                                        <span className={`inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[11px] font-bold ${active ? 'bg-white text-[#4361ee]' : 'bg-[#eaf1ff] text-[#4361ee]'}`}>
                                            {counts[filter]}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                        <div className="mb-4 flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
                            <div className="relative min-w-0 flex-1 sm:max-w-[520px]">
                                <input
                                    type="search"
                                    value={query}
                                    onChange={(event) => setQuery(event.target.value)}
                                    placeholder={BILLING_SEARCH_PLACEHOLDER}
                                    aria-label="Search billing"
                                    className="form-input h-[38px] w-full pe-10"
                                />
                                <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-[#888ea8]">
                                    <IconSearch className="h-4 w-4" />
                                </span>
                            </div>
                            <button
                                type="button"
                                className={`btn btn-outline-primary h-[38px] sm:ml-auto ${
                                    filterOpen ? '!border-[#4361ee] !bg-[#eaf1ff] dark:!border-[#7c93ff]/50 dark:!bg-primary/20 dark:!text-[#7c93ff]' : ''
                                }`}
                                onClick={() => setFilterOpen((open) => !open)}
                                aria-expanded={filterOpen}
                            >
                                <IconFilter className="h-4 w-4 ltr:mr-2 rtl:ml-2" />
                                Filter
                            </button>
                        </div>
                        {filterOpen ? (
                            <div className="absolute end-3 z-30 mt-[-8px] w-[min(420px,calc(100%-1.5rem))] rounded-[8px] border border-[#e0e6ed] bg-white p-4 shadow-[0px_10px_12px_rgba(14,23,38,0.16)] dark:border-[#17263c] dark:bg-[#0e1726] md:end-5">
                                <div className="mb-3 flex items-center justify-between">
                                    <p className="text-base font-bold">Filters</p>
                                    <button type="button" aria-label="Close filters" onClick={() => setFilterOpen(false)}>
                                        <IconX className="h-4 w-4" />
                                    </button>
                                </div>
                                <p className="mb-2 text-[13px] font-semibold">Payment due</p>
                                <div className="mb-3 grid grid-cols-2 gap-2 text-sm">
                                    <p>From {appliedFrom ? formatFilterDisplayDate(appliedFrom) : 'Any'}</p>
                                    <p>To {appliedTo ? formatFilterDisplayDate(appliedTo) : 'Any'}</p>
                                </div>
                                <LoadsFilterCalendar
                                    month={calendarMonth}
                                    onMonthChange={setCalendarMonth}
                                    rangeFrom={draftFrom}
                                    rangeTo={draftTo}
                                    onSelectDay={(iso) => {
                                        if (!draftFrom || (draftFrom && draftTo)) {
                                            setDraftFrom(iso);
                                            setDraftTo(null);
                                            return;
                                        }
                                        if (iso < draftFrom) {
                                            setDraftTo(draftFrom);
                                            setDraftFrom(iso);
                                            return;
                                        }
                                        setDraftTo(iso);
                                    }}
                                />
                                <div className="mt-4">
                                    <div className="mb-2 flex items-center justify-between">
                                        <p className="text-[13px] font-semibold">Columns</p>
                                        <button
                                            type="button"
                                            className="text-xs font-semibold text-primary"
                                            onClick={() => {
                                                persistVisibility(defaultVisibility());
                                                widths.resetWidths();
                                            }}
                                        >
                                            Reset Defaults
                                        </button>
                                    </div>
                                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                        {TOGGLEABLE.map((id) => (
                                            <label key={id} className="flex items-center gap-2 text-sm font-semibold">
                                                <input
                                                    type="checkbox"
                                                    className="form-checkbox"
                                                    checked={visibility[id]}
                                                    onChange={(event) => persistVisibility({ ...visibility, [id]: event.target.checked })}
                                                />
                                                {COLUMN_LABELS[id]}
                                            </label>
                                        ))}
                                    </div>
                                </div>
                                <div className="mt-4 flex justify-end gap-2">
                                    <button
                                        type="button"
                                        className="btn btn-outline-primary h-9"
                                        onClick={() => {
                                            setDraftFrom(null);
                                            setDraftTo(null);
                                            setAppliedFrom(null);
                                            setAppliedTo(null);
                                        }}
                                    >
                                        Reset
                                    </button>
                                    <button
                                        type="button"
                                        className="btn btn-primary h-9"
                                        onClick={() => {
                                            setAppliedFrom(draftFrom);
                                            setAppliedTo(draftTo);
                                            setFilterOpen(false);
                                        }}
                                    >
                                        Apply Filters
                                    </button>
                                </div>
                            </div>
                        ) : null}
                        {pageRows.length === 0 ? (
                            <p className="text-sm text-white-dark">{loads.length === 0 ? 'No billing records yet. Use + New Invoice when a load is ready to bill.' : 'No billing records match these filters.'}</p>
                        ) : (
                            <>
                                <div className="space-y-3 md:hidden">
                                    {pageRows.map((load) => {
                                        const status = billingStatus(load, today);
                                        const tone = BILLING_STATUS_BADGE[status];
                                        return (
                                            <article key={load.id} className="relative cursor-pointer rounded-md border border-[#e0e6ed] p-3 dark:border-[#17263c]" onClick={() => router.push(`/loads/${load.id}`)}>
                                                <span aria-hidden className={`absolute left-0 top-4 h-6 w-[3px] rounded-[2px] ${tone.bar}`} />
                                                <div className="flex items-center justify-between gap-2 ps-2">
                                                    <p className="font-bold">{load.loadNumber || '—'}</p>
                                                    <BillingBadge status={status} />
                                                </div>
                                                <p className="mt-2 ps-2 text-sm">Agent {agentLabel(load.agentCode)}</p>
                                                <p className="ps-2 text-sm text-[#3b3f5c] dark:text-white-dark">Payment Due {formatBillingDate(load.paymentDue)}</p>
                                                <div className="mt-1 flex items-center justify-between gap-2 ps-2 text-sm">
                                                    <span>Received {formatCents(receivedCents(load))}</span>
                                                    <span>Open {formatCents(openBalanceCents(load))}</span>
                                                </div>
                                            </article>
                                        );
                                    })}
                                </div>
                                <div ref={containerRef} className="loads-dispatch-datatable datatables hidden min-w-0 w-full overflow-x-auto md:block">
                                    <MantineProvider theme={mantineTheme} forceColorScheme={mantineScheme}>
                                        <DataTable
                                            highlightOnHover
                                            withTableBorder={false}
                                            minHeight={160}
                                            idAccessor="id"
                                            records={pageRows}
                                            columns={columns}
                                            onRowClick={({ record }) => router.push(`/loads/${record.id}`)}
                                            rowClassName="cursor-pointer"
                                            noRecordsText="No billing records match these filters."
                                            classNames={{ header: '!bg-[#f6f8fa] dark:!bg-[#1a2941]' }}
                                        />
                                    </MantineProvider>
                                </div>
                                <BillingPager page={safePage} pageCount={pageCount} from={from} to={to} total={filtered.length} onPage={setPage} />
                            </>
                        )}
                    </div>
                </>
            )}
            <InvoiceModal
                open={invoiceOpen}
                loads={loads}
                onClose={() => setInvoiceOpen(false)}
                onSaved={() => {
                    setInvoiceOpen(false);
                    router.refresh();
                }}
            />
            <SettlementModal
                open={settlementOpen}
                onClose={() => setSettlementOpen(false)}
                onSaved={() => {
                    setSettlementOpen(false);
                    router.refresh();
                }}
            />
        </>
    );
}

function BillingKpi({ label, value, detail }: { label: string; value: string; detail: string }) {
    return (
        <article className="rounded-[6px] bg-white px-4 py-3 shadow-[0px_2px_6px_0px_rgba(0,0,0,0.04)] dark:bg-[#0e1726] md:min-h-[104px] md:px-5 md:py-4">
            <p className="text-[13px] font-semibold text-[#888ea8]">{label}</p>
            <p className="mt-1 text-2xl font-bold leading-none text-[#0e1726] tabular-nums dark:text-white-light md:text-[24px]">{value}</p>
            <p className="mt-2 text-xs text-[#888ea8]">{detail}</p>
        </article>
    );
}

function BillingBadge({ status }: { status: BillingStatus }) {
    const tone = BILLING_STATUS_BADGE[status];
    return (
        <span className={`inline-flex h-[22px] items-center rounded-[4px] px-2 text-[11px] font-semibold leading-none ${tone.badge} ${tone.text}`}>
            {BILLING_FILTER_LABELS[status]}
        </span>
    );
}

function BillingPager({
    page,
    pageCount,
    from,
    to,
    total,
    onPage,
}: {
    page: number;
    pageCount: number;
    from: number;
    to: number;
    total: number;
    onPage: (page: number) => void;
}) {
    const pages = Array.from({ length: pageCount }, (_, index) => index + 1).slice(0, 5);
    return (
        <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-sm text-[#3b3f5c] dark:text-white-dark">{total === 0 ? 'Showing 0' : `Showing ${from} to ${to} of ${total}`}</p>
            <div className="flex items-center gap-1.5">
                <button
                    type="button"
                    className="grid h-8 w-8 place-content-center rounded border border-[#e0e6ed] text-[#3b3f5c] hover:bg-[#f6f8fa] disabled:opacity-40 dark:border-[#1b2e4b] dark:text-[#e0e6ed] dark:hover:bg-[#1b2e4b]"
                    aria-label="Previous page"
                    disabled={page <= 1}
                    onClick={() => onPage(page - 1)}
                >
                    ‹
                </button>
                {pages.map((item) => (
                    <button
                        key={item}
                        type="button"
                        className={`grid h-8 w-8 place-content-center rounded text-sm font-semibold ${
                            item === page
                                ? 'bg-[#4361ee] text-white'
                                : 'border border-[#e0e6ed] text-[#3b3f5c] hover:bg-[#f6f8fa] dark:border-[#1b2e4b] dark:text-[#e0e6ed] dark:hover:bg-[#1b2e4b]'
                        }`}
                        onClick={() => onPage(item)}
                    >
                        {item}
                    </button>
                ))}
                <button
                    type="button"
                    className="grid h-8 w-8 place-content-center rounded border border-[#e0e6ed] text-[#3b3f5c] hover:bg-[#f6f8fa] disabled:opacity-40 dark:border-[#1b2e4b] dark:text-[#e0e6ed] dark:hover:bg-[#1b2e4b]"
                    aria-label="Next page"
                    disabled={page >= pageCount}
                    onClick={() => onPage(page + 1)}
                >
                    ›
                </button>
            </div>
        </div>
    );
}

function InvoiceModal({ open, loads, onClose, onSaved }: { open: boolean; loads: DispatchLoad[]; onClose: () => void; onSaved: () => void }) {
    const [loadId, setLoadId] = useState('');
    const [due, setDue] = useState('');
    const [amount, setAmount] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [pending, setPending] = useState(false);

    useEffect(() => {
        if (open) {
            setLoadId('');
            setDue('');
            setAmount('');
            setError(null);
        }
    }, [open]);

    const chooseLoad = (id: string) => {
        setLoadId(id);
        const load = loads.find((item) => item.id === id);
        if (load) {
            const cents = load.invoiceAmountCents ?? load.bcoGrossCents;
            setAmount(formatCurrencyInput(cents));
        }
    };

    const submit = async () => {
        if (!loadId) {
            setError('Choose a load.');
            return;
        }
        const dueError = validateIsoDate(due, 'payment due');
        if (dueError) {
            setError(dueError);
            return;
        }
        const parsed = parseCurrencyInput(amount);
        if (!parsed.ok) {
            setError(parsed.error);
            return;
        }
        setPending(true);
        setError(null);
        try {
            const result = await saveLoadInvoice({ loadId, paymentDue: due, invoiceAmountCents: parsed.cents });
            if (!result.ok) {
                setError(result.error);
                toast.error(result.error);
                return;
            }
            toast.success('Invoice saved');
            onSaved();
        } finally {
            setPending(false);
        }
    };

    return (
        <FormDialog open={open} title="New Invoice" pending={pending} onClose={onClose}>
            <label className="mb-1 block text-sm font-semibold" htmlFor="invoice-load">
                Load
            </label>
            <select id="invoice-load" className="form-select mb-3" value={loadId} onChange={(event) => chooseLoad(event.target.value)}>
                <option value="">Choose a load</option>
                {loads.map((load) => (
                    <option key={load.id} value={load.id}>
                        {load.loadNumber || load.id}
                    </option>
                ))}
            </select>
            <label className="mb-1 block text-sm font-semibold" htmlFor="invoice-due">
                Payment due
            </label>
            <input id="invoice-due" type="date" className="form-input mb-3" value={due} onChange={(event) => setDue(event.target.value)} />
            <label className="mb-1 block text-sm font-semibold" htmlFor="invoice-amount">
                Invoice amount
            </label>
            <input id="invoice-amount" inputMode="decimal" className="form-input mb-3" value={amount} placeholder="0.00" onChange={(event) => setAmount(event.target.value)} />
            {error ? <p className="mb-3 text-sm text-danger">{error}</p> : null}
            <div className="flex justify-end gap-2">
                <button type="button" className="btn btn-outline-primary" disabled={pending} onClick={onClose}>
                    Cancel
                </button>
                <button type="button" className="btn btn-primary" disabled={pending} onClick={() => void submit()}>
                    {pending ? <TevuLoader size="sm" centered={false} label="Saving invoice" /> : 'Save invoice'}
                </button>
            </div>
        </FormDialog>
    );
}

function SettlementModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
    const [loadNumber, setLoadNumber] = useState('');
    const [amount, setAmount] = useState('');
    const [receivedOn, setReceivedOn] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [pending, setPending] = useState(false);

    useEffect(() => {
        if (open) {
            setLoadNumber('');
            setAmount('');
            setReceivedOn('');
            setError(null);
        }
    }, [open]);

    const submit = async () => {
        const numberError = validateLoadNumber(loadNumber);
        if (numberError) {
            setError(numberError);
            return;
        }
        if (receivedOn) {
            const dateError = validateIsoDate(receivedOn, 'received');
            if (dateError) {
                setError(dateError);
                return;
            }
        }
        const parsed = parseCurrencyInput(amount);
        if (!parsed.ok) {
            setError(parsed.error);
            return;
        }
        setPending(true);
        setError(null);
        try {
            const result = await importLoadSettlement({
                loadNumber,
                amountReceivedCents: parsed.cents,
                receivedOn: receivedOn || null,
            });
            if (!result.ok) {
                setError(result.error);
                toast.error(result.error);
                return;
            }
            toast.success('Settlement imported');
            onSaved();
        } finally {
            setPending(false);
        }
    };

    return (
        <FormDialog open={open} title="Import Settlement" pending={pending} onClose={onClose}>
            <label className="mb-1 block text-sm font-semibold" htmlFor="settlement-load">
                Load number
            </label>
            <input id="settlement-load" className="form-input mb-3" value={loadNumber} onChange={(event) => setLoadNumber(event.target.value)} />
            <label className="mb-1 block text-sm font-semibold" htmlFor="settlement-amount">
                Amount received
            </label>
            <input id="settlement-amount" inputMode="decimal" className="form-input mb-3" value={amount} placeholder="0.00" onChange={(event) => setAmount(event.target.value)} />
            <label className="mb-1 block text-sm font-semibold" htmlFor="settlement-date">
                Date received
            </label>
            <input id="settlement-date" type="date" className="form-input mb-3" value={receivedOn} onChange={(event) => setReceivedOn(event.target.value)} />
            {error ? <p className="mb-3 text-sm text-danger">{error}</p> : null}
            <div className="flex justify-end gap-2">
                <button type="button" className="btn btn-outline-primary" disabled={pending} onClick={onClose}>
                    Cancel
                </button>
                <button type="button" className="btn btn-primary" disabled={pending} onClick={() => void submit()}>
                    {pending ? <TevuLoader size="sm" centered={false} label="Saving settlement" /> : 'Save settlement'}
                </button>
            </div>
        </FormDialog>
    );
}

function FormDialog({
    open,
    title,
    pending,
    onClose,
    children,
}: {
    open: boolean;
    title: string;
    pending: boolean;
    onClose: () => void;
    children: ReactNode;
}) {
    return (
        <Transition appear show={open} as={Fragment}>
            <Dialog as="div" open={open} onClose={() => !pending && onClose()} className="relative z-[90]">
                <TransitionChild as={Fragment} enter="ease-out duration-200" enterFrom="opacity-0" enterTo="opacity-100" leave="ease-in duration-150" leaveFrom="opacity-100" leaveTo="opacity-0">
                    <div className="fixed inset-0 bg-black/40" />
                </TransitionChild>
                <div className="fixed inset-0 flex items-center justify-center p-4">
                    <TransitionChild as={Fragment} enter="ease-out duration-200" enterFrom="opacity-0 scale-95" enterTo="opacity-100 scale-100" leave="ease-in duration-150" leaveFrom="opacity-100 scale-100" leaveTo="opacity-0 scale-95">
                        <DialogPanel className="panel w-full max-w-md">
                            <DialogTitle className="mb-4 text-lg font-bold">{title}</DialogTitle>
                            {children}
                        </DialogPanel>
                    </TransitionChild>
                </div>
            </Dialog>
        </Transition>
    );
}
