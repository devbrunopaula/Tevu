import { TevuTMark, TevuTMarkAdaptive } from '@/components/brand/tevu-t-mark';
import { TevuWordmarkSvg } from '@/components/brand/tevu-wordmark-svg';

type MarkProps = {
    className?: string;
};

const LOCKUP_CHILD = 'block h-full w-auto max-h-full shrink-0';

function lockupRootClass(className: string) {
    const hasHeight = /\bh-/.test(className);
    return ['inline-flex max-h-full items-center gap-[0.35em]', hasHeight ? null : 'h-9', className].filter(Boolean).join(' ');
}

export function TevuIcon({ className = '' }: MarkProps) {
    return <TevuTMarkAdaptive className={className} />;
}

export function TevuWordmark({ className = '' }: MarkProps) {
    return (
        <>
            <TevuWordmarkSvg className={`block w-auto dark:hidden ${className}`} tone="light-bg" />
            <TevuWordmarkSvg className={`hidden w-auto dark:block ${className}`} tone="dark-bg" />
        </>
    );
}

export function TevuLockup({ className = '' }: MarkProps) {
    const root = lockupRootClass(className);
    return (
        <>
            <div className={`${root} dark:hidden`} aria-label="tevu">
                <TevuTMarkAdaptive className={LOCKUP_CHILD} />
                <TevuWordmarkSvg className={LOCKUP_CHILD} tone="light-bg" />
            </div>
            <div className={`hidden ${root} dark:inline-flex`} aria-label="tevu">
                <TevuTMarkAdaptive className={LOCKUP_CHILD} />
                <TevuWordmarkSvg className={LOCKUP_CHILD} tone="dark-bg" />
            </div>
        </>
    );
}

/** Lockup for deep navy / gradient panels — always white T + blue wing (not theme-adaptive). */
export function TevuLockupOnDark({ className = '' }: MarkProps) {
    return (
        <div className={lockupRootClass(className)} aria-label="tevu">
            <TevuTMark className={LOCKUP_CHILD} tone="dark-bg" />
            <TevuWordmarkSvg className={LOCKUP_CHILD} tone="dark-bg" />
        </div>
    );
}