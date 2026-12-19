'use client';

import { useTranslation } from '@/components/i18n/use-translation';
import IconLockDots from '@/components/icon/icon-lock-dots';
import IconMail from '@/components/icon/icon-mail';
import IconUser from '@/components/icon/icon-user';
import { ReactNode } from 'react';

const icons = {
    mail: IconMail,
    lock: IconLockDots,
    user: IconUser,
};

type AuthFieldProps = {
    id: string;
    label: string;
    type: 'email' | 'password' | 'text';
    placeholder: string;
    autoComplete: string;
    icon: keyof typeof icons;
    value: string;
    onChange: (value: string) => void;
    disabled?: boolean;
};

export function AuthField({ id, label, type, placeholder, autoComplete, icon, value, onChange, disabled }: AuthFieldProps) {
    const Icon = icons[icon];
    return (
        <div>
            <label htmlFor={id}>{label}</label>
            <div className="relative text-white-dark">
                <input
                    id={id}
                    name={id}
                    type={type}
                    placeholder={placeholder}
                    autoComplete={autoComplete}
                    value={value}
                    disabled={disabled}
                    onChange={(event) => onChange(event.target.value)}
                    className="form-input ps-10 placeholder:text-white-dark disabled:cursor-not-allowed disabled:opacity-70"
                />
                <span className="absolute start-4 top-1/2 -translate-y-1/2">
                    <Icon fill={true} />
                </span>
            </div>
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

export function AuthSubmit({ label, pendingLabel, pending, disabled = false }: { label: string; pendingLabel: string; pending: boolean; disabled?: boolean }) {
    return (
        <button
            type="submit"
            className="btn btn-gradient !mt-6 flex w-full items-center justify-center gap-2 border-0 uppercase shadow-[0_10px_20px_-10px_rgba(67,97,238,0.44)] disabled:cursor-not-allowed disabled:opacity-80"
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
