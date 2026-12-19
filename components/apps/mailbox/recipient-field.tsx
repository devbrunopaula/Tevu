'use client';

import AccountAvatar from '@/components/account/account-avatar';
import IconCaretDown from '@/components/icon/icon-caret-down';
import { filterMailboxPickerMembers, mailRoleLabel, removeMailboxRecipient, selectMailboxRecipient, type MailTeammate } from '@/lib/mailbox/directory';
import { useEffect, useId, useRef, useState } from 'react';

type MailRecipientPickerProps = {
    id: string;
    mode: 'single' | 'multiple';
    placeholder: string;
    selectedIds: readonly string[];
    teammates: readonly MailTeammate[];
    excludeIds?: readonly string[];
    onChange: (ids: string[]) => void;
};

function personById(teammates: readonly MailTeammate[], userId: string): MailTeammate | null {
    return teammates.find((member) => member.userId === userId) ?? null;
}

/** Tenant members only. Search filters the list. It never becomes an email address. */
export default function MailRecipientPicker({ id, mode, placeholder, selectedIds, teammates, excludeIds = [], onChange }: MailRecipientPickerProps) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const rootRef = useRef<HTMLDivElement>(null);
    const searchRef = useRef<HTMLInputElement>(null);
    const listId = useId();
    const hidden = mode === 'multiple' ? [...excludeIds, ...selectedIds] : [...excludeIds];
    const options = open ? filterMailboxPickerMembers(query, teammates, hidden) : [];
    const selected = selectedIds.map((userId) => personById(teammates, userId)).filter((member): member is MailTeammate => Boolean(member));

    useEffect(() => {
        if (!open) {
            return;
        }
        const closeFrom = (target: EventTarget | null) => {
            if (!rootRef.current?.contains(target as Node)) {
                setOpen(false);
                setQuery('');
            }
        };
        const onPointer = (event: PointerEvent) => closeFrom(event.target);
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setOpen(false);
                setQuery('');
            }
        };
        document.addEventListener('pointerdown', onPointer);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('pointerdown', onPointer);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    const openList = () => {
        setOpen(true);
        requestAnimationFrame(() => searchRef.current?.focus());
    };

    const choose = (userId: string) => {
        onChange(selectMailboxRecipient(selectedIds, userId, mode));
        setOpen(false);
        setQuery('');
    };

    const summary = mode === 'single' ? selected[0] : null;

    return (
        <div ref={rootRef} className="relative" data-recipient-field={id}>
            {mode === 'multiple' ? (
                <div className="flex min-h-[44px] flex-wrap items-center gap-2 rounded-md border border-[#e0e6ed] bg-white p-1 dark:border-[#17263c] dark:bg-[#121e32]">
                    {selected.map((member) => {
                        const role = mailRoleLabel(member.role);
                        return (
                            <span key={member.userId} className="inline-flex min-h-[44px] max-w-full items-center gap-2 rounded-full border border-[#e0e6ed] bg-[#f4f6f9] py-1 pl-1 pr-1 dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                                <AccountAvatar name={member.name} src={member.avatarUrl} userId={member.userId} className="h-8 w-8 rounded-full text-[11px]" />
                                <span className="min-w-0">
                                    <span className="block truncate text-sm font-semibold text-black dark:text-white-light">{member.name}</span>
                                    {role ? <span className="block truncate text-xs text-white-dark">{role}</span> : null}
                                </span>
                                <button
                                    type="button"
                                    className="grid h-11 w-11 shrink-0 place-content-center rounded-full text-lg leading-none text-white-dark hover:bg-danger/10 hover:text-danger"
                                    aria-label={`Remove ${member.name}`}
                                    onClick={() => onChange(removeMailboxRecipient(selectedIds, member.userId))}
                                >
                                    ×
                                </button>
                            </span>
                        );
                    })}
                    <button type="button" className="min-h-[44px] flex-1 px-3 text-left text-white-dark" aria-expanded={open} aria-controls={listId} onClick={() => (open ? (setOpen(false), setQuery('')) : openList())}>
                        {selected.length === 0 ? placeholder : 'Add Cc...'}
                    </button>
                </div>
            ) : (
                <button
                    type="button"
                    className="form-input flex min-h-[44px] w-full items-center gap-3 text-left"
                    aria-expanded={open}
                    aria-controls={listId}
                    onClick={() => (open ? (setOpen(false), setQuery('')) : openList())}
                >
                    {summary ? (
                        <>
                            <AccountAvatar name={summary.name} src={summary.avatarUrl} userId={summary.userId} className="h-8 w-8 rounded-full text-[11px]" />
                            <span className="min-w-0 flex-1">
                                <span className="block truncate font-semibold text-black dark:text-white-light">{summary.name}</span>
                                {mailRoleLabel(summary.role) ? <span className="block truncate text-xs text-white-dark">{mailRoleLabel(summary.role)}</span> : null}
                            </span>
                        </>
                    ) : (
                        <span className="min-w-0 flex-1 truncate text-white-dark">{placeholder}</span>
                    )}
                    <IconCaretDown className={`h-4 w-4 shrink-0 text-white-dark transition ${open ? 'rotate-180' : ''}`} />
                </button>
            )}
            {open ? (
                <div className="mt-1 overflow-hidden rounded-md border border-[#e0e6ed] bg-white shadow dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                    <div className="p-2">
                        <input
                            ref={searchRef}
                            type="search"
                            value={query}
                            aria-label="Search people"
                            placeholder="Search people"
                            autoComplete="off"
                            className="form-input min-h-[44px]"
                            onChange={(event) => setQuery(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter') {
                                    event.preventDefault();
                                }
                            }}
                        />
                    </div>
                    <ul id={listId} role="listbox" aria-label={placeholder} className="max-h-60 overflow-y-auto py-1">
                        {options.length === 0 ? (
                            <li className="px-3 py-3 text-sm text-white-dark">{query.trim() ? 'No matching people' : 'No other people in this carrier'}</li>
                        ) : (
                            options.map((member) => {
                                const role = mailRoleLabel(member.role);
                                const active = selectedIds.includes(member.userId);
                                return (
                                    <li key={member.userId} role="option" aria-selected={active}>
                                        <button
                                            type="button"
                                            className={`flex min-h-[44px] w-full items-center gap-3 px-3 py-2 text-left hover:bg-primary/10 hover:text-primary ${active ? 'bg-primary/10 text-primary' : ''}`}
                                            onClick={() => choose(member.userId)}
                                        >
                                            <AccountAvatar name={member.name} src={member.avatarUrl} userId={member.userId} className="h-9 w-9 rounded-full text-xs" />
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate font-semibold">{member.name}</span>
                                                {role ? <span className="block truncate text-xs text-white-dark">{role}</span> : null}
                                            </span>
                                        </button>
                                    </li>
                                );
                            })
                        )}
                    </ul>
                </div>
            ) : null}
        </div>
    );
}
