'use client';

import { updateLoadWorkflow, uploadLoadPod } from '@/app/(defaults)/loads/actions';
import { DispatchToggle, StatusSelect } from '@/components/loads/load-workflow';
import ViewPdfButton from '@/components/loads/view-pdf-button';
import {
    agentLabel,
    cityState,
    dispatchLabel,
    driverLabel,
    formatAppointment,
    linehaulShareCents,
    statusLabel,
    stopsForLoad,
    type DispatchLoad,
    type DispatchStatus,
    type LoadStatus,
} from '@/lib/loads/dispatch';
import { formatCents, formatRpm } from '@/lib/ratecon-parser';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

const LoadDetail = ({ load }: { load: DispatchLoad }) => {
    const router = useRouter();
    const [status, setStatus] = useState(load.status);
    const [dispatchStatus, setDispatchStatus] = useState(load.dispatchStatus);
    const [pending, setPending] = useState<'status' | 'dispatch' | 'pod' | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [podMessage, setPodMessage] = useState<string | null>(null);
    const stops = stopsForLoad(load);
    const shareCents = linehaulShareCents(load.linehaulCents, load.bcoSharePercent);
    const pod = load.documents.find((document) => document.docType === 'pod') ?? null;
    const rateCon = load.documents.find((document) => document.docType === 'rate_confirmation') ?? null;

    const saveStatus = async (next: LoadStatus) => {
        const previous = status;
        setStatus(next);
        setPending('status');
        setError(null);
        try {
            const result = await updateLoadWorkflow(load.id, { status: next });
            if (!result.ok) {
                setStatus(previous);
                setError(result.error);
                return;
            }
            router.refresh();
        } catch {
            setStatus(previous);
            setError('Could not save that status.');
        } finally {
            setPending(null);
        }
    };

    const saveDispatch = async (next: DispatchStatus) => {
        const previous = dispatchStatus;
        setDispatchStatus(next);
        setPending('dispatch');
        setError(null);
        try {
            const result = await updateLoadWorkflow(load.id, { dispatchStatus: next });
            if (!result.ok) {
                setDispatchStatus(previous);
                setError(result.error);
                return;
            }
            router.refresh();
        } catch {
            setDispatchStatus(previous);
            setError('Could not save that dispatch status.');
        } finally {
            setPending(null);
        }
    };

    const uploadPod = async (file: File) => {
        setPending('pod');
        setError(null);
        setPodMessage(null);
        const body = new FormData();
        body.set('file', file);
        try {
            const result = await uploadLoadPod(load.id, body);
            if (!result.ok) {
                setError(result.error);
                return;
            }
            setPodMessage('POD uploaded.');
            router.refresh();
        } catch {
            setError('Could not upload that POD.');
        } finally {
            setPending(null);
        }
    };

    return (
        <div>
            <div className="mb-6">
                <Link href="/loads" className="text-sm font-semibold text-primary">
                    Dispatch
                </Link>
                <h1 className="mt-2 font-mono text-2xl font-bold text-black dark:text-white-light">{load.loadNumber || 'Load'}</h1>
                <p className="mt-2 text-white-dark">
                    {cityState(load.originCity, load.originState)} → {cityState(load.destinationCity, load.destinationState)}
                    {load.stopCount != null && load.stopCount > 2 ? ` · ${load.stopCount} stops` : ''}
                </p>
            </div>
            {error ? (
                <p className="mb-4 rounded-md border border-danger/40 bg-danger-light px-3 py-2 text-sm font-semibold text-danger" role="alert">
                    {error}
                </p>
            ) : null}
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                <section className="panel">
                    <h2 className="text-lg font-semibold text-black dark:text-white-light">Status & dispatch</h2>
                    <div className="mt-4 flex flex-wrap items-center gap-4">
                        <div>
                            <p className="mb-1 text-xs font-semibold uppercase text-white-dark">Status</p>
                            <StatusSelect value={status} disabled={pending != null} label="Load status" onChange={(next) => void saveStatus(next)} />
                            <p className="mt-1 text-xs text-white-dark">{statusLabel(status)}</p>
                        </div>
                        <div>
                            <p className="mb-1 text-xs font-semibold uppercase text-white-dark">Dispatch</p>
                            <DispatchToggle value={dispatchStatus} disabled={pending != null} label="Dispatch status" onChange={(next) => void saveDispatch(next)} />
                            <p className="mt-1 text-xs text-white-dark">{dispatchLabel(dispatchStatus)}</p>
                        </div>
                    </div>
                </section>
                <section className="panel">
                    <h2 className="text-lg font-semibold text-black dark:text-white-light">Agency & driver</h2>
                    <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Detail label="Agency code" value={agentLabel(load.agentCode)} />
                        <Detail label="Agency name" value={load.brokerOrAgent || '—'} />
                        <Detail label="Driver" value={driverLabel(load.driverName)} />
                        <Detail label="Freight bill #" value={load.loadNumber || '—'} mono />
                    </dl>
                </section>
                <section className="panel">
                    <h2 className="text-lg font-semibold text-black dark:text-white-light">Miles & BCO pay</h2>
                    <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Detail label="Miles" value={load.loadedMiles == null ? '—' : `${formatMiles(load.loadedMiles)} miles`} />
                        <Detail label="Linehaul" value={formatCents(load.linehaulCents)} />
                        <Detail label="BCO share" value={load.bcoSharePercent == null ? '—' : `${load.bcoSharePercent}%`} />
                        <Detail label="BCO linehaul" value={formatCents(shareCents)} />
                        <Detail label="Fuel surcharge" value={formatCents(load.fscCents)} />
                        <Detail label="Accessorials" value={formatCents(load.accessorialsCents)} />
                        <Detail label="Gross BCO pay" value={formatCents(load.bcoGrossCents)} />
                        <Detail label="RPM" value={formatRpm(load.rpm)} />
                    </dl>
                </section>
                <section className="panel">
                    <h2 className="text-lg font-semibold text-black dark:text-white-light">Pickup & delivery</h2>
                    <ol className="mt-4 space-y-4">
                        {stops.length === 0 ? <li className="text-sm text-white-dark">No stops were saved on this load.</li> : null}
                        {stops.map((stop, index) => (
                            <li key={`${stop.kind}-${index}`} className="border-b border-white-light pb-4 last:border-0 last:pb-0 dark:border-[#17263c]">
                                <p className="text-xs font-semibold uppercase text-white-dark">
                                    Stop {index + 1} · {stop.kind === 'pickup' ? 'Pickup' : 'Delivery'}
                                </p>
                                <p className="mt-1 font-semibold text-black dark:text-white-light">{cityState(stop.city, stop.state)}</p>
                                <p className="text-sm text-white-dark">{formatAppointment(stop.date, stop.time ? `${stop.date ?? ''}T${stop.time}:00` : null)}</p>
                            </li>
                        ))}
                    </ol>
                </section>
                <section className="panel xl:col-span-2">
                    <h2 className="text-lg font-semibold text-black dark:text-white-light">Documents</h2>
                    <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-2">
                        <div>
                            <p className="text-sm font-semibold text-black dark:text-white-light">Rate confirmation</p>
                            {rateCon ? (
                                <div className="mt-3">
                                    <p className="mb-2 text-sm text-white-dark">{rateCon.fileName}</p>
                                    <ViewPdfButton documentId={rateCon.id} />
                                </div>
                            ) : (
                                <p className="mt-2 text-sm text-white-dark">No rate confirmation PDF is attached.</p>
                            )}
                        </div>
                        <div>
                            <p className="text-sm font-semibold text-black dark:text-white-light">POD</p>
                            {pod ? (
                                <div className="mt-3">
                                    <p className="mb-2 text-sm text-success">POD on file · {pod.fileName}</p>
                                    <ViewPdfButton documentId={pod.id} />
                                </div>
                            ) : (
                                <div className="mt-3">
                                    <p className="text-sm text-white-dark">{load.status === 'delivered' ? 'Delivered and still missing a POD.' : 'No POD uploaded yet.'}</p>
                                    <label className="btn btn-outline-primary mt-3 inline-flex w-auto cursor-pointer">
                                        {pending === 'pod' ? 'Uploading…' : 'Upload POD'}
                                        <input
                                            type="file"
                                            accept="application/pdf,.pdf"
                                            className="sr-only"
                                            disabled={pending != null}
                                            onChange={(event) => {
                                                const file = event.target.files?.[0];
                                                event.target.value = '';
                                                if (file) {
                                                    void uploadPod(file);
                                                }
                                            }}
                                        />
                                    </label>
                                    {podMessage ? <p className="mt-2 text-sm font-semibold text-success">{podMessage}</p> : null}
                                </div>
                            )}
                        </div>
                    </div>
                    <p className="mt-6 text-xs text-white-dark">
                        Saved {formatWhen(load.createdAt)}
                        {load.updatedAt ? ` · Updated ${formatWhen(load.updatedAt)}` : ''}
                    </p>
                </section>
            </div>
        </div>
    );
};

function Detail({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
    return (
        <div>
            <dt className="text-xs font-semibold uppercase text-white-dark">{label}</dt>
            <dd className={`mt-1 text-base font-semibold text-black dark:text-white-light ${mono ? 'font-mono' : ''}`}>{value}</dd>
        </div>
    );
}

function formatMiles(miles: number): string {
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(miles);
}

function formatWhen(value: string | null): string {
    if (!value) {
        return '—';
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return value;
    }
    return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export default LoadDetail;
