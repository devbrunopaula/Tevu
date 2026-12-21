export const BRUNO_STAGE_SRC = {
    idle: '/assets/images/bruno/bruno-stage1.png',
    listening: '/assets/images/bruno/bruno-stage2.png',
    thinking: '/assets/images/bruno/bruno-stage3.png',
    ready: '/assets/images/bruno/bruno-stage4.png',
} as const;

export type BrunoStage = keyof typeof BRUNO_STAGE_SRC;

/** Iridescent halo hugging the cut-out. Idle is the softest; Ready is the fullest. */
export const BRUNO_GLOW: Record<BrunoStage, string> = {
    idle: 'drop-shadow(0 0 3px rgba(56,189,248,0.55)) drop-shadow(0 0 7px rgba(67,97,238,0.35))',
    listening: 'drop-shadow(0 0 4px #38BDF8) drop-shadow(0 0 9px rgba(67,97,238,0.75)) drop-shadow(0 0 12px rgba(139,92,246,0.45))',
    thinking: 'drop-shadow(0 0 5px #38BDF8) drop-shadow(0 0 10px #4361EE) drop-shadow(0 0 14px #8B5CF6) drop-shadow(0 0 18px rgba(236,72,153,0.55))',
    ready: 'drop-shadow(0 0 6px #38BDF8) drop-shadow(0 0 11px #4361EE) drop-shadow(0 0 16px #8B5CF6) drop-shadow(0 0 20px #EC4899)',
};

type BrunoMascotProps = {
    stage: BrunoStage;
    size: 'launcher' | 'header' | 'reply';
    alt?: string;
};

const SIZE_CLASS = {
    launcher: 'bruno-mascot bruno-mascot-launcher',
    header: 'bruno-mascot h-[70px] w-auto',
    reply: 'bruno-mascot h-[52px] w-auto',
} as const;

export function BrunoMascot({ stage, size, alt = '' }: BrunoMascotProps) {
    return (
        <img
            src={BRUNO_STAGE_SRC[stage]}
            alt={alt}
            draggable={false}
            data-bruno-stage={stage}
            className={SIZE_CLASS[size]}
            style={{ filter: BRUNO_GLOW[stage] }}
        />
    );
}
