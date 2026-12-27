import { TevuLockupSvg } from '@/components/brand/tevu-lockup-svg';
import { TevuTMarkAdaptive } from '@/components/brand/tevu-t-mark';

type MarkProps = {
    className?: string;
};

export function TevuIcon({ className = '' }: MarkProps) {
    return <TevuTMarkAdaptive className={className} />;
}

/** @deprecated Prefer `TevuLockup` — Option B uses one lockup SVG, not a separate wordmark. */
export function TevuWordmark({ className = '' }: MarkProps) {
    return <TevuLockup className={className} />;
}

export function TevuHorizontalLockup({ className = '' }: MarkProps) {
    return (
        <span className="inline-flex shrink-0 items-center" data-tevu-lockup-wrap>
            <TevuLockupSvg className={`dark:hidden ${className}`} tone="light-bg" />
            <TevuLockupSvg className={`hidden dark:inline ${className}`} tone="dark-bg" />
        </span>
    );
}

export function TevuLockup({ className = '' }: MarkProps) {
    return <TevuHorizontalLockup className={className} />;
}

/** Lockup for deep navy / gradient panels — always white T + blue wing (not theme-adaptive). */
export function TevuLockupOnDark({ className = '' }: MarkProps) {
    return <TevuLockupSvg className={className} tone="dark-bg" />;
}

/** Lockup for white / light marketing surfaces — always Deep Navy T + blue wing (not theme-adaptive). */
export function TevuLockupOnLight({ className = '' }: MarkProps) {
    return <TevuLockupSvg className={className} tone="light-bg" />;
}