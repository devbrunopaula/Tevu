'use client';

import Link from 'next/link';

export function PastDueBanner({
    amountLabel,
    invoiceNumber,
    compact = false,
}: {
    amountLabel?: string | null;
    invoiceNumber?: string | null;
    compact?: boolean;
}) {
    const detail =
        amountLabel && invoiceNumber
            ? `We couldn't collect ${amountLabel} for invoice ${invoiceNumber}. Update your payment method to keep your Fleet subscription active.`
            : "We couldn't collect the latest invoice. Update your payment method to keep your subscription active.";
    return (
        <div
            className={`flex flex-col gap-3 rounded-[10px] border border-[#f5c2c7] bg-[#fff5f5] px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${compact ? '' : 'mb-4'}`}
            data-past-due-banner="true"
            role="alert"
        >
            <div className="flex items-start gap-2">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-danger text-xs font-bold text-danger" aria-hidden="true">
                    !
                </span>
                <div>
                    <p className="text-sm font-bold text-danger">Your payment is past due</p>
                    <p className="mt-0.5 text-[13px] text-[#9b1c1c]">{detail}</p>
                </div>
            </div>
            <Link href="/users/profile?tab=payment-details" className="inline-flex h-9 shrink-0 items-center justify-center rounded-md bg-danger px-4 text-sm font-bold text-white hover:bg-[#d63e47]">
                Update payment method
            </Link>
        </div>
    );
}
