'use client';

import { ChatPersonAvatar } from '@/components/apps/chat/chat-avatar';
import IconSearch from '@/components/icon/icon-search';
import IconX from '@/components/icon/icon-x';
import OnlineStatusDot from '@/components/presence/online-dot';
import { useIsOnline } from '@/components/presence/online-provider';
import { chatRoleBadgeClass, chatRoleBadgeLabel, filterChatNewMessageTeammates } from '@/lib/chat/directory';
import type { ChatContactView } from '@/lib/chat/view';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { Fragment, useEffect, useMemo, useState } from 'react';

export type ChatNewMessageModalProps = {
    open: boolean;
    contacts: readonly ChatContactView[];
    onClose: () => void;
    onStartChat: (userId: string) => void;
};

function TeammatePresenceLine({ userId, email }: { userId: string; email: string }) {
    const isOnline = useIsOnline();
    const online = isOnline(userId);
    const status = online ? null : 'Offline';
    const line = status ? `${email} · ${status}` : email;
    return <p className="truncate text-xs text-white-dark">{line}</p>;
}

export function ChatNewMessageModal({ open, contacts, onClose, onStartChat }: ChatNewMessageModalProps) {
    const [query, setQuery] = useState('');
    const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

    useEffect(() => {
        if (!open) {
            setQuery('');
            setSelectedUserId(null);
        }
    }, [open]);

    const teammates = useMemo(() => filterChatNewMessageTeammates(contacts, query), [contacts, query]);
    const hasDirectTeammates = useMemo(() => contacts.some((contact) => !contact.group), [contacts]);

    const requestClose = () => {
        onClose();
    };

    const startChat = () => {
        if (!selectedUserId) {
            return;
        }
        onStartChat(selectedUserId);
    };

    return (
        <Transition appear show={open} as={Fragment}>
            <Dialog as="div" open={open} onClose={requestClose} className="relative z-[999]">
                <TransitionChild as={Fragment} enter="ease-out duration-300" enterFrom="opacity-0" enterTo="opacity-100" leave="ease-in duration-200" leaveFrom="opacity-100" leaveTo="opacity-0">
                    <div className="fixed inset-0 bg-[black]/60" aria-hidden="true" />
                </TransitionChild>
                <div className="fixed inset-0 overflow-y-auto">
                    <div className="flex min-h-full items-center justify-center px-4">
                        <TransitionChild
                            as={Fragment}
                            enter="ease-out duration-300"
                            enterFrom="opacity-0 scale-95"
                            enterTo="opacity-100 scale-100"
                            leave="ease-in duration-200"
                            leaveFrom="opacity-100 scale-100"
                            leaveTo="opacity-0 scale-95"
                        >
                            <DialogPanel
                                data-chat-new-message-modal=""
                                className="panel my-8 w-full max-w-lg overflow-hidden rounded-lg border-0 p-0 text-black dark:text-white-dark"
                            >
                                <div className="flex items-center justify-between bg-[#fbfbfb] px-5 py-3 dark:bg-[#121c2c]">
                                    <div className="min-w-0 pe-3">
                                        <DialogTitle className="text-lg font-semibold text-black dark:text-white-light">New Message</DialogTitle>
                                        <p className="mt-0.5 text-sm text-white-dark">Choose a teammate to start a conversation</p>
                                    </div>
                                    <button type="button" onClick={requestClose} className="shrink-0 text-gray-400 outline-none hover:text-gray-800 dark:hover:text-white-light" aria-label="Close">
                                        <IconX />
                                    </button>
                                </div>
                                <div className="p-5">
                                    <div className="relative">
                                        <input
                                            type="search"
                                            value={query}
                                            onChange={(event) => setQuery(event.target.value)}
                                            className="peer form-input ltr:pr-9 rtl:pl-9"
                                            placeholder="Search team members..."
                                            autoComplete="off"
                                            data-chat-new-message-search=""
                                        />
                                        <div className="absolute top-1/2 -translate-y-1/2 peer-focus:text-primary ltr:right-2 rtl:left-2">
                                            <IconSearch />
                                        </div>
                                    </div>
                                    <ul className="mt-4 max-h-72 space-y-0.5 overflow-y-auto" role="listbox" aria-label="Team members">
                                        {teammates.length === 0 ? (
                                            <li className="px-2 py-6 text-center text-sm text-white-dark" data-chat-new-message-empty="">
                                                {!hasDirectTeammates
                                                    ? 'No other teammates in your company yet.'
                                                    : query.trim()
                                                      ? 'No teammates match your search.'
                                                      : 'No teammates available.'}
                                            </li>
                                        ) : (
                                            teammates.map((person) => {
                                                const selected = selectedUserId === person.userId;
                                                const roleLabel = chatRoleBadgeLabel(person.role);
                                                const roleClass = chatRoleBadgeClass(person.role);
                                                return (
                                                    <li key={person.userId} role="presentation">
                                                        <button
                                                            type="button"
                                                            role="option"
                                                            aria-selected={selected}
                                                            data-chat-teammate-row=""
                                                            className={`flex w-full items-center gap-3 rounded-md px-2 py-2.5 text-left transition-colors ${
                                                                selected ? 'bg-primary/[0.06] dark:bg-primary/15' : 'hover:bg-gray-100 dark:hover:bg-[#050b14]'
                                                            }`}
                                                            onClick={() => setSelectedUserId(person.userId)}
                                                        >
                                                            <div className="relative shrink-0">
                                                                <ChatPersonAvatar name={person.name} path={person.path} className="h-11 w-11" />
                                                                <OnlineStatusDot userId={person.userId} size="md" />
                                                            </div>
                                                            <div className="min-w-0 flex-1">
                                                                <div className="flex flex-wrap items-center gap-2">
                                                                    <span className="truncate font-bold text-black dark:text-white-light">{person.name}</span>
                                                                    {roleLabel && roleClass ? (
                                                                        <span className={`shrink-0 ${roleClass}`}>{roleLabel}</span>
                                                                    ) : null}
                                                                </div>
                                                                {person.email ? <TeammatePresenceLine userId={person.userId} email={person.email} /> : null}
                                                            </div>
                                                            {selected ? (
                                                                <span className="shrink-0 text-lg font-bold text-primary" aria-hidden="true" data-chat-teammate-selected="">
                                                                    ✓
                                                                </span>
                                                            ) : null}
                                                        </button>
                                                    </li>
                                                );
                                            })
                                        )}
                                    </ul>
                                </div>
                                <div className="flex justify-end gap-3 border-t border-[#ebedf2] p-5 dark:border-[#1b2e4b]" data-chat-new-message-footer="">
                                    <button type="button" className="btn btn-outline-danger" onClick={requestClose} data-chat-new-message-cancel="">
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        className="btn btn-primary"
                                        disabled={!selectedUserId}
                                        onClick={startChat}
                                        data-chat-new-message-start=""
                                    >
                                        Start Chat
                                    </button>
                                </div>
                            </DialogPanel>
                        </TransitionChild>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
}

export default ChatNewMessageModal;