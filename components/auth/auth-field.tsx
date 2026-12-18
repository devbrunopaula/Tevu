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

export function AuthAlert({ tone, children }: { tone: 'error' | 'success'; children: ReactNode }) {
    const className =
        tone === 'error'
            ? 'rounded-md border border-danger/40 bg-danger-light px-3 py-2 text-sm font-semibold text-danger'
            : 'rounded-md border border-success/40 bg-success-light px-3 py-2 text-sm font-semibold text-success';
    return (
        <p role={tone === 'error' ? 'alert' : 'status'} className={className}>
            {children}
        </p>
    );
}

export function AuthSubmit({ label, pendingLabel, pending }: { label: string; pendingLabel: string; pending: boolean }) {
    return (
        <button type="submit" className="btn btn-gradient !mt-6 w-full border-0 uppercase shadow-[0_10px_20px_-10px_rgba(67,97,238,0.44)]" disabled={pending}>
            {pending ? pendingLabel : label}
        </button>
    );
}
