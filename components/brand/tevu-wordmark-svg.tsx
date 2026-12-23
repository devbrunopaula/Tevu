import { TEVU_BRIGHT_BLUE, TEVU_DEEP_NAVY, TEVU_WHITE } from '@/lib/brand/palette';

type WordmarkProps = {
    className?: string;
    tone: 'light-bg' | 'dark-bg';
};

/**
 * Inline "tevu." wordmark — Nunito Bold, bright blue period (#2889FE).
 * Horizontal bar of the "t" uses bright blue per approved brand.
 */
export function TevuWordmarkSvg({ className = '', tone }: WordmarkProps) {
    const letterFill = tone === 'dark-bg' ? TEVU_WHITE : TEVU_DEEP_NAVY;
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 168 48"
            className={className}
            role="img"
            aria-label="tevu"
            data-tevu-wordmark=""
        >
            <text
                x="0"
                y="38"
                fill={letterFill}
                fontFamily="var(--font-nunito), Nunito, sans-serif"
                fontSize="42"
                fontWeight="700"
                letterSpacing="-0.02em"
            >
                t
            </text>
            <rect x="0" y="11" width="18" height="5.5" rx="1" fill={TEVU_BRIGHT_BLUE} />
            <text
                x="22"
                y="38"
                fill={letterFill}
                fontFamily="var(--font-nunito), Nunito, sans-serif"
                fontSize="42"
                fontWeight="700"
                letterSpacing="-0.02em"
            >
                evu
            </text>
            <text
                x="132"
                y="38"
                fill={TEVU_BRIGHT_BLUE}
                fontFamily="var(--font-nunito), Nunito, sans-serif"
                fontSize="42"
                fontWeight="700"
            >
                .
            </text>
        </svg>
    );
}