'use client';

import { useTranslation } from '@/components/i18n/use-translation';
import IconEye from '@/components/icon/icon-eye';
import IconEyeOff from '@/components/icon/icon-eye-off';
import IconLockDots from '@/components/icon/icon-lock-dots';
import IconMail from '@/components/icon/icon-mail';
import IconPhone from '@/components/icon/icon-phone';
import IconUser from '@/components/icon/icon-user';
import { ReactNode, RefObject, useState } from 'react';

const icons = {
    mail: IconMail,
    lock: IconLockDots,
    user: IconUser,
    phone: IconPhone,
};

type AuthFieldProps = {
    id: string;
    label: string;
    type: 'email' | 'password' | 'text' | 'tel';
    placeholder: string;
    autoComplete: string;
    icon: keyof typeof icons;
    value: string;
    onChange: (value: string) => void;
    disabled?: boolean;
    error?: string | null;
    onBlur?: () => void;
    inputRef?: RefObject<HTMLInputElement | null>;
};

export function AuthField({ id, label, type, placeholder, autoComplete, icon, value, onChange, disabled, error, onBlur, inputRef }: AuthFieldProps) {
    const Icon = icons[icon];
    return (
        <div>
            <label htmlFor={id}>{label}</label>
            <div className="relative text-white-dark">
                <input
                    ref={inputRef}
                    id={id}
                    name={id}
                    type={type}
                    placeholder={placeholder}
                    autoComplete={autoComplete}
                    value={value}
                    disabled={disabled}
                    onBlur={onBlur}
                    onChange={(event) => onChange(event.target.value)}
                    aria-invalid={error ? true : undefined}
                    className={`form-input ps-10 placeholder:text-white-dark disabled:cursor-not-allowed disabled:opacity-70 ${error ? 'border-danger focus:border-danger' : ''}`}
                />
                <span className="absolute start-4 top-1/2 -translate-y-1/2">
                    <Icon fill={true} />
                </span>
            </div>
            {error ? (
                <p role="alert" className="mt-1 text-sm font-semibold text-danger">
                    {error}
                </p>
            ) : null}
        </div>
    );
}

export function togglePasswordVisible(visible: boolean) {
    return !visible;
}

export function AuthPasswordField({
    id,
    label,
    placeholder,
    autoComplete,
    value,
    onChange,
    disabled,
    error,
    defaultVisible = false,
}: {
    id: string;
    label: string;
    placeholder: string;
    autoComplete: string;
    value: string;
    onChange: (value: string) => void;
    disabled?: boolean;
    error?: string | null;
    defaultVisible?: boolean;
}) {
    const [visible, setVisible] = useState(defaultVisible);
    return (
        <div>
            <label htmlFor={id}>{label}</label>
            <div className="relative text-white-dark">
                <input
                    id={id}
                    name={id}
                    type={visible ? 'text' : 'password'}
                    placeholder={placeholder}
                    autoComplete={autoComplete}
                    value={value}
                    disabled={disabled}
                    onChange={(event) => onChange(event.target.value)}
                    aria-invalid={error ? true : undefined}
                    className={`form-input ps-10 pe-10 pr-10 placeholder:text-white-dark disabled:cursor-not-allowed disabled:opacity-70 ${error ? 'border-danger focus:border-danger' : ''}`}
                />
                <span className="absolute start-4 top-1/2 -translate-y-1/2">
                    <IconLockDots fill={true} />
                </span>
                <button
                    type="button"
                    className="absolute top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-white-dark hover:text-primary ltr:right-0 rtl:left-0"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => setVisible(togglePasswordVisible)}
                    aria-label={visible ? 'Hide password' : 'Show password'}
                    aria-pressed={visible}
                >
                    {visible ? <IconEyeOff className="h-5 w-5" /> : <IconEye className="h-5 w-5" />}
                </button>
            </div>
            {error ? (
                <p role="alert" className="mt-1 text-sm font-semibold text-danger">
                    {error}
                </p>
            ) : null}
        </div>
    );
}

export function formatAuthError(message: string) {
    const normalized = message.toLowerCase();
    if (normalized === 'failed to fetch' || normalized.includes('network') || normalized.includes('fetch')) {
        return 'Could not reach Supabase. Check the project URL and try again.';
    }
    return message;
}

export function AuthAlert({ tone, children, onDismiss }: { tone: 'error' | 'success' | 'info'; children: ReactNode; onDismiss?: () => void }) {
    const { t } = useTranslation();
    const className =
        tone === 'error'
            ? 'rounded-md border border-danger/40 bg-danger-light px-3 py-2 text-sm font-semibold text-danger'
            : tone === 'info'
              ? 'rounded-md border border-primary/40 bg-primary-light px-3 py-2 text-sm font-semibold text-primary'
              : 'rounded-md border border-success/40 bg-success-light px-3 py-2 text-sm font-semibold text-success';
    return (
        <div role={tone === 'error' ? 'alert' : 'status'} className={`${className} flex items-start justify-between gap-3`}>
            <span className="flex-1">{children}</span>
            {onDismiss ? (
                <button type="button" className="shrink-0 rounded p-0.5 text-lg leading-none opacity-70 transition hover:opacity-100" aria-label={t('dismiss_message')} onClick={onDismiss}>
                    ×
                </button>
            ) : null}
        </div>
    );
}

export function AuthSubmit({
    label,
    pendingLabel,
    pending,
    disabled = false,
    type = 'submit',
    onClick,
    className = '!mt-6',
}: {
    label: string;
    pendingLabel: string;
    pending: boolean;
    disabled?: boolean;
    type?: 'submit' | 'button';
    onClick?: () => void;
    className?: string;
}) {
    return (
        <button
            type={type}
            onClick={onClick}
            className={`btn btn-gradient ${className} flex w-full items-center justify-center gap-2 border-0 uppercase shadow-[0_10px_20px_-10px_rgba(67,97,238,0.44)] disabled:cursor-not-allowed disabled:opacity-80`}
            disabled={pending || disabled}
            aria-busy={pending}
        >
            {pending ? (
                <>
                    <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-hidden />
                    <span>{pendingLabel}</span>
                </>
            ) : (
                label
            )}
        </button>
    );
}
