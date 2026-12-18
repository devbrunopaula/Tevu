'use client';
import IconLockDots from '@/components/icon/icon-lock-dots';
import IconMail from '@/components/icon/icon-mail';
import IconUser from '@/components/icon/icon-user';
import React, { FormEvent, useState } from 'react';

export type AuthField = {
    id: string;
    label: string;
    type: 'email' | 'password' | 'text';
    placeholder: string;
    autoComplete: string;
    icon: 'mail' | 'lock' | 'user';
};

type AuthPlaceholderFormProps = {
    fields: AuthField[];
    submitLabel: string;
    notice: string;
};

const icons = {
    mail: IconMail,
    lock: IconLockDots,
    user: IconUser,
};

/**
 * Visual auth form only. Submit does not create a session.
 * Supabase Auth is planned for a later change.
 */
const AuthPlaceholderForm = ({ fields, submitLabel, notice }: AuthPlaceholderFormProps) => {
    const [attempted, setAttempted] = useState(false);

    const submitForm = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setAttempted(true);
    };

    return (
        <form className="space-y-5 dark:text-white" onSubmit={submitForm} noValidate>
            <p className="rounded-md border border-warning/40 bg-warning-light px-3 py-2 text-sm font-semibold leading-relaxed text-[#b45309] dark:bg-warning/10 dark:text-warning">{notice}</p>
            {fields.map((field) => {
                const Icon = icons[field.icon];
                return (
                    <div key={field.id}>
                        <label htmlFor={field.id}>{field.label}</label>
                        <div className="relative text-white-dark">
                            <input id={field.id} name={field.id} type={field.type} placeholder={field.placeholder} autoComplete={field.autoComplete} className="form-input ps-10 placeholder:text-white-dark" />
                            <span className="absolute start-4 top-1/2 -translate-y-1/2">
                                <Icon fill={true} />
                            </span>
                        </div>
                    </div>
                );
            })}
            <button type="submit" className="btn btn-gradient !mt-6 w-full border-0 uppercase shadow-[0_10px_20px_-10px_rgba(67,97,238,0.44)]">
                {submitLabel}
            </button>
            {attempted ? (
                <p role="status" className="text-sm font-semibold text-white-dark">
                    {notice}
                </p>
            ) : null}
        </form>
    );
};

export default AuthPlaceholderForm;
