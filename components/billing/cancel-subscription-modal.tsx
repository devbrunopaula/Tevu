'use client';

import { BillingModal } from '@/components/billing/billing-modal';
import { BillingNote } from '@/components/billing/billing-note';
import { useState } from 'react';

const REASONS = ['Too expensive', 'Missing features', 'Switching to another tool', 'Not using it enough', 'Other'] as const;

export function CancelSubscriptionModal({
    open,
    planLabel,
    accessEnds,
    onClose,
    onConfirm,
}: {
    open: boolean;
    planLabel: string;
    accessEnds: string;
    onClose: () => void;
    onConfirm: (reason: string) => Promise<void>;
}) {
    const [reason, setReason] = useState<(typeof REASONS)[number]>('Too expensive');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const confirm = async () => {
        setBusy(true);
        setError('');
        try {
            await onConfirm(reason);
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not cancel the subscription.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <BillingModal open={open} title="Cancel subscription" subtitle={planLabel} onClose={onClose}>
            <label className="mb-1 block text-[13px] font-semibold text-[#515365]" htmlFor="cancel-reason">
                Why are you canceling?
            </label>
            <select id="cancel-reason" className="form-select" value={reason} onChange={(event) => setReason(event.target.value as (typeof REASONS)[number])}>
                {REASONS.map((item) => (
                    <option key={item} value={item}>
                        {item}
                    </option>
                ))}
            </select>
            <div className="mt-2">
                <BillingNote>Tap the dropdown to choose a reason for canceling.</BillingNote>
            </div>
            <div className="mt-4 rounded-lg border border-[#f3d7a1] bg-[#fff9ed] p-3 text-[13px] text-[#8a5a00]">
                <p className="font-bold">Your access ends on {accessEnds}</p>
                <p className="mt-1">You can keep using Tevu until then. You won&apos;t be charged again, and you can reactivate anytime before your access ends.</p>
            </div>
            {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
            <div className="mt-4 flex justify-end gap-2">
                <button type="button" className="h-10 rounded-lg bg-primary px-4 text-sm font-bold text-white" onClick={onClose}>
                    Keep plan
                </button>
                <button type="button" className="h-10 rounded-lg border border-[#f0b8c0] px-4 text-sm font-bold text-danger disabled:opacity-60" disabled={busy} onClick={() => void confirm()}>
                    {busy ? 'Canceling…' : 'Cancel at period end'}
                </button>
            </div>
        </BillingModal>
    );
}
