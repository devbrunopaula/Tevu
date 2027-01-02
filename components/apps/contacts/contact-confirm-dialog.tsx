'use client';

import { TevuLoader } from '@/components/elements/tevu-loader';
import { deleteContactBody, deleteContactLinkedLoadsLine } from '@/lib/contacts/delete-copy';
import IconX from '@/components/icon/icon-x';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { Fragment } from 'react';

export function ContactConfirmDialog({
    open,
    contactName,
    linkedLoadCount,
    pending,
    onClose,
    onConfirm,
}: {
    open: boolean;
    contactName: string;
    linkedLoadCount: number;
    pending: boolean;
    onClose: () => void;
    onConfirm: () => void;
}) {
    const linkedLine = deleteContactLinkedLoadsLine(linkedLoadCount);
    return (
        <Transition appear show={open} as={Fragment}>
            <Dialog as="div" open={open} onClose={() => (pending ? undefined : onClose())} className="relative z-[999]">
                <TransitionChild as={Fragment} enter="ease-out duration-300" enterFrom="opacity-0" enterTo="opacity-100" leave="ease-in duration-200" leaveFrom="opacity-100" leaveTo="opacity-0">
                    <div className="fixed inset-0 bg-[black]/60" />
                </TransitionChild>
                <div className="fixed inset-0 overflow-y-auto">
                    <div className="flex min-h-full items-center justify-center px-4 py-8">
                        <TransitionChild
                            as={Fragment}
                            enter="ease-out duration-300"
                            enterFrom="opacity-0 scale-95"
                            enterTo="opacity-100 scale-100"
                            leave="ease-in duration-200"
                            leaveFrom="opacity-100 scale-100"
                            leaveTo="opacity-0 scale-95"
                        >
                            <DialogPanel className="panel w-full max-w-lg overflow-hidden rounded-lg border-0 p-0 text-black dark:text-white-dark">
                                <button type="button" onClick={onClose} disabled={pending} className="absolute top-4 text-gray-400 outline-none hover:text-gray-800 disabled:opacity-40 ltr:right-4 rtl:left-4 dark:hover:text-gray-600" aria-label="Close">
                                    <IconX />
                                </button>
                                <DialogTitle className="bg-[#fbfbfb] py-3 text-lg font-medium ltr:pl-5 ltr:pr-[50px] rtl:pl-[50px] rtl:pr-5 dark:bg-[#121c2c]">Delete contact?</DialogTitle>
                                <div className="p-5">
                                    <p className="text-base">{deleteContactBody(contactName)}</p>
                                    {linkedLine ? <p className="mt-3 text-base text-white-dark">{linkedLine}</p> : null}
                                    <div className="mt-8 flex items-center justify-end gap-3">
                                        <button type="button" className="btn btn-outline-primary" disabled={pending} autoFocus onClick={onClose}>
                                            Cancel
                                        </button>
                                        <button type="button" className="btn btn-danger inline-flex min-w-[9rem] items-center justify-center gap-2" disabled={pending} onClick={onConfirm}>
                                            {pending ? <TevuLoader size="sm" centered={false} label="Deleting contact" /> : null}
                                            <span>{pending ? 'Deleting' : 'Delete permanently'}</span>
                                        </button>
                                    </div>
                                </div>
                            </DialogPanel>
                        </TransitionChild>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
}