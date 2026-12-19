'use client';

import IconEye from '@/components/icon/icon-eye';
import { useState } from 'react';

export function PasswordInput({
    id,
    label,
    placeholder,
    autoComplete,
    value,
    onChange,
    disabled,
}: {
    id: string;
    label: string;
    placeholder: string;
    autoComplete: string;
    value: string;
    onChange: (value: string) => void;
    disabled?: boolean;
}) {
    const [visible, setVisible] = useState(false);
    return (
        <div>
            <label htmlFor={id}>{label}</label>
            <div className="relative">
                <input
                    id={id}
                    type={visible ? 'text' : 'password'}
                    className="form-input ltr:pr-10 rtl:pl-10"
                    placeholder={placeholder}
                    autoComplete={autoComplete}
                    value={value}
                    disabled={disabled}
                    onChange={(event) => onChange(event.target.value)}
                />
                <button
                    type="button"
                    className="absolute top-1/2 -translate-y-1/2 text-white-dark hover:text-primary ltr:right-3 rtl:left-3"
                    onClick={() => setVisible((current) => !current)}
                    aria-label={visible ? 'Hide password' : 'Show password'}
                    tabIndex={-1}
                >
                    <IconEye className="h-5 w-5" />
                </button>
            </div>
        </div>
    );
}