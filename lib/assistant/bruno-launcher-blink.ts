import type { BrunoLauncherIdlePose } from '@/lib/assistant/bruno-launcher-idle';

/** Pixel-measured via `node scripts/measure-bruno-eyes.mjs` (connected components, y 112–156). */
export type BrunoMeasuredEye = {
    cx: number;
    cy: number;
    rx: number;
    ry: number;
};

export type BrunoPoseBlinkSpec = {
    width: number;
    height: number;
    skin: string;
    left: BrunoMeasuredEye;
    right: BrunoMeasuredEye;
};

export const BRUNO_LAUNCHER_BLINK: Record<BrunoLauncherIdlePose, BrunoPoseBlinkSpec> = {
    idle: {
        width: 216,
        height: 363,
        skin: '#e4d1c0',
        left: { cx: 96, cy: 144.5, rx: 14.5, ry: 13.9 },
        right: { cx: 156, cy: 136.6, rx: 10.8, ry: 14.2 },
    },
    listening: {
        width: 235,
        height: 363,
        skin: '#d1bcab',
        left: { cx: 112.5, cy: 143.7, rx: 14.5, ry: 18.1 },
        right: { cx: 169.5, cy: 131.5, rx: 10, ry: 16.4 },
    },
    ready: {
        width: 275,
        height: 363,
        skin: '#d0baac',
        left: { cx: 107, cy: 124.2, rx: 12, ry: 14.1 },
        right: { cx: 168.5, cy: 134.6, rx: 13.3, ry: 14.2 },
    },
};

export const BRUNO_BLINK_LASH = '#2b1e16';

export function brunoBlinkLashPath(eye: BrunoMeasuredEye): string {
    const leftX = eye.cx - eye.rx * 0.82;
    const rightX = eye.cx + eye.rx * 0.82;
    const lidY = eye.cy - eye.ry * 0.15;
    const dipY = eye.cy + eye.ry * 0.55;
    return `M ${leftX} ${lidY} Q ${eye.cx} ${dipY} ${rightX} ${lidY}`;
}