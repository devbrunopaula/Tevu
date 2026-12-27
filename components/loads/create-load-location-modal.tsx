'use client';

import { CreateLoadDateField } from '@/components/loads/create-load-date-field';
import { CreateLoadSegmented } from '@/components/loads/create-load-segmented';
import IconX from '@/components/icon/icon-x';
import { loadTypesForKind, newCreateLoadStop, type CreateLoadStop, type CreateLoadType, type CreateStopKind } from '@/lib/loads/create-form';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { Fragment, useEffect, useState } from 'react';

export function CreateLoadLocationModal({
    open,
    kind,
    stop,
    onClose,
    onSave,
}: {
    open: boolean;
    kind: CreateStopKind;
    stop: CreateLoadStop | null;
    onClose: () => void;
    onSave: (stop: CreateLoadStop) => void;
}) {
    const [draft, setDraft] = useState<CreateLoadStop>(stop ?? newCreateLoadStop(kind));

    useEffect(() => {
        if (!open) {
            return;
        }
        setDraft(stop ? { ...stop, kind } : { ...newCreateLoadStop(kind), kind });
    }, [open, stop, kind]);

    const pickup = kind === 'pickup';
    const title = pickup ? 'Pickup Location' : 'Delivery Location';
    const saveLabel = pickup ? 'Save Location' : 'Save Delivery';
    const patch = (partial: Partial<CreateLoadStop>) => setDraft((current) => ({ ...current, ...partial }));

    return (
        <Transition appear show={open} as={Fragment}>
            <Dialog as="div" open={open} onClose={onClose} className="relative z-[999]">
                <TransitionChild as={Fragment} enter="ease-out duration-200" enterFrom="opacity-0" enterTo="opacity-100" leave="ease-in duration-150" leaveFrom="opacity-100" leaveTo="opacity-0">
                    <div className="fixed inset-0 bg-[black]/60" />
                </TransitionChild>
                <div className="fixed inset-0 overflow-y-auto">
                    <div className="flex min-h-full items-end justify-center px-[10px] py-4 sm:items-center sm:px-4">
                        <TransitionChild as={Fragment} enter="ease-out duration-200" enterFrom="opacity-0 sm:scale-95" enterTo="opacity-100 sm:scale-100" leave="ease-in duration-150" leaveFrom="opacity-100" leaveTo="opacity-0">
                            <DialogPanel className="w-full max-w-[520px] overflow-hidden rounded-lg bg-white shadow-[0px_8px_24px_0px_#0d17261f] dark:bg-[#0e1726]">
                                <div className="flex h-[60px] items-center justify-between px-6">
                                    <DialogTitle className="text-lg font-bold text-[#0e1726] dark:text-white-light">{title}</DialogTitle>
                                    <button type="button" className="text-[#888ea8]" onClick={onClose} aria-label="Close">
                                        <IconX className="h-5 w-5" />
                                    </button>
                                </div>
                                <div className="border-t border-[#e0e6ed] px-6 py-5 dark:border-[#1b2e4b]">
                                    <label className="mb-1.5 block text-[13px] font-semibold" htmlFor="loc-name">
                                        {pickup ? 'Shipper' : 'Consignee'}
                                    </label>
                                    <input id="loc-name" className="form-input" value={draft.locationName} onChange={(event) => patch({ locationName: event.target.value })} />
                                    <label className="mb-1.5 mt-4 block text-[13px] font-semibold" htmlFor="loc-street">
                                        Street Address
                                    </label>
                                    <input id="loc-street" className="form-input" value={draft.address} onChange={(event) => patch({ address: event.target.value })} />
                                    <div className="mt-4 grid grid-cols-3 gap-3">
                                        <div className="col-span-1">
                                            <label className="mb-1.5 block text-[13px] font-semibold" htmlFor="loc-city">
                                                City
                                            </label>
                                            <input id="loc-city" className="form-input" value={draft.city} onChange={(event) => patch({ city: event.target.value })} />
                                        </div>
                                        <div>
                                            <label className="mb-1.5 block text-[13px] font-semibold" htmlFor="loc-state">
                                                State
                                            </label>
                                            <input id="loc-state" className="form-input uppercase" maxLength={2} value={draft.state} onChange={(event) => patch({ state: event.target.value.toUpperCase() })} />
                                        </div>
                                        <div>
                                            <label className="mb-1.5 block text-[13px] font-semibold" htmlFor="loc-zip">
                                                ZIP
                                            </label>
                                            <input id="loc-zip" className="form-input" value={draft.zip} onChange={(event) => patch({ zip: event.target.value })} />
                                        </div>
                                    </div>
                                    <div className="mt-4 grid grid-cols-2 gap-3">
                                        <div>
                                            <label className="mb-1.5 block text-[13px] font-semibold" htmlFor="loc-date">
                                                Date
                                            </label>
                                            <CreateLoadDateField id="loc-date" value={draft.date} onChange={(date) => patch({ date })} />
                                        </div>
                                        <div>
                                            <label className="mb-1.5 block text-[13px] font-semibold" htmlFor="loc-time">
                                                Time Window
                                            </label>
                                            <input id="loc-time" className="form-input" placeholder="08:00 – 12:00" value={draft.timeWindow} onChange={(event) => patch({ timeWindow: event.target.value })} />
                                        </div>
                                    </div>
                                    {!pickup ? (
                                        <div className="mt-4 grid grid-cols-2 gap-3">
                                            <div>
                                                <label className="mb-1.5 block text-[13px] font-semibold" htmlFor="loc-delivery">
                                                    Delivery # (Appointment)
                                                </label>
                                                <input id="loc-delivery" className="form-input" value={draft.appointmentNumber} onChange={(event) => patch({ appointmentNumber: event.target.value })} />
                                            </div>
                                            {draft.loadType === 'drop_hook' ? (
                                                <div>
                                                    <label className="mb-1.5 block text-[13px] font-semibold" htmlFor="loc-trailer">
                                                        Trailer #
                                                    </label>
                                                    <input id="loc-trailer" className="form-input" value={draft.trailerNumber} onChange={(event) => patch({ trailerNumber: event.target.value })} />
                                                </div>
                                            ) : null}
                                        </div>
                                    ) : null}
                                    <label className="mb-1.5 mt-4 block text-[13px] font-semibold" htmlFor="loc-notes">
                                        Notes
                                    </label>
                                    <textarea id="loc-notes" className="form-textarea min-h-[56px]" value={draft.notes} onChange={(event) => patch({ notes: event.target.value })} />
                                    <div className="mt-4">
                                        <CreateLoadSegmented
                                            label="Load Type"
                                            value={draft.loadType}
                                            options={loadTypesForKind(kind)}
                                            onChange={(loadType: CreateLoadType) => patch({ loadType })}
                                            hint={pickup ? 'Pickup stops show Live Load / Drop & Hook.' : undefined}
                                        />
                                    </div>
                                </div>
                                <div className="flex justify-end gap-3 border-t border-[#e0e6ed] px-6 py-4 dark:border-[#1b2e4b]">
                                    <button type="button" className="btn btn-outline-primary h-[38px] min-w-[100px]" onClick={onClose}>
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        className="btn btn-primary h-[38px]"
                                        onClick={() => {
                                            onSave({ ...draft, kind });
                                            onClose();
                                        }}
                                    >
                                        {saveLabel}
                                    </button>
                                </div>
                            </DialogPanel>
                        </TransitionChild>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
}
