'use client';

import { BillingModal } from '@/components/billing/billing-modal';
import { BillingNote } from '@/components/billing/billing-note';
import { SUBSCRIPTION_PLANS, type SubscriptionPlanTier } from '@/lib/billing/subscription';
import { useEffect, useState } from 'react';

type Preview = {
    amountDueCents: number;
    lines: Array<{ description: string; amountCents: number }>;
    fromPlan: string | null;
    toPlan: string;
};

function money(cents: number) {
    const sign = cents < 0 ? '-' : '';
    return `${sign}$${(Math.abs(cents) / 100).toFixed(2)}`;
}

export function ChangePlanModal({
    open,
    currentPlan,
    companyName,
    yearlyEnabled,
    defaultLast4,
    onClose,
    onConfirm,
}: {
    open: boolean;
    currentPlan: SubscriptionPlanTier | null;
    companyName: string;
    yearlyEnabled: boolean;
    defaultLast4: string | null;
    onClose: () => void;
    onConfirm: (plan: SubscriptionPlanTier) => Promise<void>;
}) {
    const [selected, setSelected] = useState<SubscriptionPlanTier>(currentPlan === 'enterprise' ? 'enterprise' : 'enterprise');
    const [preview, setPreview] = useState<Preview | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!open) {
            return;
        }
        const next = currentPlan === 'enterprise' ? 'fleet' : 'enterprise';
        setSelected(next);
        setError('');
    }, [open, currentPlan]);

    useEffect(() => {
        if (!open || selected === currentPlan) {
            setPreview(null);
            return;
        }
        let cancelled = false;
        void fetch('/api/billing/plan', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ planTier: selected, preview: true }),
        })
            .then(async (response) => {
                const payload = (await response.json().catch(() => null)) as Preview & { error?: string };
                if (!response.ok) {
                    throw new Error(payload?.error || 'Could not preview this plan change.');
                }
                if (!cancelled) {
                    setPreview(payload);
                }
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : 'Could not preview this plan change.');
                }
            });
        return () => {
            cancelled = true;
        };
    }, [open, selected, currentPlan]);

    const confirm = async () => {
        if (selected === currentPlan || busy) {
            return;
        }
        setBusy(true);
        setError('');
        try {
            await onConfirm(selected);
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not change the plan.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <BillingModal open={open} title="Change plan" subtitle={`${companyName} · Choose the plan that fits your business.`} onClose={onClose} wide>
            <div className="mb-4 flex flex-wrap items-center gap-3">
                <div className="inline-flex rounded-lg bg-[#f1f3f7] p-1">
                    <span className="rounded-md bg-white px-3 py-1.5 text-sm font-semibold text-primary shadow-sm">Monthly</span>
                    <button type="button" className="px-3 py-1.5 text-sm font-semibold text-[#888ea8]" disabled={!yearlyEnabled} title={yearlyEnabled ? 'Yearly' : 'Coming soon'}>
                        Yearly {!yearlyEnabled ? <span className="ml-1 rounded-full bg-[#e0e6ed] px-2 py-0.5 text-[10px] font-bold uppercase">Coming soon</span> : null}
                    </button>
                </div>
                {!yearlyEnabled ? <BillingNote>Yearly pricing is coming soon.</BillingNote> : null}
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {SUBSCRIPTION_PLANS.map((plan) => {
                    const current = plan.tier === currentPlan;
                    const active = plan.tier === selected;
                    return (
                        <article key={plan.tier} className={`flex flex-col rounded-[10px] border p-4 ${active ? 'border-2 border-primary' : 'border-[#e0e6ed]'}`}>
                            <div className="flex items-center justify-between gap-2">
                                <h3 className="text-base font-bold text-[#001c56]">{plan.name}</h3>
                                {current ? <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary">Current plan</span> : null}
                                {active && !current ? <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary">Selected</span> : null}
                            </div>
                            <p className="mt-2 text-[28px] font-extrabold leading-none text-[#0e1726]">
                                {plan.priceLabel} <span className="text-sm font-semibold text-[#888ea8]">/ month</span>
                            </p>
                            <ul className="mt-3 flex flex-1 flex-col gap-2 text-[13px] text-[#515365]">
                                {plan.features.map((feature) => (
                                    <li key={feature} className="flex items-start gap-2">
                                        <span className="text-success">✓</span>
                                        <span>{feature}</span>
                                    </li>
                                ))}
                            </ul>
                            <button
                                type="button"
                                className={`mt-4 h-10 rounded-lg text-sm font-bold ${
                                    current ? 'cursor-default bg-[#f1f3f7] text-[#888ea8]' : active ? 'bg-primary text-white' : 'border border-[#e0e6ed] bg-white text-[#515365]'
                                }`}
                                disabled={current}
                                onClick={() => setSelected(plan.tier)}
                            >
                                {current ? 'Current plan' : active ? 'Selected' : `Select ${plan.name}`}
                            </button>
                        </article>
                    );
                })}
            </div>
            {preview && selected !== currentPlan ? (
                <div className="mt-4 rounded-[10px] bg-[#f7f9fc] p-4">
                    <p className="text-sm font-bold text-[#001c56]">
                        Proration preview · {preview.fromPlan ? `${preview.fromPlan[0]?.toUpperCase()}${preview.fromPlan.slice(1)}` : 'Current'} → {selected[0]?.toUpperCase()}
                        {selected.slice(1)}
                    </p>
                    <ul className="mt-2 space-y-1 text-[13px] text-[#515365]">
                        {preview.lines.map((line) => (
                            <li key={`${line.description}-${line.amountCents}`} className="flex justify-between gap-3">
                                <span>{line.description}</span>
                                <span>{money(line.amountCents)}</span>
                            </li>
                        ))}
                    </ul>
                    <div className="mt-3 flex items-center justify-between gap-3">
                        <p className="text-base font-bold text-[#001c56]">You&apos;ll be charged {money(preview.amountDueCents)} today</p>
                        {defaultLast4 ? <p className="text-[13px] text-[#515365]">Card ending in {defaultLast4}</p> : null}
                    </div>
                    <div className="mt-2">
                        <BillingNote>The final amount is shown before you confirm.</BillingNote>
                    </div>
                </div>
            ) : null}
            {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
            <div className="mt-4 flex justify-end gap-2">
                <button type="button" className="h-10 rounded-lg border border-[#e0e6ed] px-4 text-sm font-bold text-[#515365]" onClick={onClose}>
                    Cancel
                </button>
                <button type="button" className="h-10 rounded-lg bg-primary px-4 text-sm font-bold text-white disabled:opacity-60" disabled={busy || selected === currentPlan} onClick={() => void confirm()}>
                    {busy ? 'Saving…' : `Confirm change to ${selected[0]?.toUpperCase()}${selected.slice(1)}`}
                </button>
            </div>
        </BillingModal>
    );
}
