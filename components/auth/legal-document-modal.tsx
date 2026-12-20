'use client';

import IconX from '@/components/icon/icon-x';
import { useTranslation } from '@/components/i18n/use-translation';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { Fragment } from 'react';

export type LegalDocument = 'terms' | 'privacy';

type LegalDocumentModalProps = {
    document: LegalDocument | null;
    onClose: () => void;
};

const LegalDocumentModal = ({ document, onClose }: LegalDocumentModalProps) => {
    const { t } = useTranslation();
    const open = document !== null;
    const title = document === 'privacy' ? t('legal_privacy_title') : t('legal_terms_title');
    const body = document === 'privacy' ? t('legal_privacy_body') : t('legal_terms_body');

    return (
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
                            <DialogPanel className="panel w-full max-w-lg overflow-hidden rounded-lg border-0 p-0 text-black dark:text-white-dark">
                                <button type="button" onClick={onClose} className="absolute top-4 text-gray-400 outline-none hover:text-gray-800 ltr:right-4 rtl:left-4 dark:hover:text-gray-600" aria-label={t('close')}>
                                    <IconX />
                                </button>
                                <DialogTitle className="bg-[#fbfbfb] py-3 text-lg font-medium ltr:pl-5 ltr:pr-[50px] rtl:pl-[50px] rtl:pr-5 dark:bg-[#121c2c]">{title}</DialogTitle>
                                <div className="max-h-[min(60vh,28rem)] overflow-y-auto p-5 text-sm leading-relaxed text-white-dark">{body}</div>
                                <div className="flex justify-end border-t border-[#ebedf2] p-4 dark:border-[#1b2e4b]">
                                    <button type="button" className="btn btn-primary" onClick={onClose}>
                                        {t('close')}
                                    </button>
                                </div>
                            </DialogPanel>
                        </TransitionChild>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
};

export default LegalDocumentModal;