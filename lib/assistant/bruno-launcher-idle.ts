import type { BrunoStage } from '@/components/assistant/bruno-mascot';

/** Transparent cut-outs cycled on the closed launcher (thinking excluded). */
export const BRUNO_LAUNCHER_IDLE_POSES = ['idle', 'listening', 'ready'] as const;

export type BrunoLauncherIdlePose = (typeof BRUNO_LAUNCHER_IDLE_POSES)[number];

export function isBrunoLauncherIdlePose(stage: BrunoStage): stage is BrunoLauncherIdlePose {
    return (BRUNO_LAUNCHER_IDLE_POSES as readonly string[]).includes(stage);
}

/** 8–12 seconds between pose cross-fades. */
export function brunoNextPoseDelayMs(random = Math.random): number {
    return 8_000 + Math.floor(random() * 4_000);
}

/** 4–6 seconds between natural blinks. */
export function brunoNextBlinkDelayMs(random = Math.random): number {
    return 4_000 + Math.floor(random() * 2_000);
}

/** ~14 seconds between playful micro-gestures. */
export const BRUNO_LAUNCHER_MICRO_GESTURE_MS = 14_000;

export function brunoNextLauncherPose(current: BrunoLauncherIdlePose, random = Math.random): BrunoLauncherIdlePose {
    const choices = BRUNO_LAUNCHER_IDLE_POSES.filter((pose) => pose !== current);
    return choices[Math.floor(random() * choices.length)] ?? 'idle';
}