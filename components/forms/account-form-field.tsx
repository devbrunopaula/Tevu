'use client';

import type { ReactNode } from 'react';

type AccountFormFieldProps = {
    id: string;
    label: string;
    optional?: boolean;
    error?: string;
    touched?: boolean;
    value: string;
    children: ReactNode;
};

/** Vristo validation wrappers: has-error / has-success with inline feedback. */
export function AccountFormField({ id, label, optional, error, touched, value, children }: AccountFormFieldProps) {
    const valid = touched && !error && value.trim().length > 0;
    const wrapperClass = error && touched ? 'has-error' : valid ? 'has-success' : '';
    return (
        <div className={wrapperClass}>
            <label htmlFor={id}>
                {label}
                {optional ? <span className="text-white-dark"> (Optional)</span> : null}
            </label>
            {children}
            {error && touched ? <span className="mt-1 block text-xs text-danger">{error}</span> : null}
            {valid ? <span className="mt-1 block text-xs text-success">Looks Good!</span> : null}
        </div>
    );
}