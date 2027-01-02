'use client';

import { AccountFormField } from '@/components/forms/account-form-field';
import { TevuLoader } from '@/components/elements/tevu-loader';
import IconX from '@/components/icon/icon-x';
import { CONTACT_TYPES, CONTACT_TYPE_LABELS, EMPTY_CONTACT_DRAFT, validateContactDraft, type ContactDraft, type ContactFieldErrors, type ContactWrite } from '@/lib/contacts/schema';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { Fragment, useState, type FormEvent } from 'react';

export function ContactFormModal({
    open,
    mode,
    initial = EMPTY_CONTACT_DRAFT,
    pending,
    onClose,
    onSubmit,
    onDelete,
}: {
    open: boolean;
    mode: 'add' | 'edit';
    initial?: ContactDraft;
    pending: boolean;
    onClose: () => void;
    onSubmit: (input: ContactWrite) => Promise<{ error: string; fields?: ContactFieldErrors } | null>;
    onDelete?: () => void;
}) {
    const [draft, setDraft] = useState<ContactDraft>(initial);
    const [errors, setErrors] = useState<ContactFieldErrors>({});
    const [touched, setTouched] = useState(false);
    const [banner, setBanner] = useState<string | null>(null);
    const title = mode === 'edit' ? 'Edit Contact' : 'Add Contact';

    const update = (field: keyof ContactDraft, value: string) => {
        setDraft((current) => ({ ...current, [field]: value }));
    };

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        setTouched(true);
        const parsed = validateContactDraft(draft);
        if (!parsed.ok) {
            setErrors(parsed.fields);
            setBanner(parsed.error);
            return;
        }
        setErrors({});
        setBanner(null);
        const result = await onSubmit(parsed.data);
        if (result?.error) {
            setErrors(result.fields ?? {});
            setBanner(result.error);
        }
    };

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
                                <DialogTitle className="bg-[#fbfbfb] py-3 text-lg font-medium ltr:pl-5 ltr:pr-[50px] rtl:pl-[50px] rtl:pr-5 dark:bg-[#121c2c]">{title}</DialogTitle>
                                <form className="max-h-[calc(100vh-8rem)] space-y-5 overflow-y-auto p-5" onSubmit={(event) => void submit(event)}>
                                    {banner ? <p className="text-sm text-danger">{banner}</p> : null}
                                    <AccountFormField id="name" label="Name" error={errors.fullName} touched={touched} value={draft.fullName}>
                                        <input id="name" type="text" className="form-input" placeholder="Enter Name" value={draft.fullName} onChange={(event) => update('fullName', event.target.value)} aria-invalid={Boolean(touched && errors.fullName)} />
                                    </AccountFormField>
                                    <AccountFormField id="company" label="Company" optional error={errors.company} touched={touched} value={draft.company}>
                                        <input id="company" type="text" className="form-input" placeholder="Enter Company" value={draft.company} onChange={(event) => update('company', event.target.value)} />
                                    </AccountFormField>
                                    <AccountFormField id="role" label="Role / Occupation" optional error={errors.role} touched={touched} value={draft.role}>
                                        <input id="role" type="text" className="form-input" placeholder="Enter Occupation" value={draft.role} onChange={(event) => update('role', event.target.value)} />
                                    </AccountFormField>
                                    <AccountFormField id="contactType" label="Contact Type" optional error={errors.contactType} touched={touched} value={draft.contactType}>
                                        <select id="contactType" className="form-select" value={draft.contactType} onChange={(event) => update('contactType', event.target.value)}>
                                            <option value="">Select type</option>
                                            {CONTACT_TYPES.map((type) => (
                                                <option key={type} value={type}>
                                                    {CONTACT_TYPE_LABELS[type]}
                                                </option>
                                            ))}
                                        </select>
                                    </AccountFormField>
                                    <AccountFormField id="email" label="Email" optional error={errors.email} touched={touched} value={draft.email}>
                                        <input id="email" type="email" className="form-input" placeholder="Enter Email" value={draft.email} onChange={(event) => update('email', event.target.value)} aria-invalid={Boolean(touched && errors.email)} />
                                    </AccountFormField>
                                    <AccountFormField id="phone" label="Phone Number" optional error={errors.phone} touched={touched} value={draft.phone}>
                                        <input id="phone" type="text" className="form-input" placeholder="Enter Phone Number" value={draft.phone} onChange={(event) => update('phone', event.target.value)} />
                                    </AccountFormField>
                                    <AccountFormField id="address" label="Street Address" optional error={errors.streetAddress} touched={touched} value={draft.streetAddress}>
                                        <textarea id="address" className="form-textarea min-h-[130px]" placeholder="Enter Address" value={draft.streetAddress} onChange={(event) => update('streetAddress', event.target.value)} />
                                    </AccountFormField>
                                    <AccountFormField id="location" label="Location" optional error={errors.location} touched={touched} value={draft.location}>
                                        <input id="location" type="text" className="form-input" placeholder="City, State" value={draft.location} onChange={(event) => update('location', event.target.value)} />
                                    </AccountFormField>
                                    <AccountFormField id="customerSince" label="Customer Since" optional error={errors.customerSince} touched={touched} value={draft.customerSince}>
                                        <input id="customerSince" type="date" className="form-input" value={draft.customerSince} onChange={(event) => update('customerSince', event.target.value)} />
                                    </AccountFormField>
                                    <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                                        {mode === 'edit' && onDelete ? (
                                            <button type="button" className="btn btn-outline-danger ltr:mr-auto rtl:ml-auto" disabled={pending} onClick={onDelete}>
                                                Delete
                                            </button>
                                        ) : null}
                                        <button type="button" className="btn btn-outline-danger" disabled={pending} onClick={onClose}>
                                            Cancel
                                        </button>
                                        <button type="submit" className="btn btn-primary inline-flex min-w-[5.5rem] items-center justify-center gap-2" disabled={pending}>
                                            {pending ? <TevuLoader size="sm" centered={false} label={mode === 'edit' ? 'Updating contact' : 'Adding contact'} /> : null}
                                            <span>{mode === 'edit' ? 'Update' : 'Add'}</span>
                                        </button>
                                    </div>
                                </form>
                            </DialogPanel>
                        </TransitionChild>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
}
