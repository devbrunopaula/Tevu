import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';

type LockedFieldProps = {
    locked: boolean;
    children: ReactNode;
};

function LockGlyph() {
    return (
        <svg className="h-4 w-4 text-[#888ea8]" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
            <path
                fillRule="evenodd"
                d="M10 1a3 3 0 00-3 3v2H6a2 2 0 00-2 2v9a2 2 0 002 2h8a2 2 0 002-2V8a2 2 0 00-2-2h-1V4a3 3 0 00-3-3zm-1 5V4a1 1 0 112 0v2h-2z"
                clipRule="evenodd"
            />
        </svg>
    );
}

export function MotiveLockedField({ locked, children }: LockedFieldProps) {
    if (!locked) {
        return <>{children}</>;
    }
    return (
        <div className="relative" title="Synced from Motive">
            {children}
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">
                <LockGlyph />
            </span>
        </div>
    );
}

const lockedInputClass =
    'cursor-not-allowed border-[#e6eaf2] bg-[#f7f9fc] pr-10 text-[#888ea8] placeholder:text-[#b0b7c9] dark:border-[#253b5c] dark:bg-[#1b2e4b] dark:text-[#888ea8]';

export function MotiveLockedInput({ locked, className = '', ...props }: InputHTMLAttributes<HTMLInputElement> & { locked: boolean }) {
    const merged = `${className} ${locked ? lockedInputClass : ''}`.trim();
    const field = <input {...props} className={`form-input ${merged}`} readOnly={locked || props.readOnly} disabled={locked || props.disabled} />;
    return locked ? <MotiveLockedField locked>{field}</MotiveLockedField> : field;
}

export function MotiveLockedSelect({ locked, className = '', children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { locked: boolean }) {
    const merged = `${className} ${locked ? lockedInputClass : ''}`.trim();
    const field = (
        <select {...props} className={`form-select ${merged}`} disabled={locked || props.disabled}>
            {children}
        </select>
    );
    return locked ? <MotiveLockedField locked>{field}</MotiveLockedField> : field;
}