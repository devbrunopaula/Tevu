'use client';

import { discardLoadDraft, publishCreatedLoad, saveLoadDraft } from '@/app/(defaults)/loads/actions';
import { AccountFormField } from '@/components/forms/account-form-field';
import { TevuLoader } from '@/components/elements/tevu-loader';
import IconEdit from '@/components/icon/icon-edit';
import IconMapPin from '@/components/icon/icon-map-pin';
import { CreateLoadLocationModal } from '@/components/loads/create-load-location-modal';
import { CreateLoadResumeModal } from '@/components/loads/create-load-resume-modal';
import { CreateLoadRouteMap } from '@/components/loads/create-load-route-map';
import { CreateLoadStopsModal } from '@/components/loads/create-load-stops-modal';
import {
    CREATE_LOAD_EQUIPMENT_TYPES,
    CREATE_LOAD_PUBLISH_STATUSES,
    createLoadFormHasContent,
    createLoadSummary,
    emptyCreateLoadForm,
    formatCreateLoadPhone,
    formatMilesInput,
    formatRateInput,
    formatStopDateTime,
    formatWeightDisplay,
    intermediateStops,
    loadTypeLabel,
    pickupStop,
    deliveryStop,
    relativeSavedLabel,
    stopCityState,
    stopKindLabel,
    trailerBadgeLabel,
    upsertEndpointStop,
    validateCreateLoadField,
    validateCreateLoadPublish,
    type CreateLoadDraftSummary,
    type CreateLoadFormValue,
    type CreateLoadOptions,
    type CreateLoadStop,
    type CreateStopKind,
} from '@/lib/loads/create-form';
import { LOAD_STATUS_LABELS } from '@/lib/loads/dispatch';
import { toast } from '@/lib/ui/toast';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export function CreateLoadForm({
    tenantReady,
    options,
    initialForm,
    initialDraftId,
    initialDrafts,
    promptResume,
}: {
    tenantReady: boolean;
    options: CreateLoadOptions;
    initialForm: CreateLoadFormValue;
    initialDraftId: string | null;
    initialDrafts: CreateLoadDraftSummary[];
    promptResume: boolean;
}) {
    const router = useRouter();
    const [form, setForm] = useState<CreateLoadFormValue>(initialForm);
    const [draftId, setDraftId] = useState<string | null>(initialDraftId);
    const [drafts, setDrafts] = useState(initialDrafts);
    const [resumeOpen, setResumeOpen] = useState(promptResume && initialDrafts.length > 0 && !initialDraftId);
    const [touched, setTouched] = useState<Partial<Record<keyof CreateLoadFormValue, boolean>>>({});
    const [publishErrors, setPublishErrors] = useState<ReturnType<typeof validateCreateLoadPublish>>({});
    const [saveState, setSaveState] = useState<SaveState>(initialDraftId ? 'saved' : 'idle');
    const [savedAt, setSavedAt] = useState<string | null>(() => {
        if (!initialDraftId) {
            return null;
        }
        return initialDrafts.find((item) => item.id === initialDraftId)?.updatedAt ?? new Date().toISOString();
    });
    const [error, setError] = useState<string | null>(null);
    const [pending, setPending] = useState<'publish' | 'discard' | null>(null);
    const [stopsOpen, setStopsOpen] = useState(false);
    const [stopsFocus, setStopsFocus] = useState<string | null>(null);
    const [locationKind, setLocationKind] = useState<CreateStopKind | null>(null);
    const userEditedRef = useRef(false);
    const formRef = useRef(form);
    const draftIdRef = useRef(draftId);
    formRef.current = form;
    draftIdRef.current = draftId;

    const pickup = pickupStop(form);
    const delivery = deliveryStop(form);
    const extras = intermediateStops(form);
    const summary = useMemo(() => createLoadSummary(form), [form]);
    const fieldError = (key: keyof CreateLoadFormValue) => (touched[key] || publishErrors[key] ? (validateCreateLoadField(key, form) ?? publishErrors[key] ?? null) : null);

    const patch = useCallback((partial: Partial<CreateLoadFormValue>) => {
        userEditedRef.current = true;
        setForm((current) => ({ ...current, ...partial }));
        setPublishErrors({});
    }, []);

    useEffect(() => {
        if (!userEditedRef.current || !tenantReady || resumeOpen || !createLoadFormHasContent(form)) {
            return;
        }
        const handle = window.setTimeout(() => {
            void persistDraft('auto');
        }, 900);
        return () => window.clearTimeout(handle);
        // persistDraft reads latest form via ref
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [form, tenantReady, resumeOpen]);

    const persistDraft = async (reason: 'auto' | 'manual') => {
        if (!createLoadFormHasContent(formRef.current)) {
            return null;
        }
        if (!tenantReady) {
            const message = 'Choose an active carrier before saving a draft.';
            setError(message);
            toast.error(message);
            return null;
        }
        setSaveState('saving');
        setError(null);
        try {
            const result = await saveLoadDraft({ draftId: draftIdRef.current, form: formRef.current });
            if (!result.ok) {
                setSaveState('error');
                setError(result.error);
                toast.error(result.error);
                return null;
            }
            draftIdRef.current = result.loadId;
            setDraftId(result.loadId);
            setSavedAt(result.updatedAt);
            setSaveState('saved');
            toast.success('Draft saved');
            if (reason === 'manual') {
                setDrafts((current) => {
                    const next: CreateLoadDraftSummary = {
                        id: result.loadId,
                        loadNumber: formRef.current.loadNumber.trim() || null,
                        agencyName: formRef.current.agencyName.trim() || null,
                        origin: pickup ? stopCityState(pickup) : null,
                        updatedAt: result.updatedAt,
                    };
                    return [next, ...current.filter((item) => item.id !== result.loadId)];
                });
            }
            return result.loadId;
        } catch {
            setSaveState('error');
            const message = 'Could not save this draft.';
            setError(message);
            toast.error(message);
            return null;
        }
    };

    const publish = async () => {
        const errors = validateCreateLoadPublish(form);
        setTouched({
            agencyName: true,
            contactName: true,
            contactPhone: true,
            contactEmail: true,
            loadNumber: true,
            dispatchMiles: true,
            deadheadMiles: true,
            rateDollars: true,
            weightLbs: true,
        });
        setPublishErrors(errors);
        if (Object.keys(errors).length > 0) {
            setError('Review the highlighted fields before creating this load.');
            return;
        }
        if (!tenantReady) {
            setError('Choose an active carrier before creating a load.');
            return;
        }
        setPending('publish');
        setError(null);
        try {
            const result = await publishCreatedLoad({ draftId: draftIdRef.current, form });
            if (!result.ok) {
                setError(result.error);
                toast.error(result.error);
                return;
            }
            toast.success('Load created');
            router.push(`/loads/${result.loadId}`);
            router.refresh();
        } catch {
            const message = 'Could not create this load.';
            setError(message);
            toast.error(message);
        } finally {
            setPending(null);
        }
    };

    const discard = async (id: string) => {
        setPending('discard');
        setError(null);
        try {
            const result = await discardLoadDraft(id);
            if (!result.ok) {
                setError(result.error);
                toast.error(result.error);
                return;
            }
            toast.success('Draft discarded');
            setDrafts((current) => current.filter((item) => item.id !== id));
            if (draftIdRef.current === id) {
                userEditedRef.current = false;
                draftIdRef.current = null;
                setDraftId(null);
                setForm(emptyCreateLoadForm({ equipmentType: options.defaultEquipment }));
            }
        } catch {
            const message = 'Could not discard that draft.';
            setError(message);
            toast.error(message);
        } finally {
            setPending(null);
        }
    };

    const cancel = () => {
        router.push('/loads');
    };

    const saveStatus = saveState === 'saving' ? 'Saving draft...' : saveState === 'saved' ? relativeSavedLabel(savedAt) : saveState === 'error' ? 'Draft not saved' : null;

    return (
        <div className="create-load-page min-w-0 max-w-[1440px]">
            {resumeOpen ? (
                <CreateLoadResumeModal
                    open={resumeOpen}
                    drafts={drafts}
                    pending={pending != null}
                    onResume={(id) => {
                        router.replace(`/loads/create?draft=${id}`);
                    }}
                    onFresh={() => {
                        setResumeOpen(false);
                        userEditedRef.current = false;
                        draftIdRef.current = null;
                        setDraftId(null);
                        setForm(emptyCreateLoadForm({ equipmentType: options.defaultEquipment }));
                    }}
                    onDiscard={(id) => void discard(id)}
                />
            ) : null}

            <CreateLoadStopsModal open={stopsOpen} stops={form.stops} focusId={stopsFocus} onClose={() => setStopsOpen(false)} onSave={(stops) => patch({ stops })} />
            <CreateLoadLocationModal
                open={locationKind != null}
                kind={locationKind ?? 'pickup'}
                stop={locationKind === 'pickup' ? pickup : locationKind === 'drop' ? delivery : null}
                onClose={() => setLocationKind(null)}
                onSave={(stop) => patch(upsertEndpointStop(form, stop.kind, stop))}
            />

            <div className="tevu-page-header lg:flex-row lg:items-end lg:justify-between">
                <div>
                    <Link href="/loads" className="tevu-page-back">
                        ← Back to Loads
                    </Link>
                    <h1 className="tevu-page-title">Create Load</h1>
                </div>
                <div className="hidden lg:flex lg:flex-col lg:items-end">
                    <div className="flex items-center gap-2">
                        <button type="button" className="btn btn-outline-primary h-[38px] min-w-[110px] whitespace-nowrap" onClick={() => void persistDraft('manual')} disabled={pending != null}>
                            Save Draft
                        </button>
                        <button type="button" className="btn btn-outline-primary h-[38px] min-w-[100px] whitespace-nowrap" onClick={cancel}>
                            Cancel
                        </button>
                        <button type="button" className="btn btn-primary h-[38px] min-w-[148px] whitespace-nowrap" onClick={() => void publish()} disabled={pending != null}>
                            {pending === 'publish' ? <TevuLoader size="sm" centered={false} label="Creating load" /> : 'Create Load'}
                        </button>
                    </div>
                    <p className={`mt-1 min-h-[18px] text-right text-[13px] font-semibold ${saveState === 'error' ? 'text-danger' : 'text-success'}`} aria-live="polite" data-create-load-save-status>
                        {saveState === 'saved' ? `✓ ${saveStatus}` : saveStatus}
                    </p>
                </div>
            </div>

            {error ? (
                <p className="mb-4 rounded-md border border-danger/40 bg-danger-light px-3 py-2 text-sm font-semibold text-danger dark:bg-danger-dark-light" role="alert">
                    {error}
                </p>
            ) : null}

            {!tenantReady ? (
                <p className="mb-4 rounded-md border border-[#e2a03f]/40 bg-[#fff9ed] px-3 py-2 text-sm text-[#e2a03f]">Loads save to an active carrier account. This profile does not have one yet.</p>
            ) : null}

            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_400px] xl:gap-4">
                <div className="flex min-w-0 flex-col gap-4">
                    <section className="panel !p-5">
                        <h2 className="text-base font-bold text-[#0e1726] dark:text-white-light">Shipment</h2>
                        <p className="mt-1 text-[13px] text-white-dark">Pickup & Delivery</p>
                        <div className="mt-3 grid min-w-0 grid-cols-2 gap-2 sm:gap-3">
                            <EndpointCard kind="pickup" stop={pickup} onOpen={() => setLocationKind('pickup')} />
                            <EndpointCard kind="drop" stop={delivery && delivery.id !== pickup?.id ? delivery : null} onOpen={() => setLocationKind('drop')} />
                        </div>
                        {extras.map((stop, index) => (
                            <StopRow
                                key={stop.id}
                                index={index + 1}
                                stop={stop}
                                onEdit={() => {
                                    setStopsFocus(stop.id);
                                    setStopsOpen(true);
                                }}
                            />
                        ))}
                        <div className="mt-4 flex flex-wrap items-center gap-3">
                            <button
                                type="button"
                                className="btn btn-outline-primary h-9 min-w-[136px]"
                                onClick={() => {
                                    setStopsFocus(null);
                                    setStopsOpen(true);
                                }}
                            >
                                + Add Stop
                            </button>
                            <p className="text-[13px] text-white-dark">Add intermediate stops if needed</p>
                        </div>
                    </section>

                    <section className="panel !p-5">
                        <h2 className="text-base font-bold text-[#0e1726] dark:text-white-light">Customer Information</h2>
                        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <AccountFormField
                                id="create-agency"
                                label="Agency Name"
                                error={fieldError('agencyName') ?? undefined}
                                touched={Boolean(touched.agencyName || publishErrors.agencyName)}
                                value={form.agencyName}
                            >
                                <input
                                    id="create-agency"
                                    className="form-input"
                                    value={form.agencyName}
                                    onBlur={() => setTouched((current) => ({ ...current, agencyName: true }))}
                                    onChange={(event) => patch({ agencyName: event.target.value })}
                                />
                            </AccountFormField>
                            <AccountFormField
                                id="create-contact"
                                label="Contact Name"
                                error={fieldError('contactName') ?? undefined}
                                touched={Boolean(touched.contactName || publishErrors.contactName)}
                                value={form.contactName}
                            >
                                <input
                                    id="create-contact"
                                    className="form-input"
                                    value={form.contactName}
                                    onBlur={() => setTouched((current) => ({ ...current, contactName: true }))}
                                    onChange={(event) => patch({ contactName: event.target.value })}
                                />
                            </AccountFormField>
                            <AccountFormField
                                id="create-phone"
                                label="Contact Phone"
                                error={fieldError('contactPhone') ?? undefined}
                                touched={Boolean(touched.contactPhone || publishErrors.contactPhone)}
                                value={form.contactPhone}
                            >
                                <input
                                    id="create-phone"
                                    type="tel"
                                    inputMode="tel"
                                    autoComplete="tel"
                                    className="form-input"
                                    value={form.contactPhone}
                                    onBlur={() => setTouched((current) => ({ ...current, contactPhone: true }))}
                                    onChange={(event) => patch({ contactPhone: formatCreateLoadPhone(event.target.value) })}
                                />
                            </AccountFormField>
                            <AccountFormField
                                id="create-email"
                                label="Contact Email"
                                error={fieldError('contactEmail') ?? undefined}
                                touched={Boolean(touched.contactEmail || publishErrors.contactEmail)}
                                value={form.contactEmail}
                            >
                                <input
                                    id="create-email"
                                    type="email"
                                    autoComplete="email"
                                    className="form-input"
                                    value={form.contactEmail}
                                    onBlur={() => setTouched((current) => ({ ...current, contactEmail: true }))}
                                    onChange={(event) => patch({ contactEmail: event.target.value })}
                                />
                            </AccountFormField>
                        </div>
                    </section>

                    <section className="panel !p-5">
                        <h2 className="text-base font-bold text-[#0e1726] dark:text-white-light">Shipment Details</h2>
                        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <AccountFormField
                                id="create-bill"
                                label="Freight Bill #"
                                error={fieldError('loadNumber') ?? undefined}
                                touched={Boolean(touched.loadNumber || publishErrors.loadNumber)}
                                value={form.loadNumber}
                            >
                                <input
                                    id="create-bill"
                                    className="form-input"
                                    value={form.loadNumber}
                                    onBlur={() => setTouched((current) => ({ ...current, loadNumber: true }))}
                                    onChange={(event) => patch({ loadNumber: event.target.value })}
                                />
                            </AccountFormField>
                            <div>
                                <label htmlFor="create-status" className="mb-1.5 block text-[13px] font-semibold">
                                    Status
                                </label>
                                <select id="create-status" className="form-select" value={form.status} onChange={(event) => patch({ status: event.target.value as CreateLoadFormValue['status'] })}>
                                    {CREATE_LOAD_PUBLISH_STATUSES.map((status) => (
                                        <option key={status} value={status}>
                                            {LOAD_STATUS_LABELS[status]}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label htmlFor="create-equipment" className="mb-1.5 block text-[13px] font-semibold">
                                    Equipment Type
                                </label>
                                <select id="create-equipment" className="form-select" value={form.equipmentType} onChange={(event) => patch({ equipmentType: event.target.value })}>
                                    {CREATE_LOAD_EQUIPMENT_TYPES.map((item) => (
                                        <option key={item} value={item}>
                                            {item}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label htmlFor="create-commodity" className="mb-1.5 block text-[13px] font-semibold">
                                    Commodity
                                </label>
                                <input id="create-commodity" className="form-input" value={form.commodity} onChange={(event) => patch({ commodity: event.target.value })} />
                            </div>
                        </div>
                        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                            <AccountFormField
                                id="create-weight"
                                label="Weight"
                                error={fieldError('weightLbs') ?? undefined}
                                touched={Boolean(touched.weightLbs || publishErrors.weightLbs)}
                                value={form.weightLbs}
                            >
                                <input
                                    id="create-weight"
                                    className="form-input"
                                    inputMode="decimal"
                                    placeholder="38,400 lb"
                                    value={form.weightLbs}
                                    onBlur={() => {
                                        setTouched((current) => ({ ...current, weightLbs: true }));
                                        patch({ weightLbs: formatWeightDisplay(form.weightLbs) });
                                    }}
                                    onChange={(event) => patch({ weightLbs: event.target.value })}
                                />
                            </AccountFormField>
                            <AccountFormField
                                id="create-dispatch-miles"
                                label="Dispatch Miles"
                                error={fieldError('dispatchMiles') ?? undefined}
                                touched={Boolean(touched.dispatchMiles || publishErrors.dispatchMiles)}
                                value={form.dispatchMiles}
                            >
                                <input
                                    id="create-dispatch-miles"
                                    className="form-input"
                                    inputMode="decimal"
                                    placeholder="860 mi"
                                    value={form.dispatchMiles}
                                    onBlur={() => {
                                        setTouched((current) => ({ ...current, dispatchMiles: true }));
                                        patch({ dispatchMiles: formatMilesInput(form.dispatchMiles) });
                                    }}
                                    onChange={(event) => patch({ dispatchMiles: event.target.value })}
                                />
                            </AccountFormField>
                            <AccountFormField
                                id="create-deadhead"
                                label="Deadhead Miles"
                                error={fieldError('deadheadMiles') ?? undefined}
                                touched={Boolean(touched.deadheadMiles || publishErrors.deadheadMiles)}
                                value={form.deadheadMiles}
                            >
                                <input
                                    id="create-deadhead"
                                    className="form-input"
                                    inputMode="decimal"
                                    placeholder="45 mi"
                                    value={form.deadheadMiles}
                                    onBlur={() => {
                                        setTouched((current) => ({ ...current, deadheadMiles: true }));
                                        patch({ deadheadMiles: formatMilesInput(form.deadheadMiles) });
                                    }}
                                    onChange={(event) => patch({ deadheadMiles: event.target.value })}
                                />
                            </AccountFormField>
                            <AccountFormField
                                id="create-rate"
                                label="Rate"
                                error={fieldError('rateDollars') ?? undefined}
                                touched={Boolean(touched.rateDollars || publishErrors.rateDollars)}
                                value={form.rateDollars}
                            >
                                <input
                                    id="create-rate"
                                    className="form-input"
                                    inputMode="decimal"
                                    placeholder="$2,135.00"
                                    value={form.rateDollars}
                                    onBlur={() => {
                                        setTouched((current) => ({ ...current, rateDollars: true }));
                                        patch({ rateDollars: formatRateInput(form.rateDollars) });
                                    }}
                                    onChange={(event) => patch({ rateDollars: event.target.value })}
                                />
                            </AccountFormField>
                        </div>
                        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <div>
                                <label htmlFor="create-ref" className="mb-1.5 block text-[13px] font-semibold">
                                    Reference #
                                </label>
                                <input id="create-ref" className="form-input" value={form.referenceNumber} onChange={(event) => patch({ referenceNumber: event.target.value })} />
                            </div>
                            <div>
                                <label htmlFor="create-po" className="mb-1.5 block text-[13px] font-semibold">
                                    PO #
                                </label>
                                <input id="create-po" className="form-input" value={form.poNumber} onChange={(event) => patch({ poNumber: event.target.value })} />
                            </div>
                            <div>
                                <label htmlFor="create-pu" className="mb-1.5 block text-[13px] font-semibold">
                                    Pickup #
                                </label>
                                <input id="create-pu" className="form-input" value={form.pickupNumber} onChange={(event) => patch({ pickupNumber: event.target.value })} />
                            </div>
                        </div>
                        <div className="mt-4 flex flex-wrap items-center gap-3">
                            <button
                                type="button"
                                role="switch"
                                aria-checked={form.hazmat}
                                onClick={() => patch({ hazmat: !form.hazmat })}
                                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${form.hazmat ? 'bg-primary' : 'bg-[#e0e6ed] dark:bg-[#1b2e4b]'}`}
                            >
                                <span className={`inline-block h-[18px] w-[18px] rounded-full bg-white transition-transform ${form.hazmat ? 'translate-x-[22px]' : 'translate-x-[3px]'}`} />
                            </button>
                            <span className="text-sm font-semibold text-[#0e1726] dark:text-white-light">Hazardous Material (Hazmat)</span>
                            {form.hazmat ? <span className="inline-flex h-5 items-center rounded px-2 text-[11px] font-bold uppercase tracking-wide text-white bg-[#e7515a]">HAZMAT</span> : null}
                        </div>
                    </section>
                </div>

                <div className="flex min-w-0 flex-col gap-4">
                    <section className="panel !p-5">
                        <h2 className="text-base font-bold text-[#0e1726] dark:text-white-light">Dispatch Assignment</h2>
                        <div className="mt-3 flex items-center justify-between">
                            <p className="text-[13px] font-semibold">Route Map</p>
                            <p className="text-[11px] text-white-dark">Static preview</p>
                        </div>
                        <div className="mt-2">
                            <CreateLoadRouteMap form={form} />
                        </div>
                        <label className="mb-1.5 mt-4 block text-[13px] font-semibold" htmlFor="create-driver">
                            Driver
                        </label>
                        <select id="create-driver" className="form-select" value={form.driverName} onChange={(event) => patch({ driverName: event.target.value })}>
                            <option value="">Select driver</option>
                            {options.drivers.map((driver) => (
                                <option key={driver} value={driver}>
                                    {driver}
                                </option>
                            ))}
                            {form.driverName && !options.drivers.includes(form.driverName) ? <option value={form.driverName}>{form.driverName}</option> : null}
                        </select>
                        <label className="mb-1.5 mt-4 block text-[13px] font-semibold" htmlFor="create-truck">
                            Truck #
                        </label>
                        <select id="create-truck" className="form-select" value={form.truckNumber} onChange={(event) => patch({ truckNumber: event.target.value })}>
                            <option value="">Select truck</option>
                            {options.trucks.map((truck) => (
                                <option key={truck} value={truck}>
                                    {truck}
                                </option>
                            ))}
                            {form.truckNumber && !options.trucks.includes(form.truckNumber) ? <option value={form.truckNumber}>{form.truckNumber}</option> : null}
                        </select>
                        <label className="mb-1.5 mt-4 block text-[13px] font-semibold" htmlFor="create-trailer">
                            Trailer #
                        </label>
                        <select id="create-trailer" className="form-select" value={form.trailerNumber} onChange={(event) => patch({ trailerNumber: event.target.value })}>
                            <option value="">Select trailer</option>
                            {options.trailers.map((trailer) => (
                                <option key={trailer} value={trailer}>
                                    {trailer}
                                </option>
                            ))}
                            {form.trailerNumber && !options.trailers.includes(form.trailerNumber) ? <option value={form.trailerNumber}>{form.trailerNumber}</option> : null}
                        </select>
                        <p className="mb-1.5 mt-4 text-[13px] font-semibold">Rate Confirmation</p>
                        <div className="flex min-h-[68px] flex-col items-center justify-center rounded-md border border-dashed border-primary/50 bg-[#f8faff] px-3 py-3 text-center dark:bg-[#0e1726]">
                            <p className="text-[13px] font-semibold text-primary">Attach Rate Confirmation PDF</p>
                            <p className="mt-1 text-xs text-white-dark">Drop the PDF here or click to attach</p>
                        </div>
                    </section>

                    <section className="panel !p-5">
                        <h2 className="text-base font-bold text-[#0e1726] dark:text-white-light">Load Summary</h2>
                        <SummaryRow label="Route" value={summary.route} />
                        <SummaryRow label="Stops" value={summary.stopCountLabel} />
                        <SummaryRow label="Equipment" value={summary.equipment} />
                        <SummaryRow label="Dispatch Miles" value={summary.dispatchMiles} />
                        <SummaryRow label="Deadhead Miles" value={summary.deadheadMiles} />
                        <SummaryRow label="Driver / Truck" value={summary.driverTruck} />
                        <SummaryRow label="Rate" value={summary.rate} />
                        <SummaryRow label="Est. RPM" value={summary.rpm} last />
                        <div className="mt-5 hidden gap-2 lg:flex">
                            <button type="button" className="btn btn-outline-primary h-[38px] flex-1 whitespace-nowrap !px-3" onClick={() => void persistDraft('manual')} disabled={pending != null}>
                                Save Draft
                            </button>
                            <button type="button" className="btn btn-outline-primary h-[38px] whitespace-nowrap !px-3" onClick={cancel}>
                                Cancel
                            </button>
                            <button type="button" className="btn btn-primary h-[38px] whitespace-nowrap !px-4" onClick={() => void publish()} disabled={pending != null}>
                                {pending === 'publish' ? <TevuLoader size="sm" centered={false} label="Creating load" /> : 'Create Load'}
                            </button>
                        </div>
                    </section>
                </div>
            </div>

            <div className="mt-6 flex flex-col gap-3 lg:hidden">
                <button type="button" className="btn btn-primary h-[46px] w-full" onClick={() => void publish()} disabled={pending != null}>
                    {pending === 'publish' ? <TevuLoader size="sm" centered={false} label="Creating load" /> : 'Create Load'}
                </button>
                {saveStatus ? <p className="text-center text-[13px] font-semibold text-success">{saveState === 'saved' ? `✓ ${saveStatus}` : saveStatus}</p> : null}
                <button type="button" className="btn btn-outline-primary h-11 w-full" onClick={() => void persistDraft('manual')} disabled={pending != null}>
                    Save Draft
                </button>
                <button type="button" className="btn btn-outline-primary h-11 w-full" onClick={cancel}>
                    Cancel
                </button>
            </div>
        </div>
    );
}

function EndpointCard({ kind, stop, onOpen }: { kind: CreateStopKind; stop: CreateLoadStop | null; onOpen: () => void }) {
    const pickup = kind === 'pickup';
    const loadType = stop ? loadTypeLabel(stop.loadType) : pickup ? 'Live Load' : 'Live Unload';
    return (
        <button
            type="button"
            onClick={onOpen}
            className={`flex min-h-[118px] min-w-0 flex-col overflow-hidden rounded-md bg-[#f8faff] p-3 text-left sm:min-h-[132px] sm:p-4 dark:bg-[#0e1726] ${
                stop && pickup ? 'border border-primary' : stop ? 'border border-[#e0e6ed] dark:border-[#1b2e4b]' : 'border border-dashed border-[#e0e6ed] dark:border-[#1b2e4b]'
            }`}
        >
            <div className="flex min-w-0 items-center gap-1 sm:gap-2">
                {pickup ? <IconMapPin className="h-4 w-4 shrink-0 text-primary sm:h-5 sm:w-5" /> : <FlagIcon />}
                <span className="shrink-0 text-sm font-semibold text-[#0e1726] dark:text-white-light">{pickup ? 'Pickup' : 'Delivery'}</span>
                <span className="inline-flex h-5 shrink-0 items-center rounded bg-primary-light px-1.5 text-[10px] font-semibold text-primary dark:bg-primary-dark-light dark:text-[#7c93ff] sm:px-2 sm:text-[11px]">
                    {loadType}
                </span>
                <span className="ml-auto hidden shrink-0 text-[13px] font-semibold text-primary lg:inline">Edit</span>
            </div>
            {stop ? (
                <div className="mt-3 min-w-0 flex-1">
                    <p className="break-words text-[13px] font-semibold leading-snug text-[#0e1726] dark:text-white-light">{stop.locationName || stopCityState(stop)}</p>
                    <p className="mt-0.5 break-words text-xs leading-snug text-white-dark">{stop.address || stopCityState(stop)}</p>
                    <p className="mt-0.5 break-words text-xs leading-snug text-white-dark">{formatStopDateTime(stop)}</p>
                </div>
            ) : (
                <div className="mt-4 min-w-0 flex-1 sm:mt-6">
                    <p className="break-words text-[12px] leading-snug text-white-dark sm:text-[13px]">{pickup ? 'Click to add pickup address & date' : 'Click to add delivery address & date'}</p>
                    <p className="mt-2 text-[13px] font-semibold text-primary">{pickup ? '+ Add pickup' : '+ Add delivery'}</p>
                </div>
            )}
            <span className="mt-2 text-[12px] font-semibold text-primary lg:hidden">Edit</span>
        </button>
    );
}

function StopRow({ index, stop, onEdit }: { index: number; stop: CreateLoadStop; onEdit: () => void }) {
    const trailer = stop.loadType === 'drop_hook' ? trailerBadgeLabel(stop.trailerNumber) : null;
    return (
        <div className="relative mt-3 flex min-h-[66px] items-start gap-2 rounded-md border border-[#e0e6ed] bg-white px-3 py-3 sm:items-center sm:gap-3 sm:px-4 dark:border-[#1b2e4b] dark:bg-[#0e1726]">
            <span className="grid h-7 w-7 shrink-0 place-content-center rounded-full bg-[#e2a03f] text-[13px] font-bold text-white">{index}</span>
            <div className="min-w-0 flex-1">
                <div className="flex min-w-0 flex-col gap-0.5 lg:flex-row lg:items-center lg:gap-2">
                    <p className="whitespace-nowrap text-sm font-semibold text-[#0e1726] dark:text-white-light">{stopCityState(stop)}</p>
                    <p className="whitespace-nowrap text-xs text-white-dark">{formatStopDateTime(stop)}</p>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex h-[22px] shrink-0 items-center rounded bg-[#fff9ed] px-2 text-[11px] font-semibold text-[#e2a03f]">{stopKindLabel(stop.kind)}</span>
                    <span className="inline-flex h-[22px] shrink-0 items-center rounded bg-primary-light px-2 text-[11px] font-semibold text-primary dark:bg-primary-dark-light dark:text-[#7c93ff]">
                        {loadTypeLabel(stop.loadType)}
                    </span>
                    {trailer ? (
                        <span className="inline-flex h-[22px] shrink-0 items-center rounded-full bg-primary-light px-2.5 text-[11px] font-semibold text-primary dark:bg-primary-dark-light dark:text-[#7c93ff]">
                            {trailer}
                        </span>
                    ) : null}
                </div>
            </div>
            <button type="button" className="grid h-10 w-10 shrink-0 place-content-center rounded-md text-primary" onClick={onEdit} aria-label="Edit stop">
                <IconEdit className="h-5 w-5" />
            </button>
        </div>
    );
}

function SummaryRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
    return (
        <div className={`flex items-start justify-between gap-3 py-2 text-[13px] ${last ? '' : 'border-b border-[#e0e6ed] dark:border-[#1b2e4b]'}`}>
            <span className="text-white-dark">{label}</span>
            <span className="max-w-[60%] text-right font-semibold text-[#0e1726] dark:text-white-light">{value}</span>
        </div>
    );
}

function FlagIcon() {
    return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" className="h-4 w-4 shrink-0 text-[#e7515a] sm:h-5 sm:w-5" aria-hidden>
            <path d="M5 21V4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M5 4h9.5l-.8 3.2  .8 3.3H5" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
    );
}
