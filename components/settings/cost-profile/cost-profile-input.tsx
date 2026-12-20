'use client';

import React, { type ReactNode } from 'react';

type AddonProps = {
    id: string;
    label: string;
    value: string;
    onChange: (value: string) => void;
    prefix?: string;
    suffix?: string;
    disabled?: boolean;
    inputMode?: 'decimal' | 'numeric';
    error?: string;
    touched?: boolean;
    extraLabel?: ReactNode;
    className?: string;
    inputClassName?: string;
};

export function CostProfileInput({
    id,
    label,
    value,
    onChange,
    prefix,
    suffix,
    disabled,
    inputMode = 'decimal',
    error,
    touched,
    extraLabel,
    className = '',
    inputClassName = '',
}: AddonProps) {
    const wrapperClass = error && touched ? 'has-error' : '';
    return (
        <div className={`${wrapperClass} ${className}`.trim()}>
            {label || extraLabel ? (
                <div className="mb-2 flex items-center justify-between gap-3">
                    {label ? (
                        <label htmlFor={id} className="mb-0 font-semibold text-black dark:text-white-light">
                            {label}
                        </label>
                    ) : (
                        <span />
                    )}
                    {typeof extraLabel === 'string' ? <span dangerouslySetInnerHTML={{ __html: extraLabel }} /> : extraLabel}
                </div>
            ) : null}
            <div className="flex">
                {prefix ? (
                    <div className="flex items-center justify-center border border-[#e0e6ed] bg-[#eee] px-3 text-sm font-semibold text-black ltr:rounded-l-md ltr:border-r-0 rtl:rounded-r-md rtl:border-l-0 dark:border-[#17263c] dark:bg-[#1b2e4b] dark:text-white-light">
                        {prefix}
                    </div>
                ) : null}
                <input
                    id={id}
                    className={`form-input flex-1 ${prefix ? 'ltr:rounded-l-none rtl:rounded-r-none' : ''} ${suffix ? 'ltr:rounded-r-none rtl:rounded-l-none' : ''} ${inputClassName}`.trim()}
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                    disabled={disabled}
                    inputMode={inputMode}
                />
                {suffix ? (
                    <div className="flex items-center justify-center border border-[#e0e6ed] bg-[#eee] px-3 text-sm font-semibold text-black ltr:rounded-r-md ltr:border-l-0 rtl:rounded-l-md rtl:border-r-0 dark:border-[#17263c] dark:bg-[#1b2e4b] dark:text-white-light">
                        {suffix}
                    </div>
                ) : null}
            </div>
            {error && touched ? <span className="mt-1 block text-xs text-danger">{error}</span> : null}
        </div>
    );
}