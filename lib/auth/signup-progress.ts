/**
 * Signup submit progress stages — keyed to real async work in the signup form.
 */

export const SIGNUP_PROGRESS_TOAST_ID = 'tevu-signup-progress';

export const SIGNUP_COMPLETE_REDIRECT_DELAY_MS = 1500;

export type SignupProgressStage = 'creating' | 'workspace' | 'complete';

export type SignupStageMessageKey = 'signup_progress_creating' | 'signup_progress_workspace' | 'signup_progress_complete';

export function signupStageMessageKey(stage: SignupProgressStage): SignupStageMessageKey {
    if (stage === 'workspace') {
        return 'signup_progress_workspace';
    }
    if (stage === 'complete') {
        return 'signup_progress_complete';
    }
    return 'signup_progress_creating';
}

/** Workspace prep runs only when the user has a live session and verified email (skip confirm-email path). */
export function signupNeedsWorkspaceStage(session: boolean, emailConfirmed: boolean): boolean {
    return session && emailConfirmed;
}

export function delayMs(ms: number, abortSignal?: { aborted: boolean }): Promise<void> {
    if (ms <= 0) {
        return Promise.resolve();
    }
    return new Promise((resolve) => {
        const timer = setTimeout(() => resolve(), ms);
        const check = () => {
            if (abortSignal?.aborted) {
                clearTimeout(timer);
                resolve();
            }
        };
        check();
    });
}