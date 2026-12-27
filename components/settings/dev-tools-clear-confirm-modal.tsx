'use client';

import { TevuLoader } from '@/components/elements/tevu-loader';
import IconX from '@/components/icon/icon-x';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { Fragment } from 'react';

const DevToolsClearConfirmModal = ({
    open,
    pending,
    onClose,
    onConfirm,
}: {
    open: boolean;
    pending: boolean;
    onClose: () => void;
    onConfirm: () => void;
}) => (
    <Transition appear show={open} as={Fragment}>
        <Dialog
            as="div"
            open={open}
            onClose={() => {
                if (!pending) {
                    onClose();
                }
            }}
            className="relative z-[999]"
        >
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
                            <button
                                type="button"
                                onClick={onClose}
                                disabled={pending}
                                className="absolute top-4 text-gray-400 outline-none hover:text-gray-800 disabled:opacity-40 ltr:right-4 rtl:left-4 dark:hover:text-gray-600"
                                aria-label="Close"
                            >
                                <IconX />
                            </button>
                            <DialogTitle className="bg-[#fbfbfb] py-3 text-lg font-medium ltr:pl-5 ltr:pr-[50px] rtl:pl-[50px] rtl:pr-5 dark:bg-[#121c2c]">Clear demo data</DialogTitle>
                            <div className="p-5">
                                <p className="text-base">Remove every seeded demo record for this company? Your real loads, fuel, and contacts stay untouched.</p>
                                <div className="mt-8 flex items-center justify-end gap-3">
                                    <button type="button" className="btn btn-outline-danger" disabled={pending} onClick={onClose}>
                                        Cancel
                                    </button>
                                    <button type="button" className="btn btn-danger inline-flex min-w-[7rem] items-center justify-center gap-2" disabled={pending} onClick={onConfirm}>
                                        {pending ? <TevuLoader size="sm" centered={false} label="Clearing" /> : null}
                                        <span>{pending ? 'Clearing' : 'Clear demo data'}</span>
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

export default DevToolsClearConfirmModal;