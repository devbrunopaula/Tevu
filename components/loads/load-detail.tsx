'use client';

import { createLoadDocumentUrl, markLoadDelivered, markLoadPickedUp, updateLoadWorkflow, uploadLoadBol, uploadLoadPod } from '@/app/(defaults)/loads/actions';
import { TevuLoader } from '@/components/elements/tevu-loader';
import IconCamera from '@/components/icon/icon-camera';
import { StatusSelect } from '@/components/loads/load-workflow';
import {
    driverStatusAction,
    formatDetailTimestamp,
    type DetailPillTone,
    type DetailStep,
    type LoadDetailView,
} from '@/lib/loads/detail';
import { type LoadStatus } from '@/lib/loads/dispatch';
import { toast } from '@/lib/ui/toast';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

const PENDING_STAMP = 'Pending · recorded on tap';

const PILL_CLASS: Record<DetailPillTone, string> = {
    amber: 'border-[#e2a03f] bg-[#fff9ed] text-[#e2a03f] dark:bg-[#3d2e12] dark:text-[#e2a03f]',
    blue: 'border-primary bg-primary-light text-primary dark:bg-primary-dark-light',
    green: 'border-success bg-success-light text-success dark:bg-success-dark-light',
    muted: 'border-[#e0e6ed] bg-[#f4f6f9] text-[#888ea8] dark:border-[#1b2e4b] dark:bg-[#0e1726] dark:text-[#888ea8]',
    red: 'border-danger bg-danger-light text-danger dark:bg-danger-dark-light',
};

const LoadDetail = ({ view }: { view: LoadDetailView }) => {
    const router = useRouter();
    const [pending, setPending] = useState<'pickup' | 'delivery' | 'upload' | 'open' | 'status' | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [podOpen, setPodOpen] = useState(false);
    const [podRequired, setPodRequired] = useState(false);
    const bolInput = useRef<HTMLInputElement>(null);
    const action = driverStatusAction(view.status);

    const openDocument = async (documentId: string | null, kind: 'bol' | 'pod' | 'rate_confirmation') => {
        if (!documentId) {
            if (kind === 'pod') {
                setPodRequired(false);
                setPodOpen(true);
                return;
            }
            if (kind === 'bol') {
                bolInput.current?.click();
            }
            return;
        }
        setPending('open');
        setError(null);
        try {
            const result = await createLoadDocumentUrl(documentId);
            if (!result.ok) {
                setError(result.error);
                toast.error(result.error);
                return;
            }
            window.open(result.url, '_blank', 'noopener,noreferrer');
        } catch {
            const message = 'Could not open that file.';
            setError(message);
            toast.error(message);
        } finally {
            setPending(null);
        }
    };

    const markPickedUp = async () => {
        setPending('pickup');
        setError(null);
        try {
            const result = await markLoadPickedUp(view.id);
            if (!result.ok) {
                setError(result.error);
                toast.error(result.error);
                return;
            }
            toast.success('Pickup recorded');
            router.refresh();
        } catch {
            const message = 'Could not record the pickup time.';
            setError(message);
            toast.error(message);
        } finally {
            setPending(null);
        }
    };

    const changeStatus = async (status: LoadStatus) => {
        if (status === view.status) {
            return;
        }
        setPending('status');
        setError(null);
        try {
            const result = await updateLoadWorkflow(view.id, { status });
            if (!result.ok) {
                setError(result.error);
                toast.error(result.error);
                return;
            }
            toast.success('Status updated');
            router.refresh();
        } catch {
            const message = 'Could not update that status.';
            setError(message);
            toast.error(message);
        } finally {
            setPending(null);
        }
    };

    const markDelivered = async () => {
        setPending('delivery');
        setError(null);
        try {
            const result = await markLoadDelivered(view.id);
            if (!result.ok) {
                setError(result.error);
                toast.error(result.error);
                return;
            }
            toast.success('Delivery recorded');
            setPodRequired(true);
            setPodOpen(true);
            router.refresh();
        } catch {
            const message = 'Could not record the delivery time.';
            setError(message);
            toast.error(message);
        } finally {
            setPending(null);
        }
    };

    const uploadFile = async (kind: 'bol' | 'pod', file: File) => {
        setPending('upload');
        setError(null);
        const body = new FormData();
        body.set('file', file);
        try {
            const result = kind === 'bol' ? await uploadLoadBol(view.id, body) : await uploadLoadPod(view.id, body);
            if (!result.ok) {
                setError(result.error);
                toast.error(result.error);
                return;
            }
            toast.success(kind === 'bol' ? 'BOL uploaded' : 'POD uploaded');
            setPodOpen(false);
            router.refresh();
        } catch {
            const message = kind === 'bol' ? 'Could not upload that BOL.' : 'Could not upload that POD.';
            setError(message);
            toast.error(message);
        } finally {
            setPending(null);
        }
    };

    return (
        <div data-load-detail={view.showFinancials ? 'office' : 'driver'} className="min-w-0 max-w-full">
            <Link href="/loads" className="tevu-page-back">
                ← Back to Loads
            </Link>

            {view.showFinancials ? (
                <header className="tevu-page-header flex min-w-0 items-start justify-between gap-3">
                    <div className="min-w-0">
                        <h1 className="text-[22px] font-bold leading-tight text-black dark:text-white-light xl:text-[28px]">Load #{view.loadNumber}</h1>
                        <RouteLine view={view} office />
                    </div>
                    <div className="flex shrink-0 items-center gap-2 pt-1">
                        <Pill label={view.statusPill.label} tone={view.statusPill.tone} />
                        {view.hazmat ? <span className="inline-flex h-6 items-center rounded px-2 text-[11px] font-bold uppercase tracking-wide text-white bg-[#e7515a]">HAZMAT</span> : null}
                        {view.showSettledPill ? <Pill label="Settled" tone="muted" /> : null}
                    </div>
                </header>
            ) : (
                <section className="panel mb-6 !p-4 lg:mb-8">
                    <div className="flex items-start justify-between gap-3">
                        <p className="text-xs text-white-dark">Load Detail</p>
                        <div className="flex items-center gap-2">
                            <Pill label={view.statusPill.label} tone={view.statusPill.tone} />
                            {view.hazmat ? <span className="inline-flex h-6 items-center rounded px-2 text-[11px] font-bold uppercase tracking-wide text-white bg-[#e7515a]">HAZMAT</span> : null}
                        </div>
                    </div>
                    <h1 className="mt-0.5 text-[22px] font-bold leading-tight text-black dark:text-white-light">Load #{view.loadNumber}</h1>
                    <RouteLine view={view} office={false} />
                </section>
            )}

            {error ? (
                <p className="mt-4 rounded-md border border-danger/40 bg-danger-light px-3 py-2 text-sm font-semibold text-danger dark:bg-danger-dark-light" role="alert">
                    {error}
                </p>
            ) : null}

            <div className={`mt-4 grid grid-cols-1 items-start gap-4 ${view.showFinancials ? 'xl:grid-cols-[minmax(0,65fr)_minmax(0,35fr)] xl:gap-6' : ''}`}>
                <div className="flex min-w-0 flex-col gap-4">
                    <section className="panel !p-4 xl:!p-5">
                        <h2 className="text-base font-bold text-black dark:text-white-light">Load Status</h2>
                        <Stepper steps={view.steps} />
                        <TimestampStrip view={view} office={view.showFinancials} />
                        {view.showStatusSelect ? (
                            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between" data-load-status-select="">
                                <span className="text-sm font-semibold text-black dark:text-white-light">Workflow status</span>
                                <StatusSelect
                                    label="Load workflow status"
                                    value={view.status}
                                    disabled={pending != null}
                                    onChange={(status) => void changeStatus(status)}
                                />
                            </div>
                        ) : null}
                        {view.showDriverActions || view.showOfficeProgressActions ? (
                            <div
                                className={`mt-4 ${view.showDriverActions ? 'xl:hidden' : ''}`}
                                data-driver-actions={view.showDriverActions ? action : undefined}
                                data-office-progress={view.showOfficeProgressActions ? action : undefined}
                            >
                                <ProgressActions
                                    action={action}
                                    pending={pending}
                                    onMarkPickedUp={() => void markPickedUp()}
                                    onMarkDelivered={() => void markDelivered()}
                                    office={view.showOfficeProgressActions && !view.showDriverActions}
                                />
                            </div>
                        ) : null}
                    </section>

                    <section className="panel !p-4 xl:!p-5">
                        <h2 className="text-base font-bold text-black dark:text-white-light">Stops</h2>
                        <div className="mt-4 space-y-3">
                            {view.stops.map((stop) => (
                                <div
                                    key={stop.kind}
                                    className={
                                        view.showFinancials
                                            ? 'grid grid-cols-1 items-center gap-1 sm:grid-cols-[minmax(9rem,1.1fr)_minmax(0,1fr)_auto] sm:gap-3'
                                            : 'flex items-center gap-2.5'
                                    }
                                >
                                    <div className="flex min-w-0 items-center gap-2.5">
                                        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${stop.kind === 'pickup' ? 'bg-success' : 'bg-danger'}`} />
                                        <span className="text-sm text-white-dark">{stop.label}</span>
                                    </div>
                                    <span
                                        className={`whitespace-nowrap text-sm font-semibold text-black dark:text-white-light ${view.showFinancials ? 'sm:text-right' : 'ml-auto'}`}
                                        data-loads-city-state
                                    >
                                        {stop.place}
                                    </span>
                                    {view.showFinancials ? (
                                        <time className="whitespace-nowrap text-sm text-black dark:text-white-light sm:text-right" dateTime={stop.at ?? undefined} suppressHydrationWarning>
                                            {stop.at ? formatDetailTimestamp(stop.at) : PENDING_STAMP}
                                        </time>
                                    ) : null}
                                </div>
                            ))}
                        </div>
                    </section>

                    <section className="panel !p-4 xl:!p-5">
                        <h2 className="text-base font-bold text-black dark:text-white-light">Documents</h2>
                        <div className="mt-4 space-y-2">
                            {view.documents.map((document) => (
                                <button
                                    key={document.kind}
                                    type="button"
                                    className="flex h-10 w-full items-center justify-between gap-3 rounded-md bg-[#F8FAFC] px-3 text-left dark:bg-[#0e1726]"
                                    onClick={() => void openDocument(document.documentId, document.kind)}
                                    disabled={pending != null}
                                >
                                    <span className="text-sm font-semibold text-black dark:text-white-light">{document.name}</span>
                                    {document.pill ? <Pill label={document.pill.label} tone={document.pill.tone} /> : null}
                                </button>
                            ))}
                        </div>
                        <input
                            ref={bolInput}
                            type="file"
                            accept="application/pdf,image/*"
                            className="sr-only"
                            onChange={(event) => {
                                const file = event.target.files?.[0];
                                event.target.value = '';
                                if (file) {
                                    void uploadFile('bol', file);
                                }
                            }}
                        />
                    </section>
                </div>

                {view.showFinancials ? (
                    <div className="flex min-w-0 flex-col gap-4">
                        <section className="panel !p-4 xl:!p-5">
                            <div className="flex items-center justify-between gap-3">
                                <h2 className="text-base font-bold text-black dark:text-white-light">Rate Confirmation</h2>
                                {view.rateConfirmation ? <Pill label="Rate Confirmed" tone="green" /> : null}
                            </div>
                            {view.rateConfirmation ? (
                                <div className="mt-4 rounded-md border border-[#e8edf5] bg-[#f8fafc] p-4 dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                                    <div className="flex min-w-0 items-start gap-3">
                                        <PdfMark />
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-semibold text-black dark:text-white-light">{view.rateConfirmation.fileName}</p>
                                            <p className="mt-0.5 text-xs text-white-dark">{view.rateConfirmation.subtitle}</p>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        className="mt-3 inline-flex h-8 items-center justify-center rounded-md border border-primary bg-white px-3 text-sm font-semibold text-primary disabled:opacity-70 dark:bg-transparent"
                                        onClick={() => void openDocument(view.rateConfirmation?.documentId ?? null, 'rate_confirmation')}
                                        disabled={pending != null}
                                    >
                                        View PDF
                                    </button>
                                </div>
                            ) : (
                                <p className="mt-4 text-sm text-white-dark">No rate confirmation is attached.</p>
                            )}
                        </section>

                        {view.financials ? (
                            <section className="panel !p-4 xl:!p-5">
                                <h2 className="text-base font-bold text-black dark:text-white-light">Financial Summary</h2>
                                <dl className="mt-3">
                                    <MoneyRow label="Linehaul" value={view.financials.linehaul} />
                                    <MoneyRow label="Fuel Surcharge" value={view.financials.fuelSurcharge} />
                                    <MoneyRow label="Accessorials" value={view.financials.accessorials} />
                                    <MoneyRow label="Total Revenue" value={view.financials.totalRevenue} strong />
                                    <MoneyRow label="Deadhead Miles" value={view.financials.deadheadMiles} />
                                    <MoneyRow label="Rate per Mile" value={view.financials.ratePerMile} last />
                                </dl>
                            </section>
                        ) : null}
                    </div>
                ) : null}
            </div>

            {podOpen ? (
                <PodCapture
                    pending={pending === 'upload'}
                    showSkip={podRequired}
                    onClose={() => setPodOpen(false)}
                    onFile={(file) => void uploadFile('pod', file)}
                />
            ) : null}
        </div>
    );
};

function ProgressActions({
    action,
    pending,
    onMarkPickedUp,
    onMarkDelivered,
    office,
}: {
    action: ReturnType<typeof driverStatusAction>;
    pending: 'pickup' | 'delivery' | 'upload' | 'open' | 'status' | null;
    onMarkPickedUp: () => void;
    onMarkDelivered: () => void;
    office: boolean;
}) {
    const buttonClass = office
        ? 'inline-flex h-11 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-white disabled:opacity-70 sm:w-auto'
        : 'inline-flex h-14 w-full items-center justify-center rounded-md bg-primary px-4 text-base font-semibold text-white disabled:opacity-70';
    if (action === 'mark-picked-up') {
        return (
            <>
                <button type="button" className={buttonClass} onClick={onMarkPickedUp} disabled={pending != null}>
                    {pending === 'pickup' ? <TevuLoader size="sm" centered={false} label="Saving pickup" /> : 'Mark Picked Up'}
                </button>
                <p className={`mt-2 text-xs leading-5 text-white-dark ${office ? '' : 'text-center'}`}>
                    Records the pickup date & time automatically, then moves the load to En Route.
                </p>
            </>
        );
    }
    if (action === 'mark-delivered') {
        return (
            <>
                <button type="button" className={`${buttonClass} gap-2`} onClick={onMarkDelivered} disabled={pending != null}>
                    {pending === 'delivery' ? (
                        <TevuLoader size="sm" centered={false} label="Saving delivery" />
                    ) : (
                        <>
                            <IconCamera className="h-[22px] w-[22px] shrink-0 text-white" />
                            <span className="whitespace-nowrap">Mark Delivered & Scan POD</span>
                        </>
                    )}
                </button>
                <p className={`mt-2 text-xs leading-5 text-white-dark ${office ? '' : 'text-center'}`}>
                    Records the delivery date & time automatically, then opens the camera for the signed POD.
                </p>
            </>
        );
    }
    if (action === 'delivered-banner') {
        return (
            <div className="flex h-12 w-full items-center justify-center rounded-md bg-success-light text-sm font-semibold text-success dark:bg-success-dark-light dark:text-success">
                Delivered
            </div>
        );
    }
    return null;
}

function RouteLine({ view, office }: { view: LoadDetailView; office: boolean }) {
    if (office) {
        return (
            <p className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1 text-sm text-white-dark">
                <span className="whitespace-nowrap" data-loads-city-state>
                    {view.origin}
                </span>
                <span aria-hidden="true">→</span>
                <span className="whitespace-nowrap" data-loads-city-state>
                    {view.destination}
                </span>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">Agent {view.agent}</span>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">Driver {view.driver}</span>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">Truck {view.truck}</span>
                {view.truckPosition ? <span className="whitespace-nowrap">· {view.truckPosition}</span> : null}
                {view.driverHos ? <span className="whitespace-nowrap">· {view.driverHos}</span> : null}
                {view.loadStateMiles ? <span className="whitespace-nowrap">· {view.loadStateMiles}</span> : null}
                {view.eldMiles ? <span className="whitespace-nowrap">· {view.eldMiles}</span> : null}
            </p>
        );
    }
    return (
        <>
            <p className="mt-2 flex min-w-0 items-center gap-1.5 overflow-x-auto text-sm font-semibold text-black dark:text-white-light">
                <span className="whitespace-nowrap" data-loads-city-state>
                    {view.origin}
                </span>
                <span aria-hidden="true">→</span>
                <span className="whitespace-nowrap" data-loads-city-state>
                    {view.destination}
                </span>
            </p>
            <p className="mt-1 flex min-w-0 flex-wrap gap-x-1 text-xs text-white-dark">
                <span className="whitespace-nowrap">Agent {view.agent}</span>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">Driver {view.driver}</span>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">Truck {view.truck}</span>
                {view.truckPosition ? <span className="whitespace-nowrap">· {view.truckPosition}</span> : null}
                {view.driverHos ? <span className="whitespace-nowrap">· {view.driverHos}</span> : null}
                {view.loadStateMiles ? <span className="whitespace-nowrap">· {view.loadStateMiles}</span> : null}
                {view.eldMiles ? <span className="whitespace-nowrap">· {view.eldMiles}</span> : null}
            </p>
        </>
    );
}

function Stepper({ steps }: { steps: DetailStep[] }) {
    return (
        <ol className="mt-5 grid grid-cols-4">
            {steps.map((step, index) => {
                const previousComplete = index > 0 && steps[index - 1]?.phase === 'complete';
                return (
                    <li key={step.id} className="relative flex flex-col items-center text-center">
                        {index > 0 ? (
                            <span
                                className={`absolute left-[-50%] top-[15px] h-[3px] w-full ${previousComplete ? 'bg-success' : 'bg-[#e5e7eb] dark:bg-[#1b2e4b]'}`}
                                aria-hidden="true"
                            />
                        ) : null}
                        <span
                            className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full ${
                                step.halo ? (step.phase === 'current' ? 'bg-primary/15' : 'bg-success/20') : ''
                            }`}
                        >
                            <span
                                className={`flex h-[22px] w-[22px] items-center justify-center rounded-full text-[11px] font-semibold ${
                                    step.phase === 'complete'
                                        ? 'bg-success text-white'
                                        : step.phase === 'current'
                                          ? 'bg-primary text-white'
                                          : 'border border-[#d9dde7] bg-white text-[#98a2b3] dark:border-[#1b2e4b] dark:bg-black'
                                }`}
                            >
                                {step.phase === 'complete' ? <CheckMark /> : step.phase === 'current' ? <span className="h-2 w-2 rounded-full bg-white" /> : step.number}
                            </span>
                        </span>
                        <span
                            className={`mt-1.5 whitespace-nowrap text-[11px] font-semibold leading-4 sm:text-xs ${
                                step.phase === 'complete' ? 'text-success' : step.phase === 'current' ? 'text-primary' : 'text-[#98a2b3]'
                            }`}
                        >
                            {step.label}
                        </span>
                    </li>
                );
            })}
        </ol>
    );
}

function TimestampStrip({ view, office }: { view: LoadDetailView; office: boolean }) {
    if (office) {
        return (
            <div className="mt-4 flex flex-col gap-3 rounded-md bg-[#F8FAFC] px-4 py-3 dark:bg-[#0e1726] sm:flex-row sm:items-center sm:justify-between">
                <Stamp label="Picked Up" at={view.pickedUpAt} recorded={view.pickedUpAt != null} />
                <Stamp label="Delivered" at={view.deliveredAt} recorded={view.deliveredAt != null} />
            </div>
        );
    }
    return (
        <div className="mt-4 rounded-md bg-[#F8FAFC] px-4 dark:bg-[#0e1726]">
            <div className="py-3">
                <Stamp label="Picked Up" at={view.pickedUpAt} recorded={view.pickedUpAt != null} spread />
            </div>
            <div className="border-t border-[#eef2f6] py-3 dark:border-[#1b2e4b]">
                <Stamp label="Delivered" at={view.deliveredAt} recorded={view.deliveredAt != null} spread />
            </div>
        </div>
    );
}

function Stamp({ label, at, recorded, spread = false }: { label: string; at: string | null; recorded: boolean; spread?: boolean }) {
    return (
        <div className={`flex min-w-0 items-center gap-2 ${spread ? 'w-full' : ''}`}>
            <span className={`h-2 w-2 shrink-0 rounded-full ${recorded ? 'bg-success' : 'bg-[#d0d5dd]'}`} />
            <span className="text-sm font-semibold text-black dark:text-white-light">{label}</span>
            <span className={`${spread ? 'ml-auto' : 'ml-3'} whitespace-nowrap text-sm ${recorded ? 'font-medium text-black dark:text-white-light' : 'text-white-dark'}`} suppressHydrationWarning>
                {at ? formatDetailTimestamp(at) : PENDING_STAMP}
            </span>
        </div>
    );
}

function Pill({ label, tone }: { label: string; tone: DetailPillTone }) {
    return <span className={`inline-flex h-6 shrink-0 items-center justify-center rounded-full border px-2.5 text-xs font-semibold leading-none ${PILL_CLASS[tone]}`}>{label}</span>;
}

function MoneyRow({ label, value, strong = false, last = false }: { label: string; value: string; strong?: boolean; last?: boolean }) {
    return (
        <div className={`flex items-center justify-between gap-3 py-2.5 text-sm ${last ? '' : 'border-b border-[#eef2f6] dark:border-[#1b2e4b]'} ${strong ? 'font-bold text-black dark:text-white-light' : 'text-[#3b3f5c] dark:text-white-dark'}`}>
            <dt>{label}</dt>
            <dd className="whitespace-nowrap">{value}</dd>
        </div>
    );
}

function CheckMark() {
    return (
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M2.4 6.2 4.7 8.5 9.6 3.6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

function PdfMark() {
    return (
        <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" className="shrink-0 text-danger">
            <path d="M8 3.5h8.2L21.5 9v15.5H8V3.5Z" fill="currentColor" opacity="0.12" />
            <path d="M8 3.5h8.2L21.5 9v15.5H8V3.5Z" fill="none" stroke="currentColor" strokeWidth="1.4" />
            <path d="M16 3.8V9h5" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
    );
}

function PodCapture({ pending, showSkip, onClose, onFile }: { pending: boolean; showSkip: boolean; onClose: () => void; onFile: (file: File) => void }) {
    return (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-3 sm:items-center" role="presentation">
            <div className="panel w-full max-w-md !p-5" role="dialog" aria-modal="true" aria-labelledby="pod-capture-title">
                <h2 id="pod-capture-title" className="text-base font-bold text-black dark:text-white-light">
                    Scan signed POD
                </h2>
                <p className="mt-2 text-sm text-white-dark">Take a photo of the signed POD, or upload a file.</p>
                <label className="mt-4 inline-flex h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-primary text-base font-semibold text-white">
                    {pending ? <TevuLoader size="sm" centered={false} label="Uploading POD" /> : (
                        <>
                            <IconCamera className="h-[22px] w-[22px] text-white" />
                            Open camera
                        </>
                    )}
                    <input
                        type="file"
                        accept="image/*,application/pdf"
                        capture="environment"
                        className="sr-only"
                        disabled={pending}
                        onChange={(event) => {
                            const file = event.target.files?.[0];
                            event.target.value = '';
                            if (file) {
                                onFile(file);
                            }
                        }}
                    />
                </label>
                {showSkip ? (
                    <button type="button" className="mt-3 h-10 w-full text-sm font-semibold text-white-dark" onClick={onClose} disabled={pending}>
                        Skip for now
                    </button>
                ) : (
                    <button type="button" className="mt-3 h-10 w-full text-sm font-semibold text-white-dark" onClick={onClose} disabled={pending}>
                        Cancel
                    </button>
                )}
            </div>
        </div>
    );
}

export default LoadDetail;
