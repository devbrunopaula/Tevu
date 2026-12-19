'use client';

import {
    openBillingSession,
    planButtonState,
    SUBSCRIPTION_PLANS,
    subscriptionDetail,
    subscriptionHeading,
    subscriptionStatusPill,
    type BillingAction,
    type BillingReturnNotice,
    type SubscriptionPlanTier,
    type SubscriptionSnapshot,
} from '@/lib/billing/subscription';
import React, { useState } from 'react';

const PILL_CLASS = {
    success: 'bg-[#16a34a]/10 text-[#15803d] dark:bg-[#16a34a]/20 dark:text-[#86efac]',
    warning: 'bg-warning-light text-[#b45309] dark:bg-warning/20 dark:text-warning',
    danger: 'bg-danger-light text-danger dark:bg-danger/20',
    neutral: 'bg-[#ebedf2] text-[#3b3f5c] dark:bg-[#1b2e4b] dark:text-white-light',
} as const;

const DOT_CLASS = {
    warning: 'bg-[#e2a03f]',
    danger: 'bg-danger',
    neutral: 'bg-[#888ea8]',
} as const;

function StatusDot({ tone }: { tone: keyof typeof PILL_CLASS }) {
    if (tone === 'success') {
        return <img src="/assets/images/subscription-status-dot.svg" alt="" width={7} height={7} aria-hidden="true" />;
    }
    return <span className={`inline-block h-[7px] w-[7px] rounded-full ${DOT_CLASS[tone]}`} aria-hidden="true" />;
}

function PlanCheck() {
    return <img src="/assets/images/subscription-check.svg" alt="" width={20} height={20} className="shrink-0" aria-hidden="true" />;
}

export function SubscriptionPanel({ subscription, notice }: { subscription: SubscriptionSnapshot; notice: BillingReturnNotice | null }) {
    const [pending, setPending] = useState<string | null>(null);
    const [error, setError] = useState('');
    const pill = subscriptionStatusPill(subscription);
    const busy = pending !== null;

    const run = async (key: string, action: BillingAction) => {
        if (busy) {
            return;
        }
        setPending(key);
        setError('');
        const result = await openBillingSession(action);
        if (!result.ok) {
            setPending(null);
            setError(result.error);
            return;
        }
        window.location.assign(result.url);
    };

    return (
        <div>
            {notice ? (
                <p
                    role="status"
                    className={`mb-5 rounded-md border px-4 py-3 text-sm ${
                        notice.tone === 'success'
                            ? 'border-success/30 bg-success-light text-[#0e9f6e] dark:bg-success/10 dark:text-success'
                            : 'border-[#e0e6ed] bg-white text-[#515365] dark:border-[#191e3a] dark:bg-black dark:text-white-dark'
                    }`}
                >
                    {notice.message}
                </p>
            ) : null}
            <section className="flex flex-col gap-4 rounded-lg border border-[#e0e6ed] bg-white px-6 py-4 shadow-[0px_2px_6px_rgba(0,0,0,0.04)] dark:border-[#191e3a] dark:bg-black sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-col gap-1.5">
                    <span className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${PILL_CLASS[pill.tone]}`}>
                        <StatusDot tone={pill.tone} />
                        {pill.label}
                    </span>
                    <h6 className="text-xl font-bold text-black dark:text-white-light">{subscriptionHeading(subscription)}</h6>
                    <p className="text-sm text-white-dark">{subscriptionDetail(subscription)}</p>
                </div>
                <button
                    type="button"
                    className="inline-flex h-10 w-full shrink-0 items-center justify-center rounded-md bg-[#3b3f5c] px-5 text-sm font-semibold text-white transition hover:bg-[#2c3048] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                    onClick={() => void run('portal', { kind: 'portal' })}
                    disabled={busy}
                    aria-busy={pending === 'portal'}
                >
                    {pending === 'portal' ? 'Opening…' : 'Manage Billing'}
                </button>
            </section>
            {error ? (
                <p role="alert" className="mt-4 rounded-md border border-danger/30 bg-danger-light px-4 py-3 text-sm text-danger dark:bg-danger/10">
                    {error}
                </p>
            ) : null}
            <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-3 lg:items-start lg:gap-6 lg:pt-4">
                {SUBSCRIPTION_PLANS.map((plan) => {
                    const state = planButtonState(subscription, plan.tier);
                    const key = `plan:${plan.tier}`;
                    const opening = pending === key;
                    return (
                        <article
                            key={plan.tier}
                            className={`relative flex flex-col rounded-[14px] bg-white dark:bg-black ${
                                plan.highlighted
                                    ? 'border-2 border-primary px-7 pb-7 pt-11 shadow-[0px_10px_12px_rgba(67,97,238,0.14)] lg:-mt-4'
                                    : 'border border-[#e0e6ed] p-7 shadow-[0px_2px_3px_rgba(0,0,0,0.04)] dark:border-[#191e3a]'
                            }`}
                        >
                            {plan.highlighted ? <span className="absolute right-7 top-5 rounded-full bg-[#16a34a] px-3 py-[5px] text-[11px] font-extrabold text-white">MOST POPULAR</span> : null}
                            <h3 className="text-xl font-bold text-black dark:text-white-light">{plan.name}</h3>
                            <p className="mt-2 flex items-baseline gap-1">
                                <span className="text-[40px] font-extrabold leading-none text-black dark:text-white-light">{plan.priceLabel}</span>
                                <span className="text-sm text-white-dark">/monthly</span>
                            </p>
                            <PlanButton
                                tier={plan.tier}
                                label={opening ? 'Opening…' : state.label}
                                disabled={state.disabled || busy}
                                tone={state.tone}
                                action={state.action}
                                busy={opening}
                                onClick={() => {
                                    if (state.action === 'checkout') {
                                        void run(key, { kind: 'checkout', planTier: plan.tier });
                                    } else if (state.action === 'portal') {
                                        void run(key, { kind: 'portal' });
                                    }
                                }}
                            />
                            <h4 className="mt-5 text-[15px] font-bold text-black dark:text-white-light">{plan.checklistHeading}</h4>
                            <ul className="mt-4 flex flex-col gap-3.5">
                                {plan.features.map((feature) => (
                                    <li key={feature} className="flex items-center gap-2.5 text-sm text-[#515365] dark:text-white-dark">
                                        <PlanCheck />
                                        <span>{feature}</span>
                                    </li>
                                ))}
                            </ul>
                        </article>
                    );
                })}
            </div>
        </div>
    );
}

function PlanButton({
    tier,
    label,
    disabled,
    tone,
    action,
    busy,
    onClick,
}: {
    tier: SubscriptionPlanTier;
    label: string;
    disabled: boolean;
    tone: 'current' | 'primary' | 'outline';
    action: 'none' | 'checkout' | 'portal';
    busy: boolean;
    onClick: () => void;
}) {
    const toneClass =
        tone === 'primary'
            ? 'border-primary bg-primary text-white hover:bg-[#3651d8]'
            : tone === 'current'
              ? 'cursor-default border-primary bg-primary/[0.06] text-primary'
              : 'border-[#3b3f5c] bg-white text-[#3b3f5c] hover:bg-[#fafafa] dark:border-white-dark dark:bg-black dark:text-white-light dark:hover:bg-[#1b2e4b]';
    return (
        <button
            type="button"
            className={`mt-4 flex h-[46px] w-full items-center justify-center rounded-lg border-[1.5px] text-[15px] font-bold transition disabled:cursor-not-allowed ${tone === 'current' ? '' : 'disabled:opacity-60'} ${toneClass}`}
            onClick={onClick}
            disabled={disabled}
            aria-busy={busy}
            data-plan={tier}
            data-billing-action={action}
            data-billing-label={label}
        >
            {label}
        </button>
    );
}
