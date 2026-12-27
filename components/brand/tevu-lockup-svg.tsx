import {
    TEVU_LOCKUP_E_PATH,
    TEVU_LOCKUP_REG_PATH,
    TEVU_LOCKUP_U_PATH,
    TEVU_LOCKUP_V_PATH,
    TEVU_LOCKUP_VIEWBOX,
} from '@/lib/brand/option-b-lockup-geometry';
import { TEVU_T_POLYGON, TEVU_WING_POLYGON } from '@/lib/brand/option1-geometry';
import { TEVU_BRIGHT_BLUE, TEVU_DEEP_NAVY, TEVU_WHITE } from '@/lib/brand/palette';

type LockupProps = {
    className?: string;
    tone: 'light-bg' | 'dark-bg';
};

/** Balance Tailwind w-* / h-* so the SVG scales crisply without a stray layout box. */
export function tevuLockupClassName(className = '') {
    const trimmed = className.trim();
    const hasWidth = /\bw-/.test(trimmed);
    const hasHeight = /\bh-/.test(trimmed);
    const balance: string[] = [];
    if (hasWidth && !hasHeight) {
        balance.push('h-auto');
    }
    if (hasHeight && !hasWidth) {
        balance.push('w-auto');
    }
    if (!hasWidth && !hasHeight) {
        balance.push('h-9', 'w-auto');
    }
    return ['max-w-full shrink-0', ...balance, trimmed].filter(Boolean).join(' ');
}

/** Official Option B horizontal lockup: geometric T + evu® (single SVG, no double-T). */
export function TevuLockupSvg({ className = '', tone }: LockupProps) {
    const letterFill = tone === 'dark-bg' ? TEVU_WHITE : TEVU_DEEP_NAVY;
    const rootClass = tevuLockupClassName(className);

    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox={TEVU_LOCKUP_VIEWBOX}
            preserveAspectRatio="xMidYMid meet"
            className={rootClass}
            role="img"
            aria-label="Tevu"
            data-tevu-lockup=""
        >
            <polygon points={TEVU_T_POLYGON} fill={letterFill} />
            <polygon points={TEVU_WING_POLYGON} fill={TEVU_BRIGHT_BLUE} />
            <path d={TEVU_LOCKUP_E_PATH} fill={letterFill} />
            <path d={TEVU_LOCKUP_V_PATH} fill={letterFill} />
            <path d={TEVU_LOCKUP_U_PATH} fill={letterFill} />
            <path d={TEVU_LOCKUP_REG_PATH} fill={letterFill} fillOpacity={0.82} />
        </svg>
    );
}