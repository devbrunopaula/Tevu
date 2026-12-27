'use client';

import { CreateLoadDateField } from '@/components/loads/create-load-date-field';
import { CreateLoadSegmented } from '@/components/loads/create-load-segmented';
import IconX from '@/components/icon/icon-x';
import {
    loadTypesForKind,
    newCreateLoadStop,
    type CreateLoadStop,
    type CreateLoadType,
    type CreateStopKind,
} from '@/lib/loads/create-form';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { Fragment, useEffect, useState } from 'react';

export function CreateLoadStopsModal({
    open,
    stops,
    focusId,
    onClose,
    onSave,
}: {
    open: boolean;
    stops: CreateLoadStop[];
    focusId?: string | null;
    onClose: () => void;
    onSave: (stops: CreateLoadStop[]) => void;
}) {
    return (
        <Transition appear show={open} as={Fragment}>
            <Dialog as="div" open={open} onClose={onClose} className="relative z-[999]">
                <TransitionChild as={Fragment} enter="ease-out duration-200" enterFrom="opacity-0" enterTo="opacity-100" leave="ease-in duration-150" leaveFrom="opacity-100" leaveTo="opacity-0">
                    <div className="fixed inset-0 bg-[black]/60" />
                </TransitionChild>
                <div className="fixed inset-0 overflow-y-auto">
                    <div className="flex min-h-full items-end justify-center px-[10px] py-4 sm:items-center sm:px-4">
                        <TransitionChild
                            as={Fragment}
                            enter="ease-out duration-200"
                            enterFrom="opacity-0 translate-y-4 sm:scale-95 sm:translate-y-0"
                            enterTo="opacity-100 translate-y-0 sm:scale-100"
                            leave="ease-in duration-150"
                            leaveFrom="opacity-100"
                            leaveTo="opacity-0"
                        >
                            <DialogPanel className="flex max-h-[min(874px,calc(100dvh-24px))] w-full max-w-[520px] flex-col overflow-hidden rounded-lg bg-white shadow-[0px_8px_24px_0px_#0d17261f] dark:bg-[#0e1726]">
                                <CreateLoadStopsPanel open={open} stops={stops} focusId={focusId} onClose={onClose} onSave={onSave} titleAs={DialogTitle} />
                            </DialogPanel>
                        </TransitionChild>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
}

export function CreateLoadStopsPanel({
    open = true,
    stops,
    focusId,
    onClose,
    onSave,
    titleAs: Title = 'h2',
}: {
    open?: boolean;
    stops: CreateLoadStop[];
    focusId?: string | null;
    onClose: () => void;
    onSave: (stops: CreateLoadStop[]) => void;
    titleAs?: 'h2' | typeof DialogTitle;
}) {
    const initialStops = stops.length > 0 ? stops : [newCreateLoadStop('drop')];
    const initialActive = focusId ? Math.max(0, initialStops.findIndex((stop) => stop.id === focusId)) : 0;
    const [drafts, setDrafts] = useState<CreateLoadStop[]>(initialStops);
    const [active, setActive] = useState(initialActive);

    useEffect(() => {
        if (!open) {
            return;
        }
        const next = stops.length > 0 ? stops : [newCreateLoadStop('drop')];
        setDrafts(next);
        const index = focusId ? next.findIndex((stop) => stop.id === focusId) : 0;
        setActive(index >= 0 ? index : 0);
    }, [open, stops, focusId]);

    const stop = drafts[active] ?? drafts[0];

    const patch = (partial: Partial<CreateLoadStop>) => {
        setDrafts((current) => current.map((item, index) => (index === active ? { ...item, ...partial } : item)));
    };

    const setKind = (kind: CreateStopKind) => {
        const allowed = loadTypesForKind(kind).map((item) => item.id);
        const loadType = stop && allowed.includes(stop.loadType) ? stop.loadType : allowed[0];
        patch({ kind, loadType });
    };

    const addStop = () => {
        const next = newCreateLoadStop('drop');
        setDrafts((current) => [...current, next]);
        setActive(drafts.length);
    };

    return (
        <>
            <div className="flex h-[60px] shrink-0 items-center justify-between px-6">
                <Title className="text-lg font-bold text-[#0e1726] dark:text-white-light">Stops</Title>
                <button type="button" className="text-[#888ea8]" onClick={onClose} aria-label="Close">
                    <IconX className="h-5 w-5" />
                </button>
            </div>
            <div className="flex shrink-0 items-center gap-4 overflow-x-auto border-b border-[#e0e6ed] px-6 dark:border-[#1b2e4b]">
                {drafts.map((item, index) => (
                    <button
                        key={item.id}
                        type="button"
                        onClick={() => setActive(index)}
                        className={`relative shrink-0 pb-2.5 pt-3 text-sm font-semibold ${index === active ? 'text-primary' : 'text-white-dark'}`}
                    >
                        Stop {index + 1}
                        {index === active ? <span className="absolute inset-x-0 -bottom-px h-[3px] rounded-full bg-primary" /> : null}
                    </button>
                ))}
                <button type="button" className="mb-2 inline-flex h-[30px] shrink-0 items-center rounded-md border border-primary px-3 text-[13px] font-semibold text-primary" onClick={addStop}>
                    + Add Stop
                </button>
            </div>
            {stop ? (
                <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
                    <div className="rounded-md border border-[#e0e6ed] bg-[#f8faff] p-4 dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                        <CreateLoadSegmented
                            label="Type"
                            value={stop.kind}
                            options={[
                                { id: 'pickup', label: 'Pickup' },
                                { id: 'drop', label: 'Drop' },
                            ]}
                            onChange={setKind}
                        />
                        <div className="mt-4">
                            <CreateLoadSegmented
                                label="Load Type"
                                value={stop.loadType}
                                options={loadTypesForKind(stop.kind)}
                                onChange={(loadType: CreateLoadType) => patch({ loadType })}
                                hint="Pickup stops show Live Load / Drop & Hook."
                            />
                        </div>
                        {stop.loadType === 'drop_hook' ? (
                            <div className="mt-4">
                                <label className="mb-1.5 block text-[13px] font-semibold text-[#0e1726] dark:text-white-light" htmlFor="stop-trailer">
                                    Trailer #
                                </label>
                                <input id="stop-trailer" className="form-input max-w-[210px]" value={stop.trailerNumber} onChange={(event) => patch({ trailerNumber: event.target.value })} />
                                <p className="mt-1.5 text-xs text-white-dark">Shown when Drop & Hook is selected.</p>
                            </div>
                        ) : null}
                        <div className="mt-4">
                            <label className="mb-1.5 block text-[13px] font-semibold text-[#0e1726] dark:text-white-light" htmlFor="stop-location">
                                {stop.kind === 'pickup' ? 'Shipper' : 'Consignee'}
                            </label>
                            <input id="stop-location" className="form-input" value={stop.locationName} onChange={(event) => patch({ locationName: event.target.value })} />
                        </div>
                        <div className="mt-4">
                            <label className="mb-1.5 block text-[13px] font-semibold text-[#0e1726] dark:text-white-light" htmlFor="stop-address">
                                Address
                            </label>
                            <input id="stop-address" className="form-input" value={stop.address} onChange={(event) => patch({ address: event.target.value })} />
                        </div>
                        <div className="mt-4 grid grid-cols-2 gap-3">
                            <div>
                                <label className="mb-1.5 block text-[13px] font-semibold text-[#0e1726] dark:text-white-light" htmlFor="stop-date">
                                    Date
                                </label>
                                <CreateLoadDateField id="stop-date" value={stop.date} onChange={(date) => patch({ date })} />
                            </div>
                            <div>
                                <label className="mb-1.5 block text-[13px] font-semibold text-[#0e1726] dark:text-white-light" htmlFor="stop-time">
                                    Time
                                </label>
                                <input id="stop-time" className="form-input" placeholder="15:00 – 17:00" value={stop.timeWindow} onChange={(event) => patch({ timeWindow: event.target.value })} />
                            </div>
                        </div>
                        {stop.kind === 'drop' ? (
                            <div className="mt-4">
                                <label className="mb-1.5 block text-[13px] font-semibold text-[#0e1726] dark:text-white-light" htmlFor="stop-delivery-number">
                                    Delivery # (Appointment)
                                </label>
                                <input id="stop-delivery-number" className="form-input max-w-[210px]" value={stop.appointmentNumber} onChange={(event) => patch({ appointmentNumber: event.target.value })} />
                            </div>
                        ) : null}
                        <div className="mt-4">
                            <label className="mb-1.5 block text-[13px] font-semibold text-[#0e1726] dark:text-white-light" htmlFor="stop-notes">
                                Notes
                            </label>
                            <textarea id="stop-notes" className="form-textarea min-h-[56px]" value={stop.notes} onChange={(event) => patch({ notes: event.target.value })} />
                        </div>
                    </div>
                </div>
            ) : null}
            <div className="flex shrink-0 justify-end gap-3 border-t border-[#e0e6ed] px-6 py-4 dark:border-[#1b2e4b]">
                <button type="button" className="btn btn-outline-primary h-[38px] min-w-[100px]" onClick={onClose}>
                    Cancel
                </button>
                <button
                    type="button"
                    className="btn btn-primary h-[38px] min-w-[108px]"
                    onClick={() => {
                        onSave(drafts);
                        onClose();
                    }}
                >
                    Save
                </button>
            </div>
        </>
    );
}
