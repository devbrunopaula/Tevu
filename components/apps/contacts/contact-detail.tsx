'use client';

import { ContactConfirmDialog } from '@/components/apps/contacts/contact-confirm-dialog';
import { ContactFormModal } from '@/components/apps/contacts/contact-form-modal';
import { ContactRowMenu } from '@/components/apps/contacts/contact-row-menu';
import { ComponentsTabsLine } from '@/components/components/tabs/components-tabs-line';
import { TevuLoader } from '@/components/elements/tevu-loader';
import IconMail from '@/components/icon/icon-mail';
import IconMapPin from '@/components/icon/icon-map-pin';
import IconMessage from '@/components/icon/icon-message';
import IconPencilPaper from '@/components/icon/icon-pencil-paper';
import IconPhone from '@/components/icon/icon-phone';
import IconPlus from '@/components/icon/icon-plus';
import {
    channelLabel,
    contactInitials,
    draftFromContact,
    formatCustomerSince,
    formatDay,
    formatRevenue,
    formatStamp,
    loadStatusLabel,
    type ContactBundle,
    type ContactChannel,
    type ContactWrite,
} from '@/lib/contacts/schema';
import Link from 'next/link';
import { toast } from '@/lib/ui/toast';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

const TABS = [
    { id: 'notes', label: 'Notes' },
    { id: 'conversations', label: 'Previous Conversations' },
    { id: 'loads', label: 'Loads / Activity' },
] as const;

type DetailTab = (typeof TABS)[number]['id'];

const STATUS_BADGE: Record<string, string> = {
    booked: 'badge bg-primary',
    picked_up: 'badge bg-info',
    in_route: 'badge bg-warning',
    delivered: 'badge bg-success',
    settled: 'badge bg-secondary',
};

async function readPayload(response: Response): Promise<Record<string, unknown> | null> {
    return (await response.json().catch(() => null)) as Record<string, unknown> | null;
}

export function ContactDetail({ bundle, canManage }: { bundle: ContactBundle; canManage: boolean }) {
    const router = useRouter();
    const [detail, setDetail] = useState(bundle);
    const [tab, setTab] = useState<DetailTab>('notes');
    const [editing, setEditing] = useState(false);
    const [pending, setPending] = useState(false);
    const [note, setNote] = useState('');
    const [noteError, setNoteError] = useState<string | null>(null);
    const [channel, setChannel] = useState<ContactChannel>('email');
    const [subject, setSubject] = useState('');
    const [summary, setSummary] = useState('');
    const [occurredAt, setOccurredAt] = useState('');
    const [conversationError, setConversationError] = useState<string | null>(null);
    const [loadId, setLoadId] = useState('');
    const [loadError, setLoadError] = useState<string | null>(null);
    const [banner, setBanner] = useState<string | null>(null);
    const [removing, setRemoving] = useState(false);
    const contact = detail.contact;
    const since = formatCustomerSince(contact.customerSince);

    const deleteContact = async () => {
        setPending(true);
        setBanner(null);
        const response = await fetch(`/api/contacts/${contact.id}`, { method: 'DELETE' });
        setPending(false);
        if (!response.ok) {
            const payload = await readPayload(response);
            const error = typeof payload?.error === 'string' ? payload.error : 'Could not delete the contact.';
            setBanner(error);
            toast.error(error);
            setRemoving(false);
            return;
        }
        toast.success('Contact deleted');
        router.push('/contacts');
        router.refresh();
    };

    const saveContact = async (input: ContactWrite) => {
        setPending(true);
        const response = await fetch(`/api/contacts/${contact.id}`, {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(input),
        });
        const payload = await readPayload(response);
        setPending(false);
        const saved = payload?.contact as ContactBundle['contact'] | undefined;
        if (!response.ok || !saved) {
            const error = typeof payload?.error === 'string' ? payload.error : 'Could not update the contact.';
            toast.error(error);
            return { error, fields: payload?.fields as Record<string, string> | undefined };
        }
        toast.success('Contact updated');
        setDetail((current) => ({ ...current, contact: saved }));
        setEditing(false);
        router.refresh();
        return null;
    };

    const addNote = async () => {
        setNoteError(null);
        setPending(true);
        const response = await fetch(`/api/contacts/${contact.id}/notes`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ body: note }),
        });
        const payload = await readPayload(response);
        setPending(false);
        if (!response.ok || !payload?.note) {
            const error = typeof payload?.error === 'string' ? payload.error : 'Could not save the note.';
            setNoteError(error);
            toast.error(error);
            return;
        }
        toast.success('Note added');
        setDetail((current) => ({ ...current, notes: [payload.note as ContactBundle['notes'][number], ...current.notes] }));
        setNote('');
        router.refresh();
    };

    const deleteNote = async (noteId: string) => {
        setPending(true);
        setBanner(null);
        const response = await fetch(`/api/contacts/${contact.id}/notes/${noteId}`, { method: 'DELETE' });
        setPending(false);
        if (!response.ok) {
            const payload = await readPayload(response);
            const error = typeof payload?.error === 'string' ? payload.error : 'Could not delete the note.';
            setBanner(error);
            toast.error(error);
            return;
        }
        toast.success('Note deleted');
        setDetail((current) => ({ ...current, notes: current.notes.filter((item) => item.id !== noteId) }));
        router.refresh();
    };

    const addConversation = async () => {
        setConversationError(null);
        setPending(true);
        const response = await fetch(`/api/contacts/${contact.id}/conversations`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ channel, subject, summary, occurredAt: occurredAt || null }),
        });
        const payload = await readPayload(response);
        setPending(false);
        if (!response.ok || !payload?.conversation) {
            const error = typeof payload?.error === 'string' ? payload.error : 'Could not save the conversation.';
            setConversationError(error);
            toast.error(error);
            return;
        }
        toast.success('Conversation logged');
        const created = payload.conversation as ContactBundle['conversations'][number];
        setDetail((current) => ({
            ...current,
            conversations: [created, ...current.conversations].sort((left, right) => right.occurredAt.localeCompare(left.occurredAt)),
        }));
        setSubject('');
        setSummary('');
        setOccurredAt('');
        router.refresh();
    };

    const changeLoadLink = async (method: 'POST' | 'DELETE', nextLoadId: string) => {
        setLoadError(null);
        setPending(true);
        const response = await fetch(`/api/contacts/${contact.id}/loads`, {
            method,
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ loadId: nextLoadId }),
        });
        const payload = await readPayload(response);
        setPending(false);
        if (!response.ok || !payload?.loads) {
            const error = typeof payload?.error === 'string' ? payload.error : 'Could not update the linked load.';
            setLoadError(error);
            toast.error(error);
            return;
        }
        toast.success(method === 'POST' ? 'Load linked' : 'Load unlinked');
        setDetail(payload as unknown as ContactBundle);
        setLoadId('');
        router.refresh();
    };

    return (
        <div>
            <div className="tevu-page-header">
                <Link href="/contacts" className="tevu-page-back">
                    ← Back to Contacts
                </Link>
                <h1 className="tevu-page-title">{contact.fullName}</h1>
            </div>
            {banner ? <p className="mt-4 text-sm text-danger">{banner}</p> : null}
            <div>
                <div className="mb-5 grid grid-cols-1 gap-5 lg:grid-cols-3 xl:grid-cols-4">
                    <div className="panel">
                        <div className="mb-5 flex items-center justify-between gap-3">
                            <h5 className="text-lg font-semibold dark:text-white-light">Contact</h5>
                            {canManage ? (
                                <div className="flex items-center gap-2 ltr:ml-auto rtl:mr-auto">
                                    <button type="button" className="btn btn-primary rounded-full p-2" aria-label="Edit contact" onClick={() => setEditing(true)}>
                                        <IconPencilPaper />
                                    </button>
                                    <ContactRowMenu canManage={canManage} onEdit={() => setEditing(true)} onDelete={() => setRemoving(true)} />
                                </div>
                            ) : null}
                        </div>
                        <div className="mb-5">
                            <div className="flex flex-col items-center justify-center">
                                <div className="mb-5 grid h-24 w-24 place-content-center rounded-full bg-primary text-2xl font-semibold text-white">{contactInitials(contact.fullName)}</div>
                                <p className="text-xl font-semibold text-primary">{contact.fullName}</p>
                                {contact.company ? <p className="mt-1 font-semibold text-white-dark">{contact.company}</p> : null}
                            </div>
                            <ul className="mt-5 space-y-4 font-semibold text-white-dark">
                                {contact.role ? <li className="ltr:pl-7 rtl:pr-7">{contact.role}</li> : null}
                                {since ? <li className="ltr:pl-7 rtl:pr-7">{since}</li> : null}
                                <li className="flex items-start gap-2">
                                    <IconMail className="shrink-0" />
                                    {contact.email ? (
                                        <a href={`mailto:${contact.email}`} className="truncate text-primary">
                                            {contact.email}
                                        </a>
                                    ) : (
                                        <span>—</span>
                                    )}
                                </li>
                                <li className="flex items-center gap-2">
                                    <IconPhone className="shrink-0" />
                                    <span className="whitespace-nowrap" dir="ltr">
                                        {contact.phone || '—'}
                                    </span>
                                </li>
                                <li className="flex items-start gap-2">
                                    <IconMapPin className="shrink-0" />
                                    <span>{contact.streetAddress || '—'}</span>
                                </li>
                                <li className="flex items-start gap-2">
                                    <IconMapPin className="shrink-0" />
                                    <span>{contact.location || '—'}</span>
                                </li>
                            </ul>
                            <ul className="mt-7 flex items-center justify-center gap-2">
                                <li>
                                    {contact.email ? (
                                        <a href={`mailto:${contact.email}`} className="btn btn-info flex h-10 w-10 items-center justify-center rounded-full p-0" aria-label="Email">
                                            <IconMail className="h-5 w-5" />
                                        </a>
                                    ) : (
                                        <button type="button" className="btn btn-info flex h-10 w-10 items-center justify-center rounded-full p-0 opacity-40" aria-label="Email" disabled>
                                            <IconMail className="h-5 w-5" />
                                        </button>
                                    )}
                                </li>
                                <li>
                                    {contact.phone ? (
                                        <a href={`tel:${contact.phone}`} className="btn btn-success flex h-10 w-10 items-center justify-center rounded-full p-0" aria-label="Call">
                                            <IconPhone className="h-5 w-5" />
                                        </a>
                                    ) : (
                                        <button type="button" className="btn btn-success flex h-10 w-10 items-center justify-center rounded-full p-0 opacity-40" aria-label="Call" disabled>
                                            <IconPhone className="h-5 w-5" />
                                        </button>
                                    )}
                                </li>
                                <li>
                                    {contact.phone ? (
                                        <a href={`sms:${contact.phone}`} className="btn btn-primary flex h-10 w-10 items-center justify-center rounded-full p-0" aria-label="Message">
                                            <IconMessage className="h-5 w-5" />
                                        </a>
                                    ) : (
                                        <button type="button" className="btn btn-primary flex h-10 w-10 items-center justify-center rounded-full p-0 opacity-40" aria-label="Message" disabled>
                                            <IconMessage className="h-5 w-5" />
                                        </button>
                                    )}
                                </li>
                            </ul>
                        </div>
                    </div>

                    <div className="panel lg:col-span-2 xl:col-span-3">
                        <ComponentsTabsLine tabs={TABS} activeId={tab} onChange={(id) => setTab(id as DetailTab)} />
                        <div id="contact-panel-notes" role="tabpanel" aria-labelledby="contact-tab-notes" className={tab === 'notes' ? 'pt-5' : 'hidden'} hidden={tab !== 'notes'}>
                            <NotesPanel note={note} error={noteError} pending={pending} notes={detail.notes} onChange={setNote} onAdd={() => void addNote()} onDelete={(id) => void deleteNote(id)} />
                        </div>
                        <div id="contact-panel-conversations" role="tabpanel" aria-labelledby="contact-tab-conversations" className={tab === 'conversations' ? 'pt-5' : 'hidden'} hidden={tab !== 'conversations'}>
                            <ConversationsPanel
                                channel={channel}
                                subject={subject}
                                summary={summary}
                                occurredAt={occurredAt}
                                error={conversationError}
                                pending={pending}
                                conversations={detail.conversations}
                                onChannel={setChannel}
                                onSubject={setSubject}
                                onSummary={setSummary}
                                onOccurredAt={setOccurredAt}
                                onAdd={() => void addConversation()}
                            />
                        </div>
                        <div id="contact-panel-loads" role="tabpanel" aria-labelledby="contact-tab-loads" className={tab === 'loads' ? 'pt-5' : 'hidden'} hidden={tab !== 'loads'}>
                            <LoadsPanel
                                summary={detail.loads.summary}
                                linked={detail.loads.linked}
                                available={detail.loads.available}
                                loadId={loadId}
                                error={loadError}
                                pending={pending}
                                onLoadId={setLoadId}
                                onLink={() => void changeLoadLink('POST', loadId)}
                                onUnlink={(id) => void changeLoadLink('DELETE', id)}
                            />
                        </div>
                    </div>
                </div>
            </div>

            {editing ? (
                <ContactFormModal
                    key={contact.updatedAt}
                    open
                    mode="edit"
                    initial={draftFromContact(contact)}
                    pending={pending}
                    onClose={() => {
                        if (!pending) {
                            setEditing(false);
                        }
                    }}
                    onSubmit={saveContact}
                    onDelete={
                        canManage
                            ? () => {
                                  setEditing(false);
                                  setRemoving(true);
                              }
                            : undefined
                    }
                />
            ) : null}

            <ContactConfirmDialog
                open={removing}
                contactName={contact.fullName}
                linkedLoadCount={detail.loads.linked.length}
                pending={pending}
                onClose={() => {
                    if (!pending) {
                        setRemoving(false);
                    }
                }}
                onConfirm={() => void deleteContact()}
            />
        </div>
    );
}

function NotesPanel({
    note,
    error,
    pending,
    notes,
    onChange,
    onAdd,
    onDelete,
}: {
    note: string;
    error: string | null;
    pending: boolean;
    notes: ContactBundle['notes'];
    onChange: (value: string) => void;
    onAdd: () => void;
    onDelete: (id: string) => void;
}) {
    return (
        <div>
            <label htmlFor="contact-note" className="sr-only">
                Note
            </label>
            <textarea id="contact-note" className="form-textarea min-h-[90px]" placeholder="Write an internal note about this contact..." value={note} onChange={(event) => onChange(event.target.value)} />
            {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
            <div className="mt-3 flex justify-end">
                <button type="button" className="btn btn-primary" disabled={pending} onClick={onAdd}>
                    {pending ? <TevuLoader size="sm" centered={false} label="Saving note" /> : <IconPlus className="h-4 w-4 ltr:mr-2 rtl:ml-2" />}
                    Add Note
                </button>
            </div>
            <div className="mt-5 space-y-4">
                {notes.length === 0 ? <p className="text-sm text-white-dark">No notes yet.</p> : null}
                {notes.map((item) => (
                    <article key={item.id} className="rounded border border-[#ebedf2] p-4 dark:border-[#1b2e4b]">
                        <div className="flex items-start gap-3">
                            <div className="grid h-9 w-9 shrink-0 place-content-center rounded-full bg-primary/10 text-sm font-bold text-primary">{contactInitials(item.authorName)}</div>
                            <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                    <span className="font-semibold text-[#515365] dark:text-white-light">{item.authorName}</span>
                                    {item.authorRole ? <span className="text-[13px] text-white-dark">· {item.authorRole}</span> : null}
                                    <span className="text-xs text-white-dark ltr:ml-auto rtl:mr-auto">{formatStamp(item.createdAt)}</span>
                                    <button type="button" className="btn btn-sm btn-outline-danger" disabled={pending} onClick={() => onDelete(item.id)}>
                                        Delete
                                    </button>
                                </div>
                                <p className="mt-1 text-sm text-black dark:text-white-dark">{item.body}</p>
                            </div>
                        </div>
                    </article>
                ))}
            </div>
        </div>
    );
}

function ConversationsPanel({
    channel,
    subject,
    summary,
    occurredAt,
    error,
    pending,
    conversations,
    onChannel,
    onSubject,
    onSummary,
    onOccurredAt,
    onAdd,
}: {
    channel: ContactChannel;
    subject: string;
    summary: string;
    occurredAt: string;
    error: string | null;
    pending: boolean;
    conversations: ContactBundle['conversations'];
    onChannel: (value: ContactChannel) => void;
    onSubject: (value: string) => void;
    onSummary: (value: string) => void;
    onOccurredAt: (value: string) => void;
    onAdd: () => void;
}) {
    return (
        <div>
            <form
                className="grid grid-cols-1 gap-4 sm:grid-cols-2"
                onSubmit={(event) => {
                    event.preventDefault();
                    onAdd();
                }}
            >
                <div>
                    <label htmlFor="conversation-channel">Channel</label>
                    <select id="conversation-channel" className="form-select" value={channel} onChange={(event) => onChannel(event.target.value as ContactChannel)}>
                        <option value="email">Email</option>
                        <option value="call">Call</option>
                        <option value="message">Message</option>
                    </select>
                </div>
                <div>
                    <label htmlFor="conversation-when">Date and time</label>
                    <input id="conversation-when" type="datetime-local" className="form-input" value={occurredAt} onChange={(event) => onOccurredAt(event.target.value)} />
                </div>
                <div className="sm:col-span-2">
                    <label htmlFor="conversation-subject">Subject</label>
                    <input id="conversation-subject" type="text" className="form-input" placeholder="Subject" value={subject} onChange={(event) => onSubject(event.target.value)} />
                </div>
                <div className="sm:col-span-2">
                    <label htmlFor="conversation-summary">Summary</label>
                    <textarea id="conversation-summary" className="form-textarea min-h-[90px]" placeholder="What was said" value={summary} onChange={(event) => onSummary(event.target.value)} />
                </div>
                {error ? <p className="text-sm text-danger sm:col-span-2">{error}</p> : null}
                <div className="flex justify-end sm:col-span-2">
                    <button type="submit" className="btn btn-primary" disabled={pending}>
                        {pending ? <TevuLoader size="sm" centered={false} label="Saving conversation" /> : <IconPlus className="h-4 w-4 ltr:mr-2 rtl:ml-2" />}
                        Add Conversation
                    </button>
                </div>
            </form>
            <div className="mt-5 space-y-3">
                {conversations.length === 0 ? <p className="text-sm text-white-dark">No conversations yet.</p> : null}
                {conversations.map((item) => (
                    <article key={item.id} className="flex gap-3 rounded border border-[#ebedf2] p-4 dark:border-[#1b2e4b]">
                        <div className="grid h-9 w-9 shrink-0 place-content-center rounded bg-primary/10 text-primary" aria-hidden>
                            {item.channel === 'email' ? <IconMail className="h-5 w-5" /> : item.channel === 'call' ? <IconPhone className="h-5 w-5" /> : <IconMessage className="h-5 w-5" />}
                        </div>
                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                                <p className="font-semibold text-black dark:text-white-light">
                                    <span className="sr-only">{channelLabel(item.channel)}: </span>
                                    {item.subject}
                                </p>
                                <p className="text-xs text-white-dark">{formatStamp(item.occurredAt)}</p>
                            </div>
                            {item.summary ? <p className="mt-1 text-sm text-white-dark">{item.summary}</p> : null}
                            <p className="mt-1 text-xs text-white-dark">{item.authorName}</p>
                        </div>
                    </article>
                ))}
            </div>
        </div>
    );
}

function LoadsPanel({
    summary,
    linked,
    available,
    loadId,
    error,
    pending,
    onLoadId,
    onLink,
    onUnlink,
}: {
    summary: ContactBundle['loads']['summary'];
    linked: ContactBundle['loads']['linked'];
    available: ContactBundle['loads']['available'];
    loadId: string;
    error: string | null;
    pending: boolean;
    onLoadId: (value: string) => void;
    onLink: () => void;
    onUnlink: (id: string) => void;
}) {
    const router = useRouter();
    return (
        <div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <SummaryTile label="Total Loads" value={String(summary.total)} />
                <SummaryTile label="Active Loads" value={String(summary.active)} />
                <SummaryTile label="Total Revenue" value={formatRevenue(summary.revenueCents)} />
            </div>
            <form
                className="mt-5 flex flex-col gap-3 sm:flex-row"
                onSubmit={(event) => {
                    event.preventDefault();
                    onLink();
                }}
            >
                <label className="sr-only" htmlFor="link-load">
                    Link an existing load
                </label>
                <select id="link-load" className="form-select min-w-0 flex-1" value={loadId} onChange={(event) => onLoadId(event.target.value)}>
                    <option value="">Link an existing load</option>
                    {available.map((load) => (
                        <option key={load.id} value={load.id}>
                            {(load.loadNumber || 'Load') + (load.lane && load.lane !== '—' ? ` · ${load.lane}` : '')}
                        </option>
                    ))}
                </select>
                <button type="submit" className="btn btn-primary shrink-0" disabled={pending || !loadId}>
                    {pending ? <TevuLoader size="sm" centered={false} label="Linking load" /> : null}
                    Link Load
                </button>
            </form>
            {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
            <div className="table-responsive mt-5">
                <table className="table-hover table-striped">
                    <thead>
                        <tr>
                            <th>Load #</th>
                            <th>Lane</th>
                            <th>Date</th>
                            <th>Rate</th>
                            <th>Status</th>
                            <th className="!text-center">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {linked.length === 0 ? (
                            <tr>
                                <td colSpan={6} className="!text-center text-white-dark">
                                    No loads are linked yet.
                                </td>
                            </tr>
                        ) : (
                            linked.map((load) => (
                                <tr key={load.linkId} className="cursor-pointer" onClick={() => router.push(`/loads/${load.id}`)}>
                                    <td className="font-semibold text-primary">{load.loadNumber || 'Load'}</td>
                                    <td>{load.lane}</td>
                                    <td className="whitespace-nowrap">{formatDay(load.date)}</td>
                                    <td className="whitespace-nowrap">{load.revenueCents == null ? '—' : formatRevenue(load.revenueCents)}</td>
                                    <td>
                                        <span className={STATUS_BADGE[load.status] ?? 'badge bg-dark'}>{loadStatusLabel(load.status)}</span>
                                    </td>
                                    <td className="text-center">
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-outline-danger"
                                            disabled={pending}
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                onUnlink(load.id);
                                            }}
                                        >
                                            Unlink
                                        </button>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

function SummaryTile({ label, value }: { label: string; value: string }) {
    return (
        <div className="rounded-md border border-[#ebedf2] px-4 py-3 dark:border-[#1b2e4b]">
            <p className="text-sm text-white-dark">{label}</p>
            <p className="mt-1 text-2xl font-semibold text-black dark:text-white-light">{value}</p>
        </div>
    );
}
