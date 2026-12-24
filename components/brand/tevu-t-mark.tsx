import {
    TEVU_MARK_VIEWBOX,
    TEVU_T_POLYGON,
    TEVU_T_STEM_POLYGON,
    TEVU_T_TOP_BAR_POLYGON,
    TEVU_WING_POLYGON,
} from '@/lib/brand/option1-geometry';
import { TEVU_BRIGHT_BLUE, TEVU_DEEP_NAVY, TEVU_WHITE } from '@/lib/brand/palette';

export type TevuTMarkProps = {
    className?: string;
    /** Navy T on light surfaces; white T on deep navy / dark mode. */
    tone?: 'light-bg' | 'dark-bg';
    /** Draw-loop for loaders; static crisp mark when false. */
    animated?: boolean;
    title?: string;
};

export function TevuTMark({ className = '', tone = 'light-bg', animated = false, title }: TevuTMarkProps) {
    const tFill = tone === 'dark-bg' ? TEVU_WHITE : TEVU_DEEP_NAVY;
    const rootClass = [animated ? 'tevu-loader-animated' : '', className].filter(Boolean).join(' ');

    if (animated) {
        return (
            <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox={TEVU_MARK_VIEWBOX}
                width={221.59}
                height={210}
                preserveAspectRatio="xMidYMid meet"
                className={rootClass}
                role={title ? 'img' : undefined}
                aria-hidden={title ? undefined : true}
                aria-label={title}
                data-tevu-t-mark="animated"
            >
                <g className="tevu-loader-layer-top">
                    <polygon points={TEVU_T_TOP_BAR_POLYGON} fill={tFill} />
                </g>
                <g className="tevu-loader-layer-stem">
                    <polygon points={TEVU_T_STEM_POLYGON} fill={tFill} />
                </g>
                <g className="tevu-loader-layer-wing">
                    <polygon points={TEVU_WING_POLYGON} fill={TEVU_BRIGHT_BLUE} />
                </g>
            </svg>
        );
    }

    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox={TEVU_MARK_VIEWBOX}
            width={221.59}
            height={210}
            preserveAspectRatio="xMidYMid meet"
            className={rootClass}
            role={title ? 'img' : undefined}
            aria-hidden={title ? undefined : true}
            aria-label={title}
            data-tevu-t-mark="static"
        >
            <polygon points={TEVU_T_POLYGON} fill={tFill} />
            <polygon points={TEVU_WING_POLYGON} fill={TEVU_BRIGHT_BLUE} />
        </svg>
    );
}

/** Theme-aware mark: navy T in light mode, white T in `.dark`. */
export function TevuTMarkAdaptive({ className = '', animated = false }: Omit<TevuTMarkProps, 'tone'>) {
    return (
        <>
            <TevuTMark className={`block dark:hidden ${className}`} tone="light-bg" animated={animated} />
            <TevuTMark className={`hidden dark:block ${className}`} tone="dark-bg" animated={animated} />
        </>
    );
}