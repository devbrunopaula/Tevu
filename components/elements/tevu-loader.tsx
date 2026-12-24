import { TevuTMark, TevuTMarkAdaptive } from '@/components/brand/tevu-t-mark';

type TevuLoaderSize = 'sm' | 'md' | 'lg';

export type TevuLoaderProps = {
    size?: TevuLoaderSize;
    /** Accessible loading text; screen-reader only unless `labelBelow` is true. */
    label?: string;
    /** When true and `label` is set, shows subtle visible text under the mark. */
    labelBelow?: boolean;
    /** Center horizontally and vertically inside the main content body (excluding sidebar and top nav). */
    centered?: boolean;
    /** Full-viewport shell used at launch and during theme hydration. */
    fullscreen?: boolean;
    className?: string;
};

const MARK_SIZE_CLASS: Record<TevuLoaderSize, string> = {
    sm: 'h-4 w-auto',
    md: 'h-10 w-auto',
    lg: 'h-16 w-auto',
};

export function TevuLoader({
    size = 'md',
    label = 'Loading',
    labelBelow = false,
    centered = true,
    fullscreen = false,
    className = '',
}: TevuLoaderProps) {
    const mark = fullscreen ? (
        <TevuTMark animated tone="dark-bg" className={MARK_SIZE_CLASS[size]} />
    ) : (
        <TevuTMarkAdaptive animated className={MARK_SIZE_CLASS[size]} />
    );

    const status = (
        <div role="status" className={`inline-flex flex-col items-center gap-3 ${className}`.trim()} data-tevu-loader="">
            {mark}
            {label ? <span className={labelBelow ? 'text-sm text-white-dark' : 'sr-only'}>{label}</span> : null}
        </div>
    );

    if (fullscreen) {
        return (
            <div className="fixed inset-0 z-[60] grid h-full w-full place-items-center bg-[#001C56]">
                {status}
            </div>
        );
    }

    if (!centered) {
        return status;
    }

    return (
        <div className="grid min-h-[calc(100dvh-7rem)] w-full flex-1 place-items-center">
            {status}
        </div>
    );
}
