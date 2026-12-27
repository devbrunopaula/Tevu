/** Eased upload ring progress while the request is in flight (caps below completion). */
export const AVATAR_UPLOAD_PROGRESS_CAP = 90;
export const AVATAR_UPLOAD_PROGRESS_TAU_MS = 1600;

export function easedInflightProgress(elapsedMs: number): number {
    const t = Math.max(0, elapsedMs);
    const value = AVATAR_UPLOAD_PROGRESS_CAP * (1 - Math.exp(-t / AVATAR_UPLOAD_PROGRESS_TAU_MS));
    return Math.min(AVATAR_UPLOAD_PROGRESS_CAP, value);
}

export function ringStrokeDashoffset(progressPercent: number, circumference: number): number {
    const clamped = Math.min(100, Math.max(0, progressPercent));
    return circumference * (1 - clamped / 100);
}