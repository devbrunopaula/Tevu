import {
    TEVU_LOCKUP_E_PATH,
    TEVU_LOCKUP_REG_PATH,
    TEVU_LOCKUP_U_PATH,
    TEVU_LOCKUP_V_PATH,
    TEVU_LOCKUP_VIEWBOX,
} from '@/lib/brand/option-b-lockup-geometry';
import { TEVU_DEEP_NAVY, TEVU_WHITE } from '@/lib/brand/palette';

type WordmarkProps = {
    className?: string;
    tone: 'light-bg' | 'dark-bg';
};

/** Outlined `evu®` only (no T) — for rare cases that need the suffix without the mark. */
export function TevuWordmarkSvg({ className = '', tone }: WordmarkProps) {
    const letterFill = tone === 'dark-bg' ? TEVU_WHITE : TEVU_DEEP_NAVY;
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox={TEVU_LOCKUP_VIEWBOX}
            className={className}
            role="img"
            aria-label="evu"
            data-tevu-wordmark=""
        >
            <path d={TEVU_LOCKUP_E_PATH} fill={letterFill} />
            <path d={TEVU_LOCKUP_V_PATH} fill={letterFill} />
            <path d={TEVU_LOCKUP_U_PATH} fill={letterFill} />
            <path d={TEVU_LOCKUP_REG_PATH} fill={letterFill} fillOpacity={0.82} />
        </svg>
    );
}