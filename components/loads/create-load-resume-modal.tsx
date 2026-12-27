'use client';

import { TevuLoader } from '@/components/elements/tevu-loader';
import type { CreateLoadDraftSummary } from '@/lib/loads/create-form';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { Fragment } from 'react';

export function CreateLoadResumeModal({
    open,
    drafts,
    pending,
    onResume,
    onFresh,
    onDiscard,
}: {
    open: boolean;
    drafts: CreateLoadDraftSummary[];
    pending: boolean;
    onResume: (id: string) => void;
    onFresh: () => void;
    onDiscard: (id: string) => void;
}) {
    const latest = drafts[0];
    return (
        <Transition appear show={open} as={Fragment}>
            <Dialog as="div" open={open} onClose={() => undefined} className="relative z-[999]">
                <TransitionChild as={Fragment} enter="ease-out duration-200" enterFrom="opacity-0" enterTo="opacity-100" leave="ease-in duration-150" leaveFrom="opacity-100" leaveTo="opacity-0">
                    <div className="fixed inset-0 bg-[black]/60" />
                </TransitionChild>
                <div className="fixed inset-0 overflow-y-auto">
                    <div className="flex min-h-full items-center justify-center px-[10px] py-6 sm:px-4">
                        <DialogPanel className="panel w-full max-w-lg overflow-hidden rounded-lg p-0">
                            <div className="px-5 py-4">
                                <DialogTitle className="text-lg font-bold text-[#0e1726] dark:text-white-light">Resume unfinished load?</DialogTitle>
                                <p className="mt-2 text-sm text-white-dark">You have an unfinished load saved. Resume it, start a new one, or discard the draft.</p>
                            </div>
                            <ul className="max-h-56 overflow-y-auto border-y border-[#e0e6ed] dark:border-[#1b2e4b]">
                                {drafts.map((draft) => (
                                    <li key={draft.id} className="flex items-center justify-between gap-3 px-5 py-3">
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-semibold text-[#0e1726] dark:text-white-light">{draft.loadNumber || 'Untitled draft'}</p>
                                            <p className="truncate text-xs text-white-dark">{[draft.agencyName, draft.origin].filter(Boolean).join(' · ') || 'No details yet'}</p>
                                        </div>
                                        <div className="flex shrink-0 gap-2">
                                            <button type="button" className="btn btn-outline-danger btn-sm" disabled={pending} onClick={() => onDiscard(draft.id)}>
                                                Discard
                                            </button>
                                            <button type="button" className="btn btn-outline-primary btn-sm" disabled={pending} onClick={() => onResume(draft.id)}>
                                                Resume
                                            </button>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                            <div className="flex flex-col-reverse gap-2 px-5 py-4 sm:flex-row sm:justify-end">
                                <button type="button" className="btn btn-outline-primary h-[38px]" disabled={pending} onClick={onFresh}>
                                    Start fresh
                                </button>
                                {latest ? (
                                    <button type="button" className="btn btn-primary h-[38px]" disabled={pending} onClick={() => onResume(latest.id)}>
                                        {pending ? <TevuLoader size="sm" centered={false} label="Opening draft" /> : 'Resume latest'}
                                    </button>
                                ) : null}
                            </div>
                        </DialogPanel>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
}
