'use client';

import { INVITE_UI_ROLES, inviteRoleChipClass, inviteUiRoleLabel, type InviteUiRole } from '@/lib/onboarding/invite-roles';
import IconX from '@/components/icon/icon-x';
import { useTranslation } from '@/components/i18n/use-translation';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { Fragment, useState } from 'react';

type InviteTeamModalProps = {
    open: boolean;
    tenantId: string;
    onClose: () => void;
};

const InviteTeamModal = ({ open, tenantId, onClose }: InviteTeamModalProps) => {
    const { t } = useTranslation();
    const [tab, setTab] = useState<'email' | 'link'>('email');
    const [role, setRole] = useState<InviteUiRole>('dispatch');
    const [email, setEmail] = useState('');
    const [message, setMessage] = useState('');
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [link, setLink] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    const [feedback, setFeedback] = useState<string | null>(null);

    const resetTransient = () => {
        setError(null);
        setFeedback(null);
        setCopied(false);
    };

    const sendEmailInvite = async () => {
        resetTransient();
        if (!email.trim()) {
            setError('Enter an email address.');
            return;
        }
        setPending(true);
        const response = await fetch('/api/team/invites', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ tenantId, mode: 'email', email: email.trim(), role, message: message.trim() || null }),
        });
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        setPending(false);
        if (!response.ok) {
            setError(payload?.error ?? 'Could not send the invite.');
            return;
        }
        setFeedback('Invite sent.');
        setEmail('');
        setMessage('');
    };

    const loadShareLink = async () => {
        resetTransient();
        setPending(true);
        const response = await fetch('/api/team/invites', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ tenantId, mode: 'link', role }),
        });
        const payload = (await response.json().catch(() => null)) as { link?: string; error?: string } | null;
        setPending(false);
        if (!response.ok || !payload?.link) {
            setError(payload?.error ?? 'Could not create a link.');
            return;
        }
        setLink(payload.link);
    };

    const copyLink = async () => {
        if (!link) {
            return;
        }
        try {
            await navigator.clipboard.writeText(link);
            setCopied(true);
        } catch {
            setCopied(false);
        }
    };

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
                                <button type="button" onClick={onClose} className="absolute top-4 text-gray-400 outline-none hover:text-gray-800 ltr:right-4 rtl:left-4" aria-label={t('close')}>
                                    <IconX />
                                </button>
                                <DialogTitle className="bg-[#fbfbfb] py-3 text-lg font-medium ltr:pl-5 ltr:pr-[50px] rtl:pl-[50px] rtl:pr-5 dark:bg-[#121c2c]">Invite Team Member</DialogTitle>
                                <div className="border-b border-[#ebedf2] px-5 pt-3 dark:border-[#1b2e4b]">
                                    <div className="flex gap-2">
                                        <button type="button" className={`btn ${tab === 'email' ? 'btn-primary' : 'btn-outline-primary'} btn-sm`} onClick={() => setTab('email')}>
                                            Invite by Email
                                        </button>
                                        <button
                                            type="button"
                                            className={`btn ${tab === 'link' ? 'btn-primary' : 'btn-outline-primary'} btn-sm`}
                                            onClick={() => {
                                                setTab('link');
                                                if (!link) {
                                                    void loadShareLink();
                                                }
                                            }}
                                        >
                                            Shareable Invite Link
                                        </button>
                                    </div>
                                </div>
                                <div className="space-y-4 p-5">
                                    <RoleChips role={role} onChange={setRole} />
                                    {tab === 'email' ? (
                                        <>
                                            <div>
                                                <label htmlFor="invite-email">Email</label>
                                                <input id="invite-email" type="email" className="form-input" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@carrier.com" />
                                            </div>
                                            <div>
                                                <label htmlFor="invite-message">Message (optional)</label>
                                                <textarea id="invite-message" className="form-textarea min-h-[88px]" value={message} onChange={(event) => setMessage(event.target.value)} />
                                            </div>
                                        </>
                                    ) : (
                                        <div>
                                            <label>Invite link</label>
                                            <div className="flex gap-2">
                                                <input readOnly className="form-input" value={link ?? (pending ? 'Generating…' : '')} />
                                                <button type="button" className="btn btn-outline-primary shrink-0" onClick={() => void copyLink()} disabled={!link}>
                                                    {copied ? 'Copied' : 'Copy Link'}
                                                </button>
                                            </div>
                                            {!link && !pending ? (
                                                <button type="button" className="btn btn-outline-primary btn-sm mt-2" onClick={() => void loadShareLink()}>
                                                    Generate link
                                                </button>
                                            ) : null}
                                        </div>
                                    )}
                                    {error ? (
                                        <p role="alert" className="text-sm font-semibold text-danger">
                                            {error}
                                        </p>
                                    ) : null}
                                    {feedback ? (
                                        <p role="status" className="text-sm font-semibold text-success">
                                            {feedback}
                                        </p>
                                    ) : null}
                                </div>
                                <div className="flex justify-end gap-3 border-t border-[#ebedf2] p-5 dark:border-[#1b2e4b]">
                                    <button type="button" className="btn btn-outline-danger" onClick={onClose}>
                                        Cancel
                                    </button>
                                    {tab === 'email' ? (
                                        <button type="button" className="btn btn-primary" disabled={pending} onClick={() => void sendEmailInvite()}>
                                            Send Invite
                                        </button>
                                    ) : null}
                                </div>
                            </DialogPanel>
                        </TransitionChild>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
};

function RoleChips({ role, onChange }: { role: InviteUiRole; onChange: (role: InviteUiRole) => void }) {
    return (
        <div className="flex flex-wrap gap-2">
            {INVITE_UI_ROLES.map((item) => (
                <button
                    key={item}
                    type="button"
                    className={`rounded-full border px-3 py-1 text-xs font-bold uppercase ${inviteRoleChipClass(item)} ${role === item ? 'ring-2 ring-primary/40' : 'opacity-80'}`}
                    onClick={() => onChange(item)}
                >
                    {inviteUiRoleLabel(item)}
                </button>
            ))}
        </div>
    );
}

export default InviteTeamModal;