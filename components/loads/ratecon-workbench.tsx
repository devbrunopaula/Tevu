'use client';

import { parseRateConfirmationPdf, saveImportedLoad } from '@/app/(defaults)/loads/actions';
import { parseDollars, parseMiles, parseShare, dollarsFromCents } from '@/lib/loads/fields';
import { MAX_PDF_BYTES, pdfTypeAllowed } from '@/lib/loads/files';
import { computeBcoPay, formatCents, formatRpm, parseRateConfirmation, type FieldSource, type ParsedRateConfirmation } from '@/lib/ratecon-parser';
import { SAMPLE_RATE_CONFIRMATION_TEXT } from '@/lib/ratecon-sample';
import Link from 'next/link';
import { clearImportDraft, persistImportDraft } from '@/lib/loads/import-drafts';
import { toast } from '@/lib/ui/toast';
import { DragEvent, useEffect, useMemo, useState } from 'react';

type Draft = {
    loadNumber: string;
    originCity: string;
    originState: string;
    destinationCity: string;
    destinationState: string;
    pickupDate: string;
    deliveryDate: string;
    loadedMiles: string;
    linehaulDollars: string;
    fscDollars: string;
    accessorialsDollars: string;
    bcoSharePercent: string;
    brokerOrAgent: string;
};

const EMPTY_DRAFT: Draft = {
    loadNumber: '',
    originCity: '',
    originState: '',
    destinationCity: '',
    destinationState: '',
    pickupDate: '',
    deliveryDate: '',
    loadedMiles: '',
    linehaulDollars: '',
    fscDollars: '',
    accessorialsDollars: '',
    bcoSharePercent: '65',
    brokerOrAgent: '',
};

const REVIEW_KEYS = [
    'loadNumber',
    'originCity',
    'originState',
    'destinationCity',
    'destinationState',
    'pickupDate',
    'deliveryDate',
    'loadedMiles',
    'linehaulCents',
    'fscCents',
    'accessorialsCents',
    'bcoSharePercent',
    'brokerOrAgent',
    'agentCode',
] as const satisfies readonly (keyof ParsedRateConfirmation)[];

function fieldTally(parsed: ParsedRateConfirmation) {
    let filled = 0;
    let review = 0;
    for (const key of REVIEW_KEYS) {
        const field = parsed[key];
        if (field.source === 'missing') {
            review += 1;
        } else {
            filled += 1;
        }
    }
    return { filled, review };
}

function notifyDraftListeners() {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('tevu:loads-draft'));
    }
}

const RateconWorkbench = ({ tenantId, tenantName, canSave }: { tenantId: string | null; tenantName: string | null; canSave: boolean }) => {
    const [file, setFile] = useState<File | null>(null);
    const [sample, setSample] = useState(false);
    const [parsed, setParsed] = useState<ParsedRateConfirmation | null>(null);
    const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
    const [touched, setTouched] = useState<Set<keyof Draft>>(new Set());
    const [dragOver, setDragOver] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [pending, setPending] = useState<'parse' | 'save' | null>(null);
    const [parseBanner, setParseBanner] = useState<{ fileName: string; filled: number; review: number } | null>(null);
    const [saved, setSaved] = useState<{ loadId: string; loadNumber: string } | null>(null);

    useEffect(() => {
        if (!tenantId) {
            return;
        }
        persistImportDraft(tenantId, { loadNumber: draft.loadNumber, hasFile: Boolean(file) });
        notifyDraftListeners();
    }, [tenantId, draft.loadNumber, file]);

    const pay = useMemo(() => {
        const linehaul = parseDollars(draft.linehaulDollars);
        const fsc = parseDollars(draft.fscDollars);
        const accessorials = parseDollars(draft.accessorialsDollars);
        const share = parseShare(draft.bcoSharePercent);
        const miles = parseMiles(draft.loadedMiles);
        if (!linehaul.ok || !fsc.ok || !accessorials.ok || !share.ok || !miles.ok) {
            return { bcoGrossCents: null, rpm: null };
        }
        return computeBcoPay({
            linehaulCents: linehaul.cents,
            fscCents: fsc.cents,
            accessorialsCents: accessorials.cents,
            bcoSharePercent: share.percent,
            loadedMiles: miles.miles,
        });
    }, [draft]);

    const applyParsed = (next: ParsedRateConfirmation, nextFile: File | null, nextSample: boolean) => {
        const tally = fieldTally(next);
        setParsed(next);
        setFile(nextFile);
        setSample(nextSample);
        setTouched(new Set());
        setSaved(null);
        setParseBanner({
            fileName: nextFile?.name ?? 'Synthetic sample',
            filled: tally.filled,
            review: tally.review,
        });
        setDraft({
            loadNumber: next.loadNumber.value ?? '',
            originCity: next.originCity.value ?? '',
            originState: next.originState.value ?? '',
            destinationCity: next.destinationCity.value ?? '',
            destinationState: next.destinationState.value ?? '',
            pickupDate: next.pickupDate.value ?? '',
            deliveryDate: next.deliveryDate.value ?? '',
            loadedMiles: next.loadedMiles.value == null ? '' : String(next.loadedMiles.value),
            linehaulDollars: dollarsFromCents(next.linehaulCents.value),
            fscDollars: dollarsFromCents(next.fscCents.value),
            accessorialsDollars: dollarsFromCents(next.accessorialsCents.value),
            bcoSharePercent: next.bcoSharePercent.value == null ? '65' : String(next.bcoSharePercent.value),
            brokerOrAgent: next.brokerOrAgent.value ?? '',
        });
    };

    const acceptFile = async (nextFile: File) => {
        setError(null);
        if (!pdfTypeAllowed(nextFile.name, nextFile.type)) {
            setError('Choose a PDF rate confirmation.');
            return;
        }
        if (nextFile.size > MAX_PDF_BYTES) {
            setError('PDFs must be 10 MB or smaller.');
            return;
        }
        setPending('parse');
        const body = new FormData();
        body.set('file', nextFile);
        try {
            const result = await parseRateConfirmationPdf(body);
            setPending(null);
            if (!result.ok) {
                setError(result.error);
                toast.error(result.error);
                return;
            }
            toast.success('Rate confirmation imported');
            applyParsed(result.parsed, nextFile, false);
        } catch {
            setPending(null);
            const message = 'Could not read that PDF. Export it as a text-based PDF and try again.';
            setError(message);
            toast.error(message);
        }
    };

    const useSample = () => {
        setError(null);
        applyParsed(parseRateConfirmation(SAMPLE_RATE_CONFIRMATION_TEXT), null, true);
    };

    const onDrop = (event: DragEvent<HTMLLabelElement>) => {
        event.preventDefault();
        setDragOver(false);
        if (pending === 'parse') {
            return;
        }
        const nextFile = event.dataTransfer.files?.[0];
        if (nextFile) {
            void acceptFile(nextFile);
        }
    };

    const update = (key: keyof Draft, value: string) => {
        setDraft((current) => ({ ...current, [key]: value }));
        setTouched((current) => new Set(current).add(key));
        setSaved(null);
    };

    const save = async () => {
        setError(null);
        if (!canSave) {
            setError('Rate confirmations save into an active carrier tenant. This account does not have one.');
            return;
        }
        setPending('save');
        const body = new FormData();
        if (file) {
            body.set('file', file);
        }
        if (sample) {
            body.set('sample', '1');
        }
        (Object.keys(draft) as (keyof Draft)[]).forEach((key) => {
            body.set(key, draft[key]);
        });
        try {
            const result = await saveImportedLoad(body);
            setPending(null);
            if (!result.ok) {
                setError(result.error);
                toast.error(result.error);
                return;
            }
            if (tenantId) {
                clearImportDraft(tenantId);
                notifyDraftListeners();
            }
            toast.success('Load saved');
            setSaved({ loadId: result.loadId, loadNumber: draft.loadNumber || 'Load' });
        } catch {
            setPending(null);
            const message = 'Could not save this load to your carrier.';
            setError(message);
            toast.error(message);
        }
    };

    return (
        <div className="space-y-6">
            {parseBanner ? (
                <div role="status" className="rounded-md border border-success/40 bg-success-light px-4 py-3 text-sm text-success dark:bg-success-dark-light dark:text-success">
                    <p className="font-semibold">Rate confirmation parsed</p>
                    <p className="mt-1">
                        {parseBanner.fileName === 'Synthetic sample' ? 'Synthetic sample parsed.' : `${parseBanner.fileName} uploaded and parsed.`} {parseBanner.filled}{' '}
                        {parseBanner.filled === 1 ? 'field was' : 'fields were'} filled
                        {parseBanner.review > 0 ? `, and ${parseBanner.review} still ${parseBanner.review === 1 ? 'needs' : 'need'} review.` : '.'}
                    </p>
                </div>
            ) : null}
            {saved ? (
                <div role="status" className="rounded-md border border-success/40 bg-success-light px-4 py-3 text-sm text-success dark:bg-success-dark-light dark:text-success">
                    <p className="font-semibold">Load {saved.loadNumber} saved.</p>
                    <p className="mt-2 flex flex-wrap gap-4 font-semibold">
                        <Link href={`/loads/${saved.loadId}`} className="underline">
                            View load
                        </Link>
                        <Link href="/loads" className="underline">
                            Back to Dispatch
                        </Link>
                    </p>
                </div>
            ) : null}
            <section className="panel">
                <h2 className="text-lg font-semibold text-black dark:text-white-light">Upload a rate confirmation</h2>
                <p className="mt-1 text-sm text-white-dark">PDF only, up to 10 MB. The file stays in this carrier&apos;s private folder.</p>
                <label
                    htmlFor="ratecon-file"
                    onDragOver={(event) => {
                        if (pending === 'parse') {
                            return;
                        }
                        event.preventDefault();
                        setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={onDrop}
                    aria-busy={pending === 'parse'}
                    className={`mt-4 flex min-h-36 flex-col items-center justify-center rounded-md border-2 border-dashed px-4 py-8 text-center ${
                        pending === 'parse'
                            ? 'cursor-wait border-primary bg-primary/5'
                            : dragOver
                              ? 'cursor-pointer border-primary bg-primary/10'
                              : 'cursor-pointer border-white-light dark:border-[#17263c]'
                    }`}
                >
                    {pending === 'parse' ? (
                        <div className="flex w-full max-w-md flex-col items-center gap-3" role="status">
                            <span className="inline-block h-10 w-10 animate-spin rounded-full border-4 border-primary/20 border-t-primary" aria-hidden />
                            <span className="text-base font-semibold text-black dark:text-white-light">Uploading &amp; parsing Landstar PDF…</span>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-white-light dark:bg-[#17263c]">
                                <div className="h-full w-full animate-pulse rounded-full bg-primary/70" />
                            </div>
                            <span className="text-sm text-white-dark">This may take a few seconds while we read the rate confirmation.</span>
                        </div>
                    ) : (
                        <>
                            <span className="text-base font-semibold text-black dark:text-white-light">Tap or drop a PDF here</span>
                            <span className="mt-1 text-sm text-white-dark">{file ? file.name : 'Freight bill, rate confirmation'}</span>
                        </>
                    )}
                    <input
                        id="ratecon-file"
                        type="file"
                        accept="application/pdf,.pdf"
                        className="sr-only"
                        disabled={pending === 'parse'}
                        onChange={(event) => {
                            const nextFile = event.target.files?.[0];
                            if (nextFile) {
                                void acceptFile(nextFile);
                            }
                            event.target.value = '';
                        }}
                    />
                </label>
                <button type="button" className="btn btn-outline-primary mt-4 min-h-14 w-full text-base sm:w-auto" onClick={useSample} disabled={pending !== null}>
                    Try sample rate con
                </button>
                {error ? <p className="mt-4 rounded-md border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">{error}</p> : null}
                {!canSave ? (
                    <p className="mt-4 rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">
                        This login has no active carrier tenant, so a load cannot be saved here. You can still try the sample and compare the fields.
                    </p>
                ) : (
                    <p className="mt-4 text-sm text-white-dark">Saving into {tenantName}.</p>
                )}
            </section>

            {parsed ? (
                <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                    <section className="panel">
                        <h2 className="text-lg font-semibold text-black dark:text-white-light">Extracted fields</h2>
                        <p className="mt-1 text-sm text-white-dark">Edit anything that needs review. BCO gross and RPM update as you type.</p>
                        {parsed.warnings.length > 0 ? (
                            <ul className="mt-4 list-disc space-y-1 rounded-md bg-warning/10 px-8 py-3 text-sm text-warning">
                                {parsed.warnings.map((warning) => (
                                    <li key={warning}>{warning}</li>
                                ))}
                            </ul>
                        ) : null}
                        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Field
                                id="loadNumber"
                                label="Freight bill"
                                value={draft.loadNumber}
                                onChange={(value) => update('loadNumber', value)}
                                badge={badge('loadNumber', touched, parsed)}
                                className="sm:col-span-2"
                            />
                            <Field
                                id="brokerOrAgent"
                                label="Broker or agent"
                                value={draft.brokerOrAgent}
                                onChange={(value) => update('brokerOrAgent', value)}
                                badge={badge('brokerOrAgent', touched, parsed)}
                                className="sm:col-span-2"
                            />
                            <Field id="originCity" label="Origin city" value={draft.originCity} onChange={(value) => update('originCity', value)} badge={badge('originCity', touched, parsed)} />
                            <Field
                                id="originState"
                                label="Origin state"
                                value={draft.originState}
                                onChange={(value) => update('originState', value.toUpperCase())}
                                badge={badge('originState', touched, parsed)}
                                maxLength={2}
                            />
                            <Field
                                id="destinationCity"
                                label="Destination city"
                                value={draft.destinationCity}
                                onChange={(value) => update('destinationCity', value)}
                                badge={badge('destinationCity', touched, parsed)}
                            />
                            <Field
                                id="destinationState"
                                label="Destination state"
                                value={draft.destinationState}
                                onChange={(value) => update('destinationState', value.toUpperCase())}
                                badge={badge('destinationState', touched, parsed)}
                                maxLength={2}
                            />
                            <Field
                                id="pickupDate"
                                label="Pickup date"
                                type="date"
                                value={draft.pickupDate}
                                onChange={(value) => update('pickupDate', value)}
                                badge={badge('pickupDate', touched, parsed)}
                            />
                            <Field
                                id="deliveryDate"
                                label="Delivery date"
                                type="date"
                                value={draft.deliveryDate}
                                onChange={(value) => update('deliveryDate', value)}
                                badge={badge('deliveryDate', touched, parsed)}
                            />
                            <Field
                                id="loadedMiles"
                                label="Loaded miles"
                                inputMode="decimal"
                                value={draft.loadedMiles}
                                onChange={(value) => update('loadedMiles', value)}
                                badge={badge('loadedMiles', touched, parsed)}
                            />
                            <Field
                                id="bcoSharePercent"
                                label="BCO share %"
                                inputMode="decimal"
                                value={draft.bcoSharePercent}
                                onChange={(value) => update('bcoSharePercent', value)}
                                badge={badge('bcoSharePercent', touched, parsed)}
                            />
                            <Field
                                id="linehaulDollars"
                                label="Linehaul ($)"
                                inputMode="decimal"
                                value={draft.linehaulDollars}
                                onChange={(value) => update('linehaulDollars', value)}
                                badge={badge('linehaulDollars', touched, parsed)}
                            />
                            <Field
                                id="fscDollars"
                                label="Fuel surcharge ($)"
                                inputMode="decimal"
                                value={draft.fscDollars}
                                onChange={(value) => update('fscDollars', value)}
                                badge={badge('fscDollars', touched, parsed)}
                            />
                            <Field
                                id="accessorialsDollars"
                                label="Accessorials ($)"
                                inputMode="decimal"
                                value={draft.accessorialsDollars}
                                onChange={(value) => update('accessorialsDollars', value)}
                                badge={badge('accessorialsDollars', touched, parsed)}
                                className="sm:col-span-2"
                            />
                        </div>
                        <div className="mt-4 rounded-md border border-primary/30 bg-primary/5 p-4" aria-live="polite">
                            <p className="text-xs font-semibold uppercase tracking-wide text-primary">Calculated</p>
                            <p className="mt-2 text-sm text-white-dark">Linehaul × BCO share, plus 100% of fuel surcharge and accessorials.</p>
                            <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div>
                                    <dt className="text-sm text-white-dark">BCO gross</dt>
                                    <dd className="text-2xl font-bold text-black dark:text-white-light">{formatCents(pay.bcoGrossCents)}</dd>
                                </div>
                                <div>
                                    <dt className="text-sm text-white-dark">Rate per loaded mile</dt>
                                    <dd className="text-2xl font-bold text-black dark:text-white-light">{formatRpm(pay.rpm)}</dd>
                                </div>
                            </dl>
                        </div>
                        <button type="button" className="btn btn-primary mt-4 min-h-14 w-full text-base" onClick={() => void save()} disabled={pending !== null || !canSave || saved != null}>
                            {pending === 'save' ? 'Saving load…' : 'Save load'}
                        </button>
                    </section>
                    <section className="panel xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-hidden">
                        <h2 className="text-lg font-semibold text-black dark:text-white-light">Raw extracted text</h2>
                        <p className="mt-1 text-sm text-white-dark">{sample ? 'Synthetic sample text. Not a carrier PDF.' : 'Text read from the PDF, for a side-by-side check.'}</p>
                        <pre className="mt-4 max-h-80 overflow-auto whitespace-pre-wrap rounded-md bg-[#fafafa] p-4 font-mono text-xs leading-5 text-black dark:bg-[#060818] dark:text-white-light xl:max-h-[calc(100vh-14rem)]">
                            {parsed.rawText || 'No text was extracted.'}
                        </pre>
                    </section>
                </div>
            ) : null}
        </div>
    );
};

function Field({
    id,
    label,
    value,
    onChange,
    badge: fieldBadge,
    type = 'text',
    inputMode,
    maxLength,
    className = '',
}: {
    id: string;
    label: string;
    value: string;
    onChange: (value: string) => void;
    badge: { label: string; className: string };
    type?: string;
    inputMode?: 'decimal';
    maxLength?: number;
    className?: string;
}) {
    return (
        <div className={className}>
            <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor={id} className="mb-0">
                    {label}
                </label>
                <span className={fieldBadge.className}>{fieldBadge.label}</span>
            </div>
            <input id={id} className="form-input form-input-lg min-h-12" type={type} inputMode={inputMode} maxLength={maxLength} value={value} onChange={(event) => onChange(event.target.value)} />
        </div>
    );
}

function badge(key: keyof Draft, touched: Set<keyof Draft>, parsed: ParsedRateConfirmation): { label: string; className: string } {
    if (touched.has(key)) {
        return { label: 'Edited', className: 'badge badge-outline-info' };
    }
    const source = sourceFor(key, parsed);
    if (source === 'extracted') {
        return { label: 'Extracted', className: 'badge badge-outline-success' };
    }
    if (source === 'defaulted') {
        return { label: 'Defaulted', className: 'badge badge-outline-warning' };
    }
    return { label: 'Needs review', className: 'badge badge-outline-danger' };
}

function sourceFor(key: keyof Draft, parsed: ParsedRateConfirmation): FieldSource {
    switch (key) {
        case 'loadNumber':
            return parsed.loadNumber.source;
        case 'originCity':
            return parsed.originCity.source;
        case 'originState':
            return parsed.originState.source;
        case 'destinationCity':
            return parsed.destinationCity.source;
        case 'destinationState':
            return parsed.destinationState.source;
        case 'pickupDate':
            return parsed.pickupDate.source;
        case 'deliveryDate':
            return parsed.deliveryDate.source;
        case 'loadedMiles':
            return parsed.loadedMiles.source;
        case 'linehaulDollars':
            return parsed.linehaulCents.source;
        case 'fscDollars':
            return parsed.fscCents.source;
        case 'accessorialsDollars':
            return parsed.accessorialsCents.source;
        case 'bcoSharePercent':
            return parsed.bcoSharePercent.source;
        case 'brokerOrAgent':
            return parsed.brokerOrAgent.source;
        default: {
            const exhaustive: never = key;
            return exhaustive;
        }
    }
}

export default RateconWorkbench;
