'use client';

import {
    deleteEquipmentUnit,
    getMaintenanceInvoiceUrl,
    markPmCompleted,
    resolveDvir,
    saveEquipmentUnit,
    saveMaintenanceLog,
    savePmSchedule,
    submitDvir,
    uploadMaintenanceInvoice,
} from '@/app/(defaults)/equipment/actions';
import type { AppRole } from '@/lib/auth/access';
import { canManageEquipmentFleet, canModifyPmSchedules, canResolveDvir } from '@/lib/equipment/access';
import { FaultAlertList } from '@/components/integrations/motive-live-panels';
import { MotiveLockedInput, MotiveLockedSelect } from '@/components/integrations/motive-locked-field';
import { MotiveSyncBadge, MotiveSyncNote } from '@/components/integrations/motive-sync-badge';
import { emptyDvirChecklist } from '@/lib/equipment/dvir';
import type { FaultAlert } from '@/lib/integrations/motive/live';
import { defectSummary } from '@/lib/equipment/dvir';
import { equipmentKpis, formatCostPerMile, formatUsdFromCents } from '@/lib/equipment/kpis';
import { formatPmInterval, formatPmNextDue, nextPmDueLabel, pmReadiness, unitPmReadiness } from '@/lib/equipment/pm';
import {
    DVIR_STATUS_LABELS,
    DVIR_TYPE_LABELS,
    MAINTENANCE_CATEGORIES,
    MAINTENANCE_CATEGORY_LABELS,
    MAINTENANCE_STATUS_LABELS,
    PM_READINESS_LABELS,
    UNIT_STATUS_LABELS,
    UNIT_TYPE_LABELS,
    UNIT_TYPES,
    makeModelYear,
    type DvirDefect,
    type DvirRecord,
    type DvirType,
    type EquipmentUnitRecord,
    type MaintenanceCategory,
    type MaintenanceLogRecord,
    type MaintenanceStatus,
    type PmScheduleRecord,
    type UnitStatus,
    type UnitType,
} from '@/lib/equipment/types';
import { toast, toastMutationResult } from '@/lib/ui/toast';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import Link from 'next/link';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';

type TabId = 'units' | 'maint' | 'pm' | 'dvir';

const TABS: Array<{ id: TabId; label: string; mobile: string }> = [
    { id: 'units', label: 'Trucks & Trailers', mobile: 'Units' },
    { id: 'maint', label: 'Maintenance Log', mobile: 'Maint Log' },
    { id: 'pm', label: 'PM Schedules', mobile: 'PM' },
    { id: 'dvir', label: 'DVIR Inspections', mobile: 'DVIR' },
];

const UNIT_COLUMNS = ['UNIT #', 'TYPE', 'MAKE / MODEL / YEAR', 'ODOMETER', 'NEXT PM DUE', 'STATUS', 'ACTIONS'] as const;

function pillClass(tone: 'success' | 'warning' | 'danger' | 'muted' | 'info') {
    if (tone === 'success') return 'badge badge-outline-success';
    if (tone === 'warning') return 'badge badge-outline-warning';
    if (tone === 'danger') return 'badge badge-outline-danger';
    if (tone === 'info') return 'badge badge-outline-info';
    return 'badge badge-outline-dark';
}

function unitTone(status: UnitStatus) {
    if (status === 'active') return 'success' as const;
    if (status === 'pm_due_soon') return 'warning' as const;
    if (status === 'in_shop' || status === 'out_of_service') return 'danger' as const;
    return 'muted' as const;
}

function pmTone(readiness: 'on_track' | 'due_soon' | 'overdue') {
    if (readiness === 'overdue') return 'danger' as const;
    if (readiness === 'due_soon') return 'warning' as const;
    return 'success' as const;
}

function HelperFootnote() {
    return (
        <p className="mt-3 flex items-start gap-2 font-nunito text-[11px] font-normal leading-4 text-[#888ea8]">
            <span className="mt-0.5 inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-[#888ea8] text-[9px] font-bold leading-none">
                !
            </span>
            <span>PM intervals auto-calculate from odometer logs and fuel-stop readings. Uploaded repair invoices are stored in encrypted tenant-scoped storage.</span>
        </p>
    );
}

function ModalShell({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
    return (
        <Transition appear show={open} as={Fragment}>
            <Dialog as="div" open={open} onClose={onClose} className="relative z-[80]">
                <TransitionChild as={Fragment} enter="ease-out duration-200" enterFrom="opacity-0" enterTo="opacity-100" leave="ease-in duration-150" leaveFrom="opacity-100" leaveTo="opacity-0">
                    <div className="fixed inset-0 bg-black/60" />
                </TransitionChild>
                <div className="fixed inset-0 overflow-y-auto">
                    <div className="flex min-h-full items-center justify-center p-4">
                        <TransitionChild as={Fragment} enter="ease-out duration-200" enterFrom="opacity-0 scale-95" enterTo="opacity-100 scale-100" leave="ease-in duration-150" leaveFrom="opacity-100 scale-100" leaveTo="opacity-0 scale-95">
                            <DialogPanel className="panel w-full max-w-lg rounded-lg border border-[#e0e6ed] bg-white p-5 dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                                <DialogTitle className="text-lg font-semibold text-[#0e1726] dark:text-white-light">{title}</DialogTitle>
                                <div className="mt-4">{children}</div>
                            </DialogPanel>
                        </TransitionChild>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
}

export function EquipmentBoard({
    units,
    logs,
    schedules,
    dvirs,
    error,
    companyName,
    role,
    today,
    preview = false,
    faultAlerts = [],
    vehiclesLocked = false,
}: {
    units: EquipmentUnitRecord[];
    logs: MaintenanceLogRecord[];
    schedules: PmScheduleRecord[];
    dvirs: DvirRecord[];
    error: string | null;
    companyName: string;
    role: AppRole | null;
    today: string;
    preview?: boolean;
    faultAlerts?: FaultAlert[];
    vehiclesLocked?: boolean;
}) {
    const router = useRouter();
    const office = canManageEquipmentFleet(role);
    const [tab, setTab] = useState<TabId>('units');
    const [query, setQuery] = useState('');
    const [columnsOpen, setColumnsOpen] = useState(false);
    const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>(() => Object.fromEntries(UNIT_COLUMNS.map((column) => [column, true])));
    const [page, setPage] = useState(1);
    const pageSize = 10;
    const [unitModal, setUnitModal] = useState<EquipmentUnitRecord | 'new' | null>(null);
    const [repairModal, setRepairModal] = useState<{ unitId?: string; log?: MaintenanceLogRecord } | null>(null);
    const [pmModal, setPmModal] = useState(false);
    const [dvirModal, setDvirModal] = useState<{ unitId?: string } | null>(null);
    const [pending, setPending] = useState(false);

    const kpis = useMemo(() => equipmentKpis({ units, logs, schedules, dvirs, today }), [units, logs, schedules, dvirs, today]);
    const unitById = useMemo(() => new Map(units.map((unit) => [unit.id, unit])), [units]);

    const filteredUnits = useMemo(() => {
        const needle = query.trim().toLowerCase();
        if (!needle) return units;
        return units.filter((unit) => [unit.unitNumber, unit.vin, unit.make, unit.model, UNIT_TYPE_LABELS[unit.unitType]].some((value) => (value ?? '').toLowerCase().includes(needle)));
    }, [query, units]);
    const pageCount = Math.max(1, Math.ceil(filteredUnits.length / pageSize));
    const pagedUnits = filteredUnits.slice((page - 1) * pageSize, page * pageSize);

    const refresh = () => {
        if (!preview) router.refresh();
    };

    const latestInvoice = (unitId: string) => logs.find((log) => log.unitId === unitId && log.invoiceStoragePath);

    async function openInvoice(unitId: string) {
        const log = latestInvoice(unitId);
        if (!log) {
            setRepairModal({ unitId });
            return;
        }
        if (preview) {
            toast.success('Invoice PDF opened.');
            return;
        }
        const result = await getMaintenanceInvoiceUrl(log.id);
        if (!result.ok || !result.url) {
            toast.error(result.ok ? 'Invoice could not be opened.' : result.error);
            return;
        }
        window.open(result.url, '_blank', 'noopener,noreferrer');
        toast.success('Invoice PDF opened.');
    }

    return (
        <div className="equipment-page min-w-0 max-w-full overflow-x-hidden pt-[10px]">
            <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0">
                    <ul className="tevu-page-breadcrumb !pb-[10px]">
                        <li>
                            <Link href="/" className="text-primary hover:underline">
                                Dashboard
                            </Link>
                        </li>
                        <li className="before:content-['/'] ltr:before:mr-2 rtl:before:ml-2">
                            <span className="text-white-dark">Equipment & Maintenance</span>
                        </li>
                    </ul>
                    <h1 className="tevu-page-title">Equipment & Maintenance</h1>
                    <p className="mt-2 max-w-3xl text-sm text-[#888ea8]">Track trucks, trailers, preventive maintenance intervals, repair invoices, and DVIR inspections.</p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button type="button" className="btn btn-outline-primary" onClick={() => setRepairModal({})}>
                        Upload Invoice
                    </button>
                    {office ? (
                        <button type="button" className="btn btn-primary" onClick={() => setUnitModal('new')}>
                            + Add Unit
                        </button>
                    ) : null}
                    <MotiveSyncNote locked={vehiclesLocked} />
                </div>
            </div>

            <div className="mt-[10px] flex w-full min-w-0 flex-nowrap items-stretch justify-between gap-1 overflow-x-auto border-b border-white-light sm:justify-start sm:gap-2 dark:border-[#191e3a]" role="tablist" aria-label="Equipment sections">
                {TABS.map((item) => {
                    const selected = tab === item.id;
                    return (
                        <button
                            key={item.id}
                            type="button"
                            role="tab"
                            aria-selected={selected}
                            className={`relative -mb-px inline-flex min-w-0 flex-1 items-center justify-center whitespace-nowrap border-b-2 px-2 py-2 text-xs font-semibold transition-colors sm:flex-none sm:px-3.5 sm:py-2.5 sm:text-sm ${
                                selected ? 'border-primary text-primary' : 'border-transparent text-[#0e1726] hover:text-primary dark:text-white-dark'
                            }`}
                            onClick={() => setTab(item.id)}
                        >
                            <span className="sm:hidden">{item.mobile}</span>
                            <span className="hidden sm:inline">{item.label}</span>
                        </button>
                    );
                })}
            </div>

            <div className="mt-[10px]">
                {error ? <p className="mb-3 text-sm text-danger">{error}</p> : null}
                <div className="mb-4 grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
                    <article className="rounded-[6px] bg-white px-4 py-3 shadow-[0px_2px_6px_0px_rgba(0,0,0,0.04)] dark:bg-[#0e1726] md:min-h-[104px] md:px-5 md:py-4">
                        <p className="text-[13px] font-semibold text-[#888ea8]">ACTIVE UNITS</p>
                        <p className="mt-1 text-2xl font-bold leading-none text-[#0e1726] tabular-nums dark:text-white-light">{kpis.activeUnits}</p>
                        <p className="mt-2 text-xs text-[#888ea8]">
                            {kpis.truckCount} Trucks · {kpis.trailerCount} Trailers
                        </p>
                    </article>
                    <article className="rounded-[6px] bg-white px-4 py-3 shadow-[0px_2px_6px_0px_rgba(0,0,0,0.04)] dark:bg-[#0e1726] md:min-h-[104px] md:px-5 md:py-4">
                        <p className="text-[13px] font-semibold text-[#888ea8]">DUE FOR PM SOON</p>
                        <p className="mt-1 text-2xl font-bold leading-none text-warning tabular-nums">{kpis.dueSoonCount}</p>
                        <p className="mt-2 text-xs text-[#888ea8]">Within 2,500 miles</p>
                    </article>
                    <article className="rounded-[6px] bg-white px-4 py-3 shadow-[0px_2px_6px_0px_rgba(0,0,0,0.04)] dark:bg-[#0e1726] md:min-h-[104px] md:px-5 md:py-4">
                        <p className="text-[13px] font-semibold text-[#888ea8]">OPEN REPAIRS</p>
                        <p className="mt-1 text-2xl font-bold leading-none text-danger tabular-nums">{kpis.openRepairs}</p>
                        <p className="mt-2 text-xs text-[#888ea8]">{kpis.openRepairHint}</p>
                    </article>
                    <article className="rounded-[6px] bg-white px-4 py-3 shadow-[0px_2px_6px_0px_rgba(0,0,0,0.04)] dark:bg-[#0e1726] md:min-h-[104px] md:px-5 md:py-4">
                        <p className="text-[13px] font-semibold text-[#888ea8]">YTD MAINTENANCE COST</p>
                        <p className="mt-1 text-2xl font-bold leading-none text-[#0e1726] tabular-nums dark:text-white-light">{formatUsdFromCents(kpis.ytdCostCents)}</p>
                        <p className="mt-2 text-xs text-[#888ea8]">{formatCostPerMile(kpis.fleetAvgCentsPerMile)}</p>
                    </article>
                </div>

                {tab === 'units' ? (
                    <>
                        <div className="hidden md:block">
                            <div className="panel">
                                <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                                    <div>
                                        <h2 className="text-lg font-semibold text-[#0e1726] dark:text-white-light">Fleet Assets & PM Readiness</h2>
                                        <p className="text-sm text-[#888ea8]">{companyName} · Active tractors and trailers</p>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <input className="form-input min-w-[220px]" placeholder="Search unit #, VIN, make..." value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} />
                                        <div className="relative">
                                            <button type="button" className="btn btn-outline-primary" onClick={() => setColumnsOpen((open) => !open)}>
                                                Columns ▾
                                            </button>
                                            {columnsOpen ? (
                                                <div className="absolute right-0 z-20 mt-1 w-52 rounded-md border border-[#e0e6ed] bg-white p-2 shadow dark:border-[#1b2e4b] dark:bg-[#1b2e4b]">
                                                    {UNIT_COLUMNS.map((column) => (
                                                        <label key={column} className="flex items-center gap-2 px-2 py-1 text-sm text-[#0e1726] dark:text-white-dark">
                                                            <input
                                                                type="checkbox"
                                                                className="form-checkbox"
                                                                checked={visibleColumns[column] !== false}
                                                                onChange={(event) => setVisibleColumns((current) => ({ ...current, [column]: event.target.checked }))}
                                                            />
                                                            {column}
                                                        </label>
                                                    ))}
                                                </div>
                                            ) : null}
                                        </div>
                                        <button
                                            type="button"
                                            className="btn btn-outline-primary"
                                            onClick={() => {
                                                setVisibleColumns(Object.fromEntries(UNIT_COLUMNS.map((column) => [column, true])));
                                                setQuery('');
                                                setPage(1);
                                            }}
                                        >
                                            Reset Defaults
                                        </button>
                                    </div>
                                </div>
                                <div className="table-responsive">
                                    <table className="w-full">
                                        <thead>
                                            <tr>
                                                {UNIT_COLUMNS.filter((column) => visibleColumns[column] !== false).map((column) => (
                                                    <th key={column} className="whitespace-nowrap px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-[#888ea8]">
                                                        {column}
                                                    </th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {pagedUnits.map((unit) => {
                                                const readiness = unitPmReadiness(unit, schedules, today);
                                                const displayStatus = unit.status === 'active' && readiness !== 'on_track' ? 'pm_due_soon' : unit.status;
                                                return (
                                                    <tr key={unit.id} className="border-t border-[#e0e6ed] dark:border-[#1b2e4b]">
                                                        {visibleColumns['UNIT #'] !== false ? (
                                                            <td className="px-3 py-3 font-semibold text-[#0e1726] dark:text-white-light">
                                                                <span className="inline-flex flex-wrap items-center gap-2">
                                                                    {unit.unitNumber}
                                                                    <MotiveSyncBadge source={unit.source} />
                                                                </span>
                                                            </td>
                                                        ) : null}
                                                        {visibleColumns.TYPE !== false ? <td className="px-3 py-3">{UNIT_TYPE_LABELS[unit.unitType]}</td> : null}
                                                        {visibleColumns['MAKE / MODEL / YEAR'] !== false ? <td className="px-3 py-3">{makeModelYear(unit)}</td> : null}
                                                        {visibleColumns.ODOMETER !== false ? <td className="px-3 py-3 tabular-nums">{unit.currentOdometer.toLocaleString('en-US')}</td> : null}
                                                        {visibleColumns['NEXT PM DUE'] !== false ? <td className="px-3 py-3">{nextPmDueLabel(unit, schedules, today)}</td> : null}
                                                        {visibleColumns.STATUS !== false ? (
                                                            <td className="px-3 py-3">
                                                                <span className={pillClass(unitTone(displayStatus))}>{UNIT_STATUS_LABELS[displayStatus]}</span>
                                                            </td>
                                                        ) : null}
                                                        {visibleColumns.ACTIONS !== false ? (
                                                            <td className="px-3 py-3">
                                                                <div className="flex flex-wrap gap-2">
                                                                    <button type="button" className="text-primary hover:underline" onClick={() => setRepairModal({ unitId: unit.id })}>
                                                                        Log Repair
                                                                    </button>
                                                                    <button type="button" className="text-primary hover:underline" onClick={() => void openInvoice(unit.id)}>
                                                                        Invoice PDF
                                                                    </button>
                                                                    {office ? (
                                                                        <button type="button" className="text-primary hover:underline" onClick={() => setUnitModal(unit)}>
                                                                            Edit
                                                                        </button>
                                                                    ) : null}
                                                                </div>
                                                            </td>
                                                        ) : null}
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                                <div className="mt-3 flex items-center justify-between text-sm text-[#888ea8]">
                                    <span>
                                        {filteredUnits.length} units · Page {page} of {pageCount}
                                    </span>
                                    <div className="flex gap-2">
                                        <button type="button" className="btn btn-outline-primary btn-sm" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>
                                            Previous
                                        </button>
                                        <button type="button" className="btn btn-outline-primary btn-sm" disabled={page >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>
                                            Next
                                        </button>
                                    </div>
                                </div>
                                <HelperFootnote />
                            </div>
                        </div>
                        <div className="equipment-mobile-cards grid gap-3 md:hidden">
                            {filteredUnits.map((unit) => {
                                const openRepair = logs.find((log) => log.unitId === unit.id && (log.status === 'open' || log.status === 'in_shop'));
                                return (
                                    <article key={unit.id} className="rounded-[6px] bg-white p-4 shadow-[0px_2px_6px_0px_rgba(0,0,0,0.04)] dark:bg-[#0e1726]">
                                        <div className="flex items-start justify-between gap-2">
                                            <div>
                                                <p className="text-lg font-bold text-[#0e1726] dark:text-white-light">Unit #{unit.unitNumber}</p>
                                                <p className="text-sm text-[#888ea8]">{makeModelYear(unit)}</p>
                                            </div>
                                            <span className={pillClass(unitTone(unit.status))}>{UNIT_STATUS_LABELS[unit.status]}</span>
                                        </div>
                                        <p className="mt-3 text-sm text-[#0e1726] dark:text-white-dark">Odometer {unit.currentOdometer.toLocaleString('en-US')}</p>
                                        <p className="text-sm text-[#888ea8]">{openRepair ? `Open repair · ${openRepair.title}` : `Next PM due · ${nextPmDueLabel(unit, schedules, today)}`}</p>
                                        <button type="button" className="btn btn-primary mt-4 w-full" onClick={() => setRepairModal({ unitId: unit.id })}>
                                            Log Repair / Invoice
                                        </button>
                                        <button type="button" className="btn btn-outline-primary mt-2 w-full" onClick={() => setDvirModal({ unitId: unit.id })}>
                                            Start DVIR
                                        </button>
                                    </article>
                                );
                            })}
                            <HelperFootnote />
                        </div>
                    </>
                ) : null}

                {tab === 'maint' ? (
                    <>
                    <FaultAlertList alerts={faultAlerts} />
                    <div className="panel">
                        <div className="mb-4 flex items-center justify-between gap-2">
                            <h2 className="text-lg font-semibold text-[#0e1726] dark:text-white-light">Maintenance Log</h2>
                            <button type="button" className="btn btn-primary" onClick={() => setRepairModal({})}>
                                + Log Repair
                            </button>
                        </div>
                        <div className="hidden overflow-x-auto md:block">
                            <table className="w-full">
                                <thead>
                                    <tr>
                                        {['UNIT', 'DATE', 'CATEGORY', 'VENDOR', 'ODOMETER', 'COST', 'STATUS', 'INVOICE', ''].map((column) => (
                                            <th key={column} className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-[#888ea8]">
                                                {column}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {logs.map((log) => (
                                        <tr key={log.id} className="border-t border-[#e0e6ed] dark:border-[#1b2e4b]">
                                            <td className="px-3 py-3">{unitById.get(log.unitId)?.unitNumber ?? '—'}</td>
                                            <td className="px-3 py-3">{log.serviceDate}</td>
                                            <td className="px-3 py-3">{MAINTENANCE_CATEGORY_LABELS[log.category]}</td>
                                            <td className="px-3 py-3">{log.vendorName ?? '—'}</td>
                                            <td className="px-3 py-3 tabular-nums">{log.odometerAtService?.toLocaleString('en-US') ?? '—'}</td>
                                            <td className="px-3 py-3 tabular-nums">{formatUsdFromCents(log.costCents, 2)}</td>
                                            <td className="px-3 py-3">
                                                <span className={pillClass(log.status === 'completed' ? 'success' : log.status === 'in_shop' ? 'danger' : 'warning')}>{MAINTENANCE_STATUS_LABELS[log.status]}</span>
                                            </td>
                                            <td className="px-3 py-3">
                                                {log.invoiceStoragePath ? (
                                                    <button type="button" className="text-primary hover:underline" onClick={() => void openInvoice(log.unitId)}>
                                                        View PDF
                                                    </button>
                                                ) : (
                                                    <button type="button" className="text-primary hover:underline" onClick={() => setRepairModal({ unitId: log.unitId, log })}>
                                                        Upload
                                                    </button>
                                                )}
                                            </td>
                                            <td className="px-3 py-3">
                                                <button type="button" className="text-primary hover:underline" onClick={() => setRepairModal({ unitId: log.unitId, log })}>
                                                    Edit
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <div className="grid gap-3 md:hidden">
                            {logs.map((log) => (
                                <article key={log.id} className="rounded-md border border-[#e0e6ed] p-3 dark:border-[#1b2e4b]">
                                    <p className="font-semibold text-[#0e1726] dark:text-white-light">{log.title}</p>
                                    <p className="text-sm text-[#888ea8]">
                                        Unit {unitById.get(log.unitId)?.unitNumber} · {log.serviceDate} · {formatUsdFromCents(log.costCents, 2)}
                                    </p>
                                    <p className="mt-1 text-sm">{MAINTENANCE_STATUS_LABELS[log.status]}</p>
                                </article>
                            ))}
                        </div>
                    </div>
                    </>
                ) : null}

                {tab === 'pm' ? (
                    <div className="panel">
                        <div className="mb-4 flex items-center justify-between gap-2">
                            <h2 className="text-lg font-semibold text-[#0e1726] dark:text-white-light">PM Schedules</h2>
                            {office ? (
                                <button type="button" className="btn btn-primary" onClick={() => setPmModal(true)}>
                                    + Add PM Schedule
                                </button>
                            ) : null}
                        </div>
                        <div className="hidden overflow-x-auto md:block">
                            <table className="w-full">
                                <thead>
                                    <tr>
                                        {['UNIT', 'SERVICE', 'INTERVAL', 'LAST PERFORMED', 'NEXT DUE', 'READINESS', ''].map((column) => (
                                            <th key={column} className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-[#888ea8]">
                                                {column}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {schedules.map((schedule) => {
                                        const unit = unitById.get(schedule.unitId);
                                        const readiness = pmReadiness(schedule, unit?.currentOdometer ?? 0, today);
                                        return (
                                            <tr key={schedule.id} className="border-t border-[#e0e6ed] dark:border-[#1b2e4b]">
                                                <td className="px-3 py-3">{unit?.unitNumber ?? '—'}</td>
                                                <td className="px-3 py-3">{schedule.serviceName}</td>
                                                <td className="px-3 py-3">{formatPmInterval(schedule)}</td>
                                                <td className="px-3 py-3">{schedule.lastPerformedOn ?? '—'}</td>
                                                <td className="px-3 py-3">{formatPmNextDue(schedule, unit?.currentOdometer ?? 0, today)}</td>
                                                <td className="px-3 py-3">
                                                    <span className={pillClass(pmTone(readiness))}>{PM_READINESS_LABELS[readiness]}</span>
                                                </td>
                                                <td className="px-3 py-3">
                                                    {canModifyPmSchedules(role) ? (
                                                        <button
                                                            type="button"
                                                            className="text-primary hover:underline"
                                                            onClick={async () => {
                                                                if (preview) {
                                                                    toast.success('PM marked completed.');
                                                                    return;
                                                                }
                                                                setPending(true);
                                                                const result = await markPmCompleted(schedule.id, true);
                                                                setPending(false);
                                                                if (toastMutationResult(result, 'PM marked completed.')) refresh();
                                                            }}
                                                        >
                                                            Mark Completed
                                                        </button>
                                                    ) : null}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                        <div className="grid gap-3 md:hidden">
                            {schedules.map((schedule) => {
                                const unit = unitById.get(schedule.unitId);
                                const readiness = pmReadiness(schedule, unit?.currentOdometer ?? 0, today);
                                return (
                                    <article key={schedule.id} className="rounded-md border border-[#e0e6ed] p-3 dark:border-[#1b2e4b]">
                                        <p className="font-semibold text-[#0e1726] dark:text-white-light">
                                            Unit {unit?.unitNumber} · {schedule.serviceName}
                                        </p>
                                        <p className="text-sm text-[#888ea8]">{formatPmNextDue(schedule, unit?.currentOdometer ?? 0, today)}</p>
                                        <span className={`${pillClass(pmTone(readiness))} mt-2`}>{PM_READINESS_LABELS[readiness]}</span>
                                    </article>
                                );
                            })}
                        </div>
                    </div>
                ) : null}

                {tab === 'dvir' ? (
                    <div className="panel">
                        <div className="mb-4 flex items-center justify-between gap-2">
                            <h2 className="text-lg font-semibold text-[#0e1726] dark:text-white-light">DVIR Inspections</h2>
                            <button type="button" className="btn btn-primary" onClick={() => setDvirModal({})}>
                                + Start DVIR
                            </button>
                        </div>
                        <div className="hidden overflow-x-auto md:block">
                            <table className="w-full">
                                <thead>
                                    <tr>
                                        {['WHEN', 'UNIT', 'TYPE', 'ODOMETER', 'STATUS', 'DEFECTS', ''].map((column) => (
                                            <th key={column} className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-[#888ea8]">
                                                {column}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {dvirs.map((dvir) => (
                                        <tr key={dvir.id} className="border-t border-[#e0e6ed] dark:border-[#1b2e4b]">
                                            <td className="px-3 py-3">{dvir.inspectedAt.replace('T', ' ').slice(0, 16)}</td>
                                            <td className="px-3 py-3">{unitById.get(dvir.unitId)?.unitNumber ?? '—'}</td>
                                            <td className="px-3 py-3">{DVIR_TYPE_LABELS[dvir.inspectionType]}</td>
                                            <td className="px-3 py-3 tabular-nums">{dvir.odometer?.toLocaleString('en-US') ?? '—'}</td>
                                            <td className="px-3 py-3">
                                                <span className={pillClass(dvir.status === 'pass' ? 'success' : dvir.status === 'resolved' ? 'info' : 'danger')}>{DVIR_STATUS_LABELS[dvir.status]}</span>
                                            </td>
                                            <td className="px-3 py-3">{defectSummary(dvir.defects)}</td>
                                            <td className="px-3 py-3">
                                                {dvir.status === 'defects_found' && canResolveDvir(role) ? (
                                                    <button
                                                        type="button"
                                                        className="text-primary hover:underline"
                                                        onClick={async () => {
                                                            if (preview) {
                                                                toast.success('DVIR defects marked resolved.');
                                                                return;
                                                            }
                                                            const result = await resolveDvir(dvir.id);
                                                            if (toastMutationResult(result, 'DVIR defects marked resolved.')) refresh();
                                                        }}
                                                    >
                                                        Mark Resolved
                                                    </button>
                                                ) : null}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <div className="grid gap-3 md:hidden">
                            {dvirs.map((dvir) => (
                                <article key={dvir.id} className="rounded-md border border-[#e0e6ed] p-3 dark:border-[#1b2e4b]">
                                    <p className="font-semibold text-[#0e1726] dark:text-white-light">
                                        {DVIR_TYPE_LABELS[dvir.inspectionType]} · Unit {unitById.get(dvir.unitId)?.unitNumber}
                                    </p>
                                    <p className="text-sm text-[#888ea8]">{DVIR_STATUS_LABELS[dvir.status]}</p>
                                    <p className="text-sm">{defectSummary(dvir.defects)}</p>
                                </article>
                            ))}
                        </div>
                    </div>
                ) : null}
            </div>

            <UnitModal
                key={unitModal === 'new' ? 'new-unit' : unitModal?.id ?? 'unit-closed'}
                open={unitModal !== null}
                unit={unitModal === 'new' ? null : unitModal}
                pending={pending}
                onClose={() => setUnitModal(null)}
                onSave={async (values) => {
                    if (preview) {
                        toast.success(unitModal === 'new' ? 'Unit added.' : 'Unit updated.');
                        setUnitModal(null);
                        return;
                    }
                    setPending(true);
                    const result = await saveEquipmentUnit(values);
                    setPending(false);
                    if (toastMutationResult(result, unitModal === 'new' ? 'Unit added.' : 'Unit updated.')) {
                        setUnitModal(null);
                        refresh();
                    }
                }}
                onDelete={
                    unitModal && unitModal !== 'new' && office
                        ? async () => {
                              if (preview) {
                                  toast.success('Unit deleted.');
                                  setUnitModal(null);
                                  return;
                              }
                              const result = await deleteEquipmentUnit(unitModal.id);
                              if (toastMutationResult(result, 'Unit deleted.')) {
                                  setUnitModal(null);
                                  refresh();
                              }
                          }
                        : undefined
                }
            />
            <RepairModal
                key={repairModal?.log?.id ?? repairModal?.unitId ?? (repairModal ? 'repair' : 'repair-closed')}
                open={repairModal !== null}
                units={units}
                initialUnitId={repairModal?.unitId}
                log={repairModal?.log}
                pending={pending}
                onClose={() => setRepairModal(null)}
                onSave={async (values, file) => {
                    if (preview) {
                        toast.success(file ? 'Invoice uploaded.' : 'Repair logged.');
                        setRepairModal(null);
                        return;
                    }
                    setPending(true);
                    const saved = await saveMaintenanceLog(values);
                    if (!saved.ok || !saved.id) {
                        setPending(false);
                        toast.error(saved.ok ? 'Repair could not be saved.' : saved.error);
                        return;
                    }
                    if (file) {
                        const form = new FormData();
                        form.set('file', file);
                        const uploaded = await uploadMaintenanceInvoice(saved.id, form);
                        setPending(false);
                        if (!toastMutationResult(uploaded, 'Invoice uploaded.')) return;
                    } else {
                        setPending(false);
                        toast.success(values.status === 'completed' && values.id ? 'Repair status updated.' : 'Repair logged.');
                    }
                    setRepairModal(null);
                    refresh();
                }}
            />
            <PmModal
                open={pmModal}
                units={units}
                pending={pending}
                onClose={() => setPmModal(false)}
                onSave={async (values) => {
                    if (preview) {
                        toast.success('PM schedule added.');
                        setPmModal(false);
                        return;
                    }
                    const result = await savePmSchedule(values);
                    if (toastMutationResult(result, 'PM schedule added.')) {
                        setPmModal(false);
                        refresh();
                    }
                }}
            />
            <DvirModal
                key={dvirModal?.unitId ?? (dvirModal ? 'dvir' : 'dvir-closed')}
                open={dvirModal !== null}
                units={units}
                initialUnitId={dvirModal?.unitId}
                pending={pending}
                onClose={() => setDvirModal(null)}
                onSave={async (values) => {
                    if (preview) {
                        toast.success('DVIR submitted.');
                        setDvirModal(null);
                        return;
                    }
                    const result = await submitDvir(values);
                    if (toastMutationResult(result, 'DVIR submitted.')) {
                        setDvirModal(null);
                        refresh();
                    }
                }}
            />
        </div>
    );
}

export function UnitModal({
    open,
    unit,
    pending,
    onClose,
    onSave,
    onDelete,
}: {
    open: boolean;
    unit: EquipmentUnitRecord | null;
    pending: boolean;
    onClose: () => void;
    onSave: (values: {
        id?: string;
        unitNumber: string;
        unitType: UnitType;
        make?: string;
        model?: string;
        modelYear?: number | null;
        vin?: string;
        licensePlate?: string;
        plateState?: string;
        currentOdometer?: number;
        status?: UnitStatus;
        notes?: string;
    }) => Promise<void>;
    onDelete?: () => Promise<void>;
}) {
    const [unitNumber, setUnitNumber] = useState(unit?.unitNumber ?? '');
    const [unitType, setUnitType] = useState<UnitType>(unit?.unitType ?? 'tractor');
    const [make, setMake] = useState(unit?.make ?? '');
    const [model, setModel] = useState(unit?.model ?? '');
    const [modelYear, setModelYear] = useState(unit?.modelYear ? String(unit.modelYear) : '');
    const [vin, setVin] = useState(unit?.vin ?? '');
    const [odometer, setOdometer] = useState(unit ? String(unit.currentOdometer) : '0');
    const [status, setStatus] = useState<UnitStatus>(unit?.status ?? 'active');
    const [notes, setNotes] = useState(unit?.notes ?? '');
    const motiveLocked = unit?.source === 'motive';

    return (
        <ModalShell open={open} title={unit ? 'Edit Unit' : '+ Add Unit'} onClose={onClose}>
            <form
                className="grid gap-3"
                data-equipment-unit-form
                onSubmit={(event) => {
                    event.preventDefault();
                    void onSave({
                        id: unit?.id,
                        unitNumber,
                        unitType,
                        make,
                        model,
                        modelYear: modelYear ? Number(modelYear) : null,
                        vin,
                        currentOdometer: Number(odometer) || 0,
                        status,
                        notes,
                    });
                }}
            >
                <MotiveSyncBadge source={unit?.source} />
                <MotiveSyncNote locked={motiveLocked} />
                <MotiveLockedInput locked={motiveLocked} placeholder="Unit #" value={unitNumber} onChange={(event) => setUnitNumber(event.target.value)} required />
                <MotiveLockedSelect locked={motiveLocked} value={unitType} onChange={(event) => setUnitType(event.target.value as UnitType)}>
                    {UNIT_TYPES.map((type) => (
                        <option key={type} value={type}>
                            {UNIT_TYPE_LABELS[type]}
                        </option>
                    ))}
                </MotiveLockedSelect>
                <div className="grid grid-cols-2 gap-2">
                    <MotiveLockedInput locked={motiveLocked} placeholder="Make" value={make} onChange={(event) => setMake(event.target.value)} />
                    <MotiveLockedInput locked={motiveLocked} placeholder="Model" value={model} onChange={(event) => setModel(event.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                    <MotiveLockedInput locked={motiveLocked} placeholder="Year" value={modelYear} onChange={(event) => setModelYear(event.target.value)} />
                    <MotiveLockedInput locked={motiveLocked} placeholder="Odometer" value={odometer} onChange={(event) => setOdometer(event.target.value)} />
                </div>
                <MotiveLockedInput locked={motiveLocked} placeholder="VIN" value={vin} onChange={(event) => setVin(event.target.value)} />
                <input className="form-input" placeholder="Notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
                <select className="form-select" value={status} onChange={(event) => setStatus(event.target.value as UnitStatus)}>
                    {Object.entries(UNIT_STATUS_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>
                            {label}
                        </option>
                    ))}
                </select>
                <div className="mt-2 flex justify-end gap-2">
                    {onDelete ? (
                        <button type="button" className="btn btn-outline-danger" onClick={() => void onDelete()}>
                            Delete
                        </button>
                    ) : null}
                    <button type="button" className="btn btn-outline-primary" onClick={onClose}>
                        Cancel
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={pending}>
                        Save Unit
                    </button>
                </div>
            </form>
        </ModalShell>
    );
}

function RepairModal({
    open,
    units,
    initialUnitId,
    log,
    pending,
    onClose,
    onSave,
}: {
    open: boolean;
    units: EquipmentUnitRecord[];
    initialUnitId?: string;
    log?: MaintenanceLogRecord;
    pending: boolean;
    onClose: () => void;
    onSave: (
        values: {
            id?: string;
            unitId: string;
            serviceDate: string;
            category: MaintenanceCategory;
            title: string;
            vendorName?: string;
            odometerAtService?: number | null;
            costCents: number;
            status: MaintenanceStatus;
            notes?: string;
        },
        file: File | null,
    ) => Promise<void>;
}) {
    const [unitId, setUnitId] = useState(log?.unitId ?? initialUnitId ?? units[0]?.id ?? '');
    const [title, setTitle] = useState(log?.title ?? '');
    const [category, setCategory] = useState<MaintenanceCategory>(log?.category ?? 'repair');
    const [vendor, setVendor] = useState(log?.vendorName ?? '');
    const [cost, setCost] = useState(log ? String(log.costCents / 100) : '');
    const [status, setStatus] = useState<MaintenanceStatus>(log?.status ?? 'open');
    const [file, setFile] = useState<File | null>(null);

    return (
        <ModalShell open={open} title="Log Repair / Upload Invoice" onClose={onClose}>
            <form
                className="grid gap-3"
                onSubmit={(event) => {
                    event.preventDefault();
                    void onSave(
                        {
                            id: log?.id,
                            unitId,
                            serviceDate: log?.serviceDate ?? new Date().toISOString().slice(0, 10),
                            category,
                            title,
                            vendorName: vendor,
                            costCents: Math.round((Number(cost) || 0) * 100),
                            status,
                        },
                        file,
                    );
                }}
            >
                <select className="form-select" value={unitId} onChange={(event) => setUnitId(event.target.value)} required>
                    {units.map((unit) => (
                        <option key={unit.id} value={unit.id}>
                            Unit #{unit.unitNumber}
                        </option>
                    ))}
                </select>
                <input className="form-input" placeholder="Repair title" value={title} onChange={(event) => setTitle(event.target.value)} required />
                <select className="form-select" value={category} onChange={(event) => setCategory(event.target.value as MaintenanceCategory)}>
                    {MAINTENANCE_CATEGORIES.map((item) => (
                        <option key={item} value={item}>
                            {MAINTENANCE_CATEGORY_LABELS[item]}
                        </option>
                    ))}
                </select>
                <input className="form-input" placeholder="Vendor" value={vendor} onChange={(event) => setVendor(event.target.value)} />
                <input className="form-input" placeholder="Cost (USD)" value={cost} onChange={(event) => setCost(event.target.value)} />
                <select className="form-select" value={status} onChange={(event) => setStatus(event.target.value as MaintenanceStatus)}>
                    {Object.entries(MAINTENANCE_STATUS_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>
                            {label}
                        </option>
                    ))}
                </select>
                <input className="form-input" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
                <div className="mt-2 flex justify-end gap-2">
                    <button type="button" className="btn btn-outline-primary" onClick={onClose}>
                        Cancel
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={pending}>
                        Save Repair
                    </button>
                </div>
            </form>
        </ModalShell>
    );
}

function PmModal({
    open,
    units,
    pending,
    onClose,
    onSave,
}: {
    open: boolean;
    units: EquipmentUnitRecord[];
    pending: boolean;
    onClose: () => void;
    onSave: (values: { unitId: string; serviceName: string; intervalMiles?: number | null; intervalDays?: number | null }) => Promise<void>;
}) {
    const [unitId, setUnitId] = useState(units[0]?.id ?? '');
    const [serviceName, setServiceName] = useState('PM-A Oil & Filters');
    const [miles, setMiles] = useState('25000');
    const [days, setDays] = useState('');
    return (
        <ModalShell open={open} title="+ Add PM Schedule" onClose={onClose}>
            <form
                className="grid gap-3"
                onSubmit={(event) => {
                    event.preventDefault();
                    void onSave({
                        unitId,
                        serviceName,
                        intervalMiles: miles ? Number(miles) : null,
                        intervalDays: days ? Number(days) : null,
                    });
                }}
            >
                <select className="form-select" value={unitId} onChange={(event) => setUnitId(event.target.value)}>
                    {units.map((unit) => (
                        <option key={unit.id} value={unit.id}>
                            Unit #{unit.unitNumber}
                        </option>
                    ))}
                </select>
                <input className="form-input" value={serviceName} onChange={(event) => setServiceName(event.target.value)} />
                <input className="form-input" placeholder="Interval miles" value={miles} onChange={(event) => setMiles(event.target.value)} />
                <input className="form-input" placeholder="Interval days" value={days} onChange={(event) => setDays(event.target.value)} />
                <div className="mt-2 flex justify-end gap-2">
                    <button type="button" className="btn btn-outline-primary" onClick={onClose}>
                        Cancel
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={pending}>
                        Save Schedule
                    </button>
                </div>
            </form>
        </ModalShell>
    );
}

function DvirModal({
    open,
    units,
    initialUnitId,
    pending,
    onClose,
    onSave,
}: {
    open: boolean;
    units: EquipmentUnitRecord[];
    initialUnitId?: string;
    pending: boolean;
    onClose: () => void;
    onSave: (values: { unitId: string; inspectionType: DvirType; odometer?: number | null; defects: DvirDefect[]; notes?: string }) => Promise<void>;
}) {
    const [unitId, setUnitId] = useState(initialUnitId ?? units[0]?.id ?? '');
    const [inspectionType, setInspectionType] = useState<DvirType>('pre_trip');
    const [odometer, setOdometer] = useState('');
    const [notes, setNotes] = useState('');
    const [defects, setDefects] = useState<DvirDefect[]>(() => emptyDvirChecklist());
    return (
        <ModalShell open={open} title="+ Start DVIR" onClose={onClose}>
            <form
                className="grid gap-3"
                onSubmit={(event) => {
                    event.preventDefault();
                    void onSave({
                        unitId,
                        inspectionType,
                        odometer: odometer ? Number(odometer) : null,
                        defects,
                        notes,
                    });
                }}
            >
                <select className="form-select" value={unitId} onChange={(event) => setUnitId(event.target.value)}>
                    {units.map((unit) => (
                        <option key={unit.id} value={unit.id}>
                            Unit #{unit.unitNumber}
                        </option>
                    ))}
                </select>
                <select className="form-select" value={inspectionType} onChange={(event) => setInspectionType(event.target.value as DvirType)}>
                    <option value="pre_trip">Pre-Trip</option>
                    <option value="post_trip">Post-Trip</option>
                </select>
                <input className="form-input" placeholder="Odometer" value={odometer} onChange={(event) => setOdometer(event.target.value)} />
                <div className="grid gap-2">
                    {defects.map((item) => (
                        <label key={item.id} className="flex items-center gap-2 text-sm text-[#0e1726] dark:text-white-dark">
                            <input
                                type="checkbox"
                                className="form-checkbox"
                                checked={item.checked}
                                onChange={(event) => setDefects((current) => current.map((row) => (row.id === item.id ? { ...row, checked: event.target.checked } : row)))}
                            />
                            {item.label}
                        </label>
                    ))}
                </div>
                <textarea className="form-textarea" placeholder="Notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
                <div className="mt-2 flex justify-end gap-2">
                    <button type="button" className="btn btn-outline-primary" onClick={onClose}>
                        Cancel
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={pending}>
                        Submit DVIR
                    </button>
                </div>
            </form>
        </ModalShell>
    );
}
