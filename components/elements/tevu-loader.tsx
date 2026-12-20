type TevuLoaderSize = 'sm' | 'md' | 'lg';

export type TevuLoaderProps = {
    size?: TevuLoaderSize;
    /** Accessible loading text; screen-reader only unless `labelBelow` is true. */
    label?: string;
    /** When true and `label` is set, shows subtle visible text under the spinner. */
    labelBelow?: boolean;
    /** Wrap in a centered panel-friendly container (default for tab/panel loads). */
    centered?: boolean;
    className?: string;
};

const SIZE_CLASS: Record<TevuLoaderSize, string> = {
    sm: 'h-4 w-4 border-2',
    md: 'h-8 w-8 border-2',
    lg: 'h-12 w-12 border-[3px]',
};

export function TevuLoader({ size = 'md', label = 'Loading', labelBelow = false, centered = true, className = '' }: TevuLoaderProps) {
    const spinner = (
        <span
            className={`inline-flex animate-spin rounded-full border-primary border-l-transparent ${SIZE_CLASS[size]}`}
            aria-hidden="true"
        />
    );

    const status = (
        <div role="status" className={`inline-flex flex-col items-center gap-3 ${className}`.trim()}>
            {spinner}
            {label ? <span className={labelBelow ? 'text-sm text-white-dark' : 'sr-only'}>{label}</span> : null}
        </div>
    );

    if (!centered) {
        return status;
    }

    return <div className="panel grid min-h-[12rem] place-content-center">{status}</div>;
}