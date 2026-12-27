'use client';

import { ContactConfirmDialog } from '@/components/apps/contacts/contact-confirm-dialog';
import { ContactFormModal } from '@/components/apps/contacts/contact-form-modal';
import Link from 'next/link';
import IconLayoutGrid from '@/components/icon/icon-layout-grid';
import IconListCheck from '@/components/icon/icon-list-check';
import IconSearch from '@/components/icon/icon-search';
import IconUserPlus from '@/components/icon/icon-user-plus';
import { companyRoleLine, contactInitials, draftFromContact, filterContacts, type ContactFieldErrors, type ContactRecord, type ContactWrite } from '@/lib/contacts/schema';
import { toast } from '@/lib/ui/toast';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';

type ViewMode = 'list' | 'grid';

async function readError(response: Response): Promise<string> {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    return payload?.error ?? 'Could not save the contact.';
}

export function ComponentsAppsContacts({ contacts: initialContacts }: { contacts: ContactRecord[] }) {
    const router = useRouter();
    const [contacts, setContacts] = useState(initialContacts);
    const [view, setView] = useState<ViewMode>('list');
    const [search, setSearch] = useState('');
    const [editor, setEditor] = useState<{ mode: 'add' | 'edit'; contact: ContactRecord | null } | null>(null);
    const [pending, setPending] = useState(false);
    const [removing, setRemoving] = useState<ContactRecord | null>(null);
    const [banner, setBanner] = useState<string | null>(null);
    const visible = useMemo(() => filterContacts(contacts, search), [contacts, search]);

    const openContact = (id: string) => {
        router.push(`/contacts/${id}`);
    };

    const save = async (input: ContactWrite) => {
        setPending(true);
        setBanner(null);
        const editing = editor?.mode === 'edit' ? editor.contact : null;
        const response = await fetch(editing ? `/api/contacts/${editing.id}` : '/api/contacts', {
            method: editing ? 'PATCH' : 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(input),
        });
        const payload = (await response.json().catch(() => null)) as { contact?: ContactRecord; error?: string; fields?: ContactFieldErrors } | null;
        setPending(false);
        if (!response.ok || !payload?.contact) {
            const error = payload?.error ?? 'Could not save the contact.';
            toast.error(error);
            return { error, fields: payload?.fields };
        }
        toast.success(editing ? 'Contact updated' : 'Contact created');
        setContacts((current) => {
            const next = editing ? current.map((item) => (item.id === payload.contact?.id ? payload.contact : item)) : [...current, payload.contact as ContactRecord];
            return next.filter((item): item is ContactRecord => Boolean(item)).sort((left, right) => left.fullName.localeCompare(right.fullName));
        });
        setEditor(null);
        router.refresh();
        return null;
    };

    const confirmRemove = async () => {
        if (!removing) {
            return;
        }
        setPending(true);
        setBanner(null);
        const response = await fetch(`/api/contacts/${removing.id}`, { method: 'DELETE' });
        setPending(false);
        if (!response.ok) {
            const error = await readError(response);
            setBanner(error);
            toast.error(error);
            setRemoving(null);
            return;
        }
        toast.success('Contact deleted');
        setContacts((current) => current.filter((item) => item.id !== removing.id));
        setRemoving(null);
        router.refresh();
    };

    return (
        <div>
            <ul className="tevu-page-breadcrumb">
                <li>
                    <Link href="/" className="text-primary hover:underline">
                        Dashboard
                    </Link>
                </li>
                <li className="before:content-['/'] ltr:before:mr-2 rtl:before:ml-2">
                    <span className="text-white-dark">Contacts</span>
                </li>
            </ul>
            <div className="tevu-page-header flex-wrap items-start justify-between gap-4 sm:flex-row sm:items-center">
                <h1 className="tevu-page-title">Contacts</h1>
                <div className="flex w-full flex-col gap-4 sm:w-auto sm:flex-row sm:items-center sm:gap-3">
                    <div className="flex gap-3">
                        <button type="button" className="btn btn-primary" onClick={() => setEditor({ mode: 'add', contact: null })}>
                            <IconUserPlus className="ltr:mr-2 rtl:ml-2" />
                            Add Contact
                        </button>
                        <button type="button" className={`btn btn-outline-primary p-2 ${view === 'list' ? 'bg-primary text-white' : ''}`} aria-label="List" aria-pressed={view === 'list'} onClick={() => setView('list')}>
                            <IconListCheck />
                        </button>
                        <button type="button" className={`btn btn-outline-primary p-2 ${view === 'grid' ? 'bg-primary text-white' : ''}`} aria-label="Grid" aria-pressed={view === 'grid'} onClick={() => setView('grid')}>
                            <IconLayoutGrid />
                        </button>
                    </div>
                    <div className="relative w-full sm:w-auto">
                        <input type="text" placeholder="Search Contacts" className="form-input w-full py-2 peer ltr:pr-11 rtl:pl-11 sm:w-[237px]" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search Contacts" />
                        <span className="absolute top-1/2 -translate-y-1/2 text-white-dark peer-focus:text-primary ltr:right-[11px] rtl:left-[11px]">
                            <IconSearch className="mx-auto" />
                        </span>
                    </div>
                </div>
            </div>

            {banner ? <p className="mt-4 text-sm text-danger">{banner}</p> : null}

            {view === 'list' ? (
                <div className="panel overflow-hidden border-0 p-0">
                    <div className="table-responsive">
                        <table className="table-hover table-striped">
                            <thead>
                                <tr>
                                    <th>Name</th>
                                    <th>Email</th>
                                    <th>Location</th>
                                    <th>Phone</th>
                                    <th className="!text-center">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {visible.length === 0 ? (
                                    <tr>
                                        <td colSpan={5} className="!text-center text-white-dark">
                                            {contacts.length === 0 ? 'No contacts yet.' : 'No contacts match your search.'}
                                        </td>
                                    </tr>
                                ) : (
                                    visible.map((contact) => (
                                        <tr key={contact.id} className="cursor-pointer" data-contact-id={contact.id} onClick={() => openContact(contact.id)}>
                                            <td>
                                                <div className="flex w-max items-center">
                                                    <div className="grid h-8 w-8 place-content-center rounded-full bg-primary text-sm font-semibold text-white ltr:mr-2 rtl:ml-2">{contactInitials(contact.fullName)}</div>
                                                    <div>{contact.fullName}</div>
                                                </div>
                                            </td>
                                            <td>{contact.email || '—'}</td>
                                            <td className="whitespace-nowrap">{contact.location || '—'}</td>
                                            <td className="whitespace-nowrap">{contact.phone || '—'}</td>
                                            <td>
                                                <div className="flex items-center justify-center gap-4">
                                                    <button
                                                        type="button"
                                                        className="btn btn-sm btn-outline-primary"
                                                        onClick={(event) => {
                                                            event.stopPropagation();
                                                            setEditor({ mode: 'edit', contact });
                                                        }}
                                                    >
                                                        Edit
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="btn btn-sm btn-outline-danger"
                                                        onClick={(event) => {
                                                            event.stopPropagation();
                                                            setRemoving(contact);
                                                        }}
                                                    >
                                                        Delete
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : (
                <div className="mt-5 grid w-full grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                    {visible.length === 0 ? (
                        <div className="panel text-center text-white-dark sm:col-span-2 xl:col-span-3">{contacts.length === 0 ? 'No contacts yet.' : 'No contacts match your search.'}</div>
                    ) : (
                        visible.map((contact) => (
                            <article key={contact.id} className="relative cursor-pointer overflow-hidden rounded-md bg-white text-center shadow dark:bg-[#1c232f]" data-contact-id={contact.id} onClick={() => openContact(contact.id)}>
                                <div className="bg-[#f4f6fb] px-6 pb-0 pt-6 dark:bg-[#0e1726]">
                                    <div className="mx-auto mb-6 grid h-24 w-24 place-content-center rounded-full bg-primary text-2xl font-semibold text-white">{contactInitials(contact.fullName)}</div>
                                </div>
                                <div className="px-6 pb-24">
                                    <div className="text-xl">{contact.fullName}</div>
                                    <div className="text-white-dark">{companyRoleLine(contact.company, contact.role) || '—'}</div>
                                    <div className="mt-6 grid grid-cols-1 gap-4 text-left">
                                        <div className="flex min-w-0">
                                            <div className="flex-none ltr:mr-2 rtl:ml-2">Email :</div>
                                            <div className="truncate text-white-dark">{contact.email || '—'}</div>
                                        </div>
                                        <div className="flex">
                                            <div className="flex-none ltr:mr-2 rtl:ml-2">Phone :</div>
                                            <div className="text-white-dark">{contact.phone || '—'}</div>
                                        </div>
                                        <div className="flex">
                                            <div className="flex-none ltr:mr-2 rtl:ml-2">Address :</div>
                                            <div className="text-white-dark">{[contact.streetAddress, contact.location].filter(Boolean).join(', ') || '—'}</div>
                                        </div>
                                    </div>
                                </div>
                                <div className="absolute bottom-0 flex w-full gap-4 p-6 ltr:left-0 rtl:right-0">
                                    <button
                                        type="button"
                                        className="btn btn-outline-primary w-1/2"
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            setEditor({ mode: 'edit', contact });
                                        }}
                                    >
                                        Edit
                                    </button>
                                    <button
                                        type="button"
                                        className="btn btn-outline-danger w-1/2"
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            setRemoving(contact);
                                        }}
                                    >
                                        Delete
                                    </button>
                                </div>
                            </article>
                        ))
                    )}
                </div>
            )}

            {editor ? (
                <ContactFormModal
                    key={editor.contact?.id ?? 'add'}
                    open
                    mode={editor.mode}
                    initial={editor.contact ? draftFromContact(editor.contact) : undefined}
                    pending={pending}
                    onClose={() => {
                        if (!pending) {
                            setEditor(null);
                        }
                    }}
                    onSubmit={save}
                />
            ) : null}

            <ContactConfirmDialog
                open={removing !== null}
                title="Delete contact"
                message={removing ? `Delete ${removing.fullName}? Notes and conversation history for this contact will be removed.` : ''}
                confirmLabel="Delete"
                pending={pending}
                onClose={() => {
                    if (!pending) {
                        setRemoving(null);
                    }
                }}
                onConfirm={() => void confirmRemove()}
            />
        </div>
    );
}
