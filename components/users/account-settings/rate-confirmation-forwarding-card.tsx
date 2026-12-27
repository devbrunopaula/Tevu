'use client';

import IconCircleCheck from '@/components/icon/icon-circle-check';
import IconCopy from '@/components/icon/icon-copy';
import { TevuLoader } from '@/components/elements/tevu-loader';
import {
    canSeeRateConfirmationForwarding,
    copyTextToClipboard,
    rateConfirmationForwardingEmailFromToken,
} from '@/lib/account/rate-confirmation-forwarding';
import { fetchRateConfirmationForwardingToken } from '@/lib/account/rate-confirmation-forwarding-client';
import type { AppRole } from '@/lib/auth/access';
import { useEffect, useState } from 'react';

const COPIED_FEEDBACK_MS = 2000;

type RateConfirmationForwardingCardProps = {
    tenantId: string;
    role: AppRole;
    /** When true, renders as a section inside the company profile panel (no nested panel chrome). */
    embedded?: boolean;
    panelClassName?: string;
};

export function RateConfirmationForwardingCard({ tenantId, role, embedded = false, panelClassName }: RateConfirmationForwardingCardProps) {
    const [loading, setLoading] = useState(canSeeRateConfirmationForwarding(role));
    const [forwardingEmail, setForwardingEmail] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        if (!canSeeRateConfirmationForwarding(role)) {
            setLoading(false);
            return;
        }
        let cancelled = false;
        setLoading(true);
        void (async () => {
            const result = await fetchRateConfirmationForwardingToken(tenantId);
            if (cancelled) {
                return;
            }
            if (result.ok) {
                setForwardingEmail(rateConfirmationForwardingEmailFromToken(result.token));
            }
            setLoading(false);
        })();
        return () => {
            cancelled = true;
        };
    }, [role, tenantId]);

    useEffect(() => {
        if (!copied) {
            return;
        }
        const timer = window.setTimeout(() => setCopied(false), COPIED_FEEDBACK_MS);
        return () => window.clearTimeout(timer);
    }, [copied]);

    if (!canSeeRateConfirmationForwarding(role)) {
        return null;
    }
    const shellClass = embedded
        ? 'border-t border-[#ebedf2] pt-5 dark:border-[#1b2e4b]'
        : panelClassName ?? 'panel h-full';

    if (loading) {
        return (
            <div className={shellClass} data-rate-confirmation-forwarding>
                <TevuLoader label="Loading forwarding address" />
            </div>
        );
    }
    if (!forwardingEmail) {
        return null;
    }

    const copyAddress = async () => {
        const ok = await copyTextToClipboard(forwardingEmail);
        if (ok) {
            setCopied(true);
        }
    };

    return (
        <div className={`${shellClass}${embedded ? '' : ' flex h-full flex-col'}`} data-rate-confirmation-forwarding>
            <h5 className="mb-1 text-lg font-semibold text-black dark:text-white-light">Rate Confirmation Email Forwarding</h5>
            <p className="mb-4 text-sm text-white-dark">Forward rate confirmation PDFs to this address to automatically create loads and attach the PDF.</p>
            <label htmlFor="rate-confirmation-forwarding-address" className="mb-2 text-sm font-semibold text-black dark:text-white-light">
                Company Forwarding Email
            </label>
            <div className="flex min-w-0">
                <input
                    id="rate-confirmation-forwarding-address"
                    readOnly
                    className="form-input min-h-[44px] flex-1 cursor-default bg-[#f1f2f3] ltr:rounded-r-none rtl:rounded-l-none dark:bg-[#1b2e4b]"
                    value={forwardingEmail}
                    aria-label="Rate confirmation forwarding email"
                />
                <button
                    type="button"
                    className="btn btn-primary min-h-[44px] shrink-0 gap-1.5 ltr:rounded-l-none rtl:rounded-r-none"
                    onClick={() => void copyAddress()}
                >
                    {copied ? (
                        <>
                            <IconCircleCheck className="h-4 w-4 shrink-0" />
                            Copied
                        </>
                    ) : (
                        <>
                            <IconCopy className="h-4 w-4 shrink-0" />
                            Copy
                        </>
                    )}
                </button>
            </div>
            <p className="mt-2 text-xs text-white-dark">Forward the PDF from your email app to this company address.</p>
            <div className="mt-4 text-sm text-white-dark">
                <p className="font-semibold text-black dark:text-white-light">How it works</p>
                <ol className="mt-2 space-y-1">
                    <li>1. Open the rate confirmation in your email app.</li>
                    <li>2. Forward it as a PDF attachment to your company address above.</li>
                    <li>3. Tevu reads the PDF and creates the load as Booked for your review.</li>
                </ol>
            </div>
        </div>
    );
}