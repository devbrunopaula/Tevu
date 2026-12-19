'use client';

import AccountAvatar from '@/components/account/account-avatar';
import { applyMailboxTeammate, mailTeammateLabel, suggestMailboxTeammates, type MailTeammate } from '@/lib/mailbox/directory';
import { useState } from 'react';

type MailRecipientInputProps = {
    id: string;
    placeholder: string;
    value: string;
    teammates: readonly MailTeammate[];
    onValue: (value: string) => void;
};

/** Teammate suggestions under To/Cc. A real list, not a native datalist, so iOS can tap a row. */
export default function MailRecipientInput({ id, placeholder, value, teammates, onValue }: MailRecipientInputProps) {
    const [open, setOpen] = useState(false);
    const suggestions = open ? suggestMailboxTeammates(value, teammates) : [];

    return (
        <div>
            <input
                id={id}
                type="text"
                className="form-input"
                placeholder={placeholder}
                autoComplete="off"
                value={value}
                onFocus={() => setOpen(true)}
                onBlur={() => setOpen(false)}
                onChange={(event) => {
                    setOpen(true);
                    onValue(event.target.value);
                }}
            />
            {suggestions.length > 0 ? (
                <ul className="mt-1 max-h-60 overflow-y-auto rounded-md border border-[#e0e6ed] bg-white py-1 shadow dark:border-[#1b2e4b] dark:bg-[#0e1726]" role="listbox">
                    {suggestions.map((member) => (
                        <li key={member.userId}>
                            <button
                                type="button"
                                className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-primary/10 hover:text-primary"
                                onMouseDown={(event) => {
                                    event.preventDefault();
                                    onValue(applyMailboxTeammate(value, member.email));
                                    setOpen(false);
                                }}
                            >
                                <AccountAvatar name={member.name} src={null} userId={member.userId} className="h-8 w-8 rounded-full text-[11px]" />
                                <span className="truncate">{mailTeammateLabel(member)}</span>
                            </button>
                        </li>
                    ))}
                </ul>
            ) : null}
        </div>
    );
}
