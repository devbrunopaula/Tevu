import type { CSSProperties } from 'react';
import { TevuTMarkAdaptive } from '@/components/brand/tevu-t-mark';
import { TEVU_LOADER_SURFACE_DARK, TEVU_LOADER_SURFACE_LIGHT } from '@/lib/brand/palette';

type TevuLoaderSize = 'sm' | 'md' | 'lg';

export type TevuLoaderProps = {
    size?: TevuLoaderSize;
    /** Accessible loading text; screen-reader only unless `labelBelow` is true. */
    label?: string;
    /** When true and `label` is set, shows subtle visible text under the mark. */
    labelBelow?: boolean;
    /** Wrap in a centered panel-friendly container (default for tab/panel loads). */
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
    const mark = <TevuTMarkAdaptive animated className={MARK_SIZE_CLASS[size]} />;

    const status = (
        <div role="status" className={`inline-flex flex-col items-center gap-3 ${className}`.trim()} data-tevu-loader="">
            {mark}
            {label ? <span className={labelBelow ? 'text-sm text-white-dark' : 'sr-only'}>{label}</span> : null}
        </div>
    );

    if (fullscreen) {
        return (
            <div
                className="fixed inset-0 z-[60] grid place-content-center bg-white dark:bg-[#001C56]"
                style={
                    {
                        '--tevu-loader-surface-light': TEVU_LOADER_SURFACE_LIGHT,
                        '--tevu-loader-surface-dark': TEVU_LOADER_SURFACE_DARK,
                    } as CSSProperties
                }
            >
                {status}
            </div>
        );
    }

    if (!centered) {
        return status;
    }

    return <div className="panel grid min-h-[12rem] place-content-center">{status}</div>;
}