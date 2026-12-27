'use client';

import TruckShareNudge from '@/components/dashboard/truck-share-nudge';
import IconX from '@/components/icon/icon-x';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { Fragment } from 'react';

const TruckShareGateModal = ({ open, tenantId, onClose, onCompleted }: { open: boolean; tenantId: string; onClose: () => void; onCompleted: () => void }) => (
    <Transition appear show={open} as={Fragment}>
        <Dialog as="div" open={open} onClose={onClose} className="relative z-[999]">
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
                        <DialogPanel className="panel w-full max-w-xl p-0">
                            <button type="button" onClick={onClose} className="absolute top-4 text-gray-400 ltr:right-4" aria-label="Close">
                                <IconX />
                            </button>
                            <DialogTitle className="border-b border-[#ebedf2] px-5 py-3 text-lg font-bold">Complete truck & share setup</DialogTitle>
                            <GateBody tenantId={tenantId} onCompleted={onCompleted} />
                        </DialogPanel>
                    </TransitionChild>
                </div>
            </div>
        </Dialog>
    </Transition>
);

function GateBody({ tenantId, onCompleted }: { tenantId: string; onCompleted: () => void }) {
    return (
        <div className="p-5">
            <p className="mb-4 text-sm text-white-dark">Before moving to paid billing, add your equipment type and revenue share split.</p>
            <TruckShareNudge tenantId={tenantId} onCompleted={onCompleted} />
        </div>
    );
}

export default TruckShareGateModal;