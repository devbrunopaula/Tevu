import { TEVU_DEEP_NAVY, TEVU_WHITE } from '@/lib/brand/palette';

type WordmarkProps = {
    className?: string;
    tone: 'light-bg' | 'dark-bg';
};

/** Inline `tevu` wordmark in Nunito Bold — no decorative period or crossbar overlays. */
export function TevuWordmarkSvg({ className = '', tone }: WordmarkProps) {
    const letterFill = tone === 'dark-bg' ? TEVU_WHITE : TEVU_DEEP_NAVY;
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 92 46"
            className={className}
            role="img"
            aria-label="tevu"
            data-tevu-wordmark=""
        >
            <text
                x="0"
                y="36"
                fill={letterFill}
                fontFamily="var(--font-nunito), Nunito, sans-serif"
                fontSize="40"
                fontWeight="700"
                letterSpacing="-0.02em"
            >
                tevu
            </text>
        </svg>
    );
}