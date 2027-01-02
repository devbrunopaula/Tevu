'use client';

import IconX from '@/components/icon/icon-x';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { Fragment, type ReactNode } from 'react';

export function BillingModal({
    open,
    title,
    subtitle,
    onClose,
    children,
    wide = false,
}: {
    open: boolean;
    title: string;
    subtitle?: string;
    onClose: () => void;
    children: ReactNode;
    wide?: boolean;
}) {
    return (
        <Transition appear show={open} as={Fragment}>
            <Dialog as="div" className="relative z-[60]" onClose={onClose}>
                <TransitionChild as={Fragment} enter="ease-out duration-200" enterFrom="opacity-0" enterTo="opacity-100" leave="ease-in duration-150" leaveFrom="opacity-100" leaveTo="opacity-0">
                    <div className="fixed inset-0 bg-black/50" />
                </TransitionChild>
                <div className="fixed inset-0 overflow-y-auto">
                    <div className="flex min-h-full items-end justify-center p-0 sm:items-center sm:p-4">
                        <TransitionChild
                            as={Fragment}
                            enter="ease-out duration-200"
                            enterFrom="opacity-0 translate-y-4 sm:translate-y-0 sm:scale-95"
                            enterTo="opacity-100 translate-y-0 sm:scale-100"
                            leave="ease-in duration-150"
                            leaveFrom="opacity-100 translate-y-0 sm:scale-100"
                            leaveTo="opacity-0 translate-y-4 sm:translate-y-0 sm:scale-95"
                        >
                            <DialogPanel className={`w-full rounded-t-xl bg-white p-5 shadow-xl dark:bg-[#0e1726] sm:rounded-xl ${wide ? 'sm:max-w-4xl' : 'sm:max-w-lg'}`}>
                                <div className="mb-4 flex items-start justify-between gap-3">
                                    <div>
                                        <DialogTitle className="text-lg font-bold text-[#001c56] dark:text-white">{title}</DialogTitle>
                                        {subtitle ? <p className="mt-1 text-[13px] text-[#515365] dark:text-white-dark">{subtitle}</p> : null}
                                    </div>
                                    <button type="button" className="rounded p-1 text-[#888ea8] hover:text-black" onClick={onClose} aria-label="Close">
                                        <IconX className="h-5 w-5" />
                                    </button>
                                </div>
                                {children}
                            </DialogPanel>
                        </TransitionChild>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
}
