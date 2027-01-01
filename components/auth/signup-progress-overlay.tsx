'use client';

import { TevuLockup } from '@/components/brand/tevu-mark';
import type { SignupProgressStage } from '@/lib/auth/signup-progress';

type SignupProgressOverlayProps = {
    stage: SignupProgressStage;
    statusMessage: string;
};

export function SignupProgressOverlay({ stage, statusMessage }: SignupProgressOverlayProps) {
    const busy = stage !== 'complete';

    return (
        <div
            className="fixed inset-0 z-[200] grid place-items-center bg-white/95 px-6 backdrop-blur-sm dark:bg-[#060818]/95"
            data-signup-progress-overlay=""
            data-signup-progress-stage={stage}
            role="dialog"
            aria-modal="true"
            aria-busy={busy}
            aria-labelledby="signup-progress-status"
        >
            <div className="flex w-full max-w-sm flex-col items-center gap-6 text-center">
                <TevuLockup className="h-12 w-auto md:h-14" />
                {busy ? (
                    <span
                        className="inline-block h-10 w-10 animate-spin rounded-full border-[3px] border-primary/25 border-t-primary"
                        aria-hidden
                    />
                ) : (
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-success/15 text-success" aria-hidden>
                        <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                            <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                    </span>
                )}
                <p
                    id="signup-progress-status"
                    role="status"
                    aria-live="polite"
                    className="text-base font-semibold text-[#0e1726] dark:text-white md:text-lg"
                >
                    {statusMessage}
                </p>
            </div>
        </div>
    );
}