'use client';

import { TevuLockupOnDark, TevuLockupOnLight } from '@/components/brand/tevu-mark';
import type { SignupProgressStage } from '@/lib/auth/signup-progress';

const OVERLAY_LOGO_CLASS =
    'mx-auto w-[110px] max-w-[min(100%,110px)] shrink-0 md:w-[min(100%,150px)] md:max-w-[160px]';

type SignupProgressOverlayProps = {
    stage: SignupProgressStage;
    statusMessage: string;
};

export function SignupProgressOverlay({ stage, statusMessage }: SignupProgressOverlayProps) {
    const busy = stage !== 'complete';

    return (
        <div
            className="fixed inset-0 z-[200] grid place-items-center bg-white/90 px-4 backdrop-blur-sm dark:bg-[#060818]/90 sm:px-6"
            data-signup-progress-overlay=""
            data-signup-progress-stage={stage}
            role="dialog"
            aria-modal="true"
            aria-busy={busy}
            aria-labelledby="signup-progress-status"
        >
            <div className="panel flex w-full max-w-md flex-col items-center gap-6 rounded-2xl border border-[#e0e6ed] bg-white px-8 py-10 text-center shadow-lg dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                <span className="inline-flex shrink-0 items-center justify-center" data-signup-progress-lockup="">
                    <TevuLockupOnLight className={`${OVERLAY_LOGO_CLASS} dark:hidden`} />
                    <TevuLockupOnDark className={`${OVERLAY_LOGO_CLASS} hidden dark:inline`} />
                </span>
                {busy ? (
                    <span
                        className="inline-block h-10 w-10 animate-spin rounded-full border-[3px] border-primary/25 border-t-primary"
                        data-signup-progress-spinner=""
                        aria-hidden
                    />
                ) : (
                    <span
                        className="flex h-10 w-10 items-center justify-center rounded-full bg-success/15 text-success"
                        data-signup-progress-success-icon=""
                        aria-hidden
                    >
                        <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                            <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                    </span>
                )}
                <p
                    id="signup-progress-status"
                    role="status"
                    aria-live="polite"
                    className="font-nunito text-base font-semibold text-[#0e1726] dark:text-white md:text-lg"
                >
                    {statusMessage}
                </p>
            </div>
        </div>
    );
}