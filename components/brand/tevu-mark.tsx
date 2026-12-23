import { TevuTMarkAdaptive } from '@/components/brand/tevu-t-mark';
import { TevuWordmarkSvg } from '@/components/brand/tevu-wordmark-svg';

type MarkProps = {
    className?: string;
};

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
    return (
        <>
            <div className={`inline-flex items-center gap-3 dark:hidden ${className}`} aria-label="tevu">
                <TevuTMarkAdaptive className="h-9 w-auto shrink-0" />
                <TevuWordmarkSvg className="h-9 w-auto" tone="light-bg" />
            </div>
            <div className={`hidden items-center gap-3 dark:inline-flex ${className}`} aria-label="tevu">
                <TevuTMarkAdaptive className="h-9 w-auto shrink-0" />
                <TevuWordmarkSvg className="h-9 w-auto" tone="dark-bg" />
            </div>
        </>
    );
}

export function TevuLockupOnDark({ className = '' }: MarkProps) {
    return (
        <div className={`inline-flex items-center gap-3 ${className}`} aria-label="tevu">
            <TevuTMarkAdaptive className="h-9 w-auto shrink-0" />
            <TevuWordmarkSvg className="h-9 w-auto" tone="dark-bg" />
        </div>
    );
}