'use client';

import { AddPaymentMethodModal } from '@/components/billing/add-payment-method-modal';
import { BillingNote } from '@/components/billing/billing-note';
import { CancelSubscriptionModal } from '@/components/billing/cancel-subscription-modal';
import { ChangePlanModal } from '@/components/billing/change-plan-modal';
import { PastDueBanner } from '@/components/billing/past-due-banner';
import { RestrictedBillingNotice } from '@/components/billing/restricted-billing-notice';
import TruckShareGateModal from '@/components/billing/truck-share-gate-modal';
import { formatBillingDate, planByTier, type SubscriptionPlanTier, type SubscriptionSnapshot } from '@/lib/billing/subscription';
import { trialDaysRemaining } from '@/lib/billing/trial-banner';
import { toast } from '@/lib/ui/toast';
import { useCallback, useEffect, useState } from 'react';

type Overview = {
    yearlyEnabled: boolean;
    plan: SubscriptionPlanTier | null;
    status: string | null;
    trialEndsAt: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    usage: { trucks: number; drivers: number; truckLimit: number | null; driverLimit: number | null };
    invoices: Array<{ id: string; number: string | null; date: string | null; amountCents: number; status: string }>;
    defaultMethod: { last4: string } | null;
};

function money(cents: number) {
    return `$${(cents / 100).toFixed(2)}`;
}

function statusBadge(status: string | null, cancelAtPeriodEnd: boolean) {
    if (cancelAtPeriodEnd) {
        return { label: 'Canceling', className: 'bg-warning-light text-[#b45309]' };
    }
    if (status === 'trialing') {
        return { label: 'Trialing', className: 'bg-primary/10 text-primary' };
    }
    if (status === 'active') {
        return { label: 'Active', className: 'bg-[#16a34a]/10 text-[#15803d]' };
    }
    if (status === 'past_due') {
        return { label: 'Past due', className: 'bg-danger-light text-danger' };
    }
    if (status === 'canceled') {
        return { label: 'Canceled', className: 'bg-[#ebedf2] text-[#3b3f5c]' };
    }
    return { label: 'No plan', className: 'bg-[#ebedf2] text-[#3b3f5c]' };
}

const WIDTH_CLASS = ['w-0', 'w-[10%]', 'w-[20%]', 'w-[30%]', 'w-[40%]', 'w-1/2', 'w-[60%]', 'w-[70%]', 'w-[80%]', 'w-[90%]', 'w-full'] as const;

function UsageBar({ label, used, limit }: { label: string; used: number; limit: number | null }) {
    const pct = limit && limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : used > 0 ? 100 : 0;
    const widthClass = WIDTH_CLASS[Math.min(10, Math.round(pct / 10))] ?? 'w-0';
    return (
        <div className="min-w-[140px] flex-1">
            <div className="mb-1 flex items-center justify-between text-[12px] text-[#515365]">
                <span>{label}</span>
                <span className="font-semibold text-[#0e1726]">{limit == null ? `${used}` : `${used} of ${limit}`}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[#e6ebf5]">
                <div className={`h-full rounded-full bg-primary ${widthClass}`} />
            </div>
        </div>
    );
}

export function SubscriptionPanel({
    subscription,
    tenantId = null,
    canManage = true,
    companyName = 'Your company',
}: {
    subscription: SubscriptionSnapshot;
    notice?: unknown;
    tenantId?: string | null;
    canManage?: boolean;
    companyName?: string;
}) {
    const [overview, setOverview] = useState<Overview | null>(null);
    const [changeOpen, setChangeOpen] = useState(false);
    const [cancelOpen, setCancelOpen] = useState(false);
    const [gateOpen, setGateOpen] = useState(false);
    const [addCardOpen, setAddCardOpen] = useState(false);
    const [pendingPlan, setPendingPlan] = useState<SubscriptionPlanTier | null>(null);

    const refresh = useCallback(async () => {
        const response = await fetch('/api/billing/overview', { cache: 'no-store' });
        if (!response.ok) {
            return;
        }
        setOverview((await response.json()) as Overview);
    }, []);

    useEffect(() => {
        if (canManage) {
            void refresh();
        }
    }, [canManage, refresh]);

    if (!canManage) {
        return <RestrictedBillingNotice />;
    }

    const planTier = overview?.plan ?? subscription.planTier;
    const plan = planTier ? planByTier(planTier) : null;
    const status = overview?.status ?? subscription.status;
    const cancelAtPeriodEnd = overview?.cancelAtPeriodEnd ?? subscription.cancelAtPeriodEnd;
    const trialEndsAt = overview?.trialEndsAt ?? subscription.trialEndsAt;
    const periodEnd = overview?.currentPeriodEnd ?? subscription.currentPeriodEnd;
    const badge = statusBadge(status, cancelAtPeriodEnd);
    const daysLeft = trialDaysRemaining(trialEndsAt);
    const usage = overview?.usage ?? { trucks: 0, drivers: 0, truckLimit: planTier === 'fleet' ? 10 : planTier === 'enterprise' ? null : 1, driverLimit: planTier === 'fleet' ? 10 : planTier === 'enterprise' ? null : 1 };

    const openChange = async () => {
        if (tenantId && status === 'trialing') {
            const setupResponse = await fetch(`/api/onboarding/truck-setup?tenantId=${encodeURIComponent(tenantId)}`, { cache: 'no-store' });
            const setupPayload = (await setupResponse.json().catch(() => null)) as { complete?: boolean } | null;
            if (!setupPayload?.complete) {
                setGateOpen(true);
                return;
            }
        }
        setChangeOpen(true);
    };

    const confirmPlan = async (tier: SubscriptionPlanTier) => {
        const trialOpen = status === 'trialing' && (daysLeft ?? 0) > 0;
        if (!trialOpen && !overview?.defaultMethod) {
            setPendingPlan(tier);
            setChangeOpen(false);
            setAddCardOpen(true);
            return;
        }
        const response = await fetch('/api/billing/plan', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ planTier: tier }),
        });
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        if (!response.ok) {
            if ((payload?.error || '').toLowerCase().includes('payment method')) {
                setPendingPlan(tier);
                setChangeOpen(false);
                setAddCardOpen(true);
                return;
            }
            toast.error(payload?.error || 'Could not change the plan.');
            throw new Error(payload?.error || 'Could not change the plan.');
        }
        toast.success('Plan changed');
        await refresh();
    };

    const saveMethodThenStart = async (paymentMethodId: string, setDefault: boolean) => {
        const response = await fetch('/api/billing/payment-methods', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ paymentMethodId, setDefault }),
        });
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        if (!response.ok) {
            toast.error(payload?.error || 'Could not save the payment method.');
            throw new Error(payload?.error || 'Could not save the payment method.');
        }
        toast.success('Payment method saved');
        await refresh();
        if (pendingPlan) {
            const planResponse = await fetch('/api/billing/plan', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ planTier: pendingPlan }),
            });
            const planPayload = (await planResponse.json().catch(() => null)) as { error?: string } | null;
            if (!planResponse.ok) {
                toast.error(planPayload?.error || 'Could not change the plan.');
                throw new Error(planPayload?.error || 'Could not change the plan.');
            }
            toast.success('Plan changed');
            setPendingPlan(null);
            await refresh();
        }
    };

    const confirmCancel = async (reason: string) => {
        const response = await fetch('/api/billing/cancel', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ reason }),
        });
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        if (!response.ok) {
            toast.error(payload?.error || 'Could not cancel the subscription.');
            throw new Error(payload?.error || 'Could not cancel the subscription.');
        }
        toast.success('Subscription canceled');
        await refresh();
    };

    const reactivate = async () => {
        const response = await fetch('/api/billing/reactivate', { method: 'POST' });
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        if (!response.ok) {
            toast.error(payload?.error || 'Could not reactivate the subscription.');
            return;
        }
        toast.success('Subscription reactivated');
        await refresh();
    };

    const downloadInvoice = async (id: string) => {
        const response = await fetch(`/api/billing/invoices/${encodeURIComponent(id)}/pdf`);
        const payload = (await response.json().catch(() => null)) as { url?: string; error?: string } | null;
        if (!response.ok || !payload?.url) {
            toast.error(payload?.error || 'Could not download the invoice.');
            return;
        }
        window.open(payload.url, '_blank', 'noopener,noreferrer');
    };

    return (
        <div className="space-y-4" data-billing-tab="subscription">
            {status === 'past_due' ? <PastDueBanner /> : null}
            <div className="flex items-start justify-between gap-3">
                <div>
                    <h2 className="text-[22px] font-bold text-[#001c56] dark:text-white">Subscription</h2>
                </div>
                <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary">{companyName}</span>
            </div>

            <section className="rounded-[10px] border border-[#e0e6ed] bg-white p-4 dark:border-[#191e3a] dark:bg-black sm:p-5">
                <div className="mb-3 flex items-center justify-between gap-3">
                    <h3 className="text-base font-bold text-[#001c56] dark:text-white">Current plan</h3>
                    <button type="button" className="hidden h-9 rounded-lg bg-primary px-4 text-sm font-bold text-white sm:inline-flex sm:items-center" onClick={() => void openChange()}>
                        Change plan
                    </button>
                </div>
                <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                    <div>
                        <div className="flex items-center gap-2">
                            <p className="text-[28px] font-extrabold text-[#001c56] dark:text-white">{plan?.name ?? 'No plan'}</p>
                            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${badge.className}`}>{badge.label}</span>
                        </div>
                        <p className="mt-1 text-lg font-bold text-[#0e1726] dark:text-white-light">
                            {plan ? (
                                <>
                                    {plan.priceLabel} <span className="text-sm font-semibold text-[#888ea8]">/ month · Monthly billing</span>
                                </>
                            ) : (
                                'Choose a plan to start'
                            )}
                        </p>
                        <p className="mt-1 text-[13px] text-[#515365]">
                            {status === 'trialing'
                                ? `${daysLeft ?? 0} day${daysLeft === 1 ? '' : 's'} left of 14-day trial`
                                : cancelAtPeriodEnd
                                  ? `Access ends ${formatBillingDate(periodEnd) ?? 'at period end'}`
                                  : status === 'past_due'
                                    ? 'Payment failed'
                                    : status === 'canceled'
                                      ? 'Subscription ended'
                                      : `Next renewal: ${formatBillingDate(periodEnd) ?? 'monthly'}${plan ? ` · ${plan.priceLabel}` : ''}`}
                        </p>
                    </div>
                    <div className="flex w-full flex-col gap-3 sm:flex-row lg:max-w-md">
                        <UsageBar label="Trucks" used={usage.trucks} limit={usage.truckLimit} />
                        <UsageBar label="Driver seats" used={usage.drivers} limit={usage.driverLimit} />
                    </div>
                </div>
                <button type="button" className="mt-4 flex h-10 w-full items-center justify-center rounded-lg bg-primary text-sm font-bold text-white sm:hidden" onClick={() => void openChange()}>
                    Change plan
                </button>
                <div className="mt-3">
                    <BillingNote>You can manage your subscription entirely within Tevu.</BillingNote>
                </div>
            </section>

            <section className="rounded-[10px] border border-[#e0e6ed] bg-white p-4 dark:border-[#191e3a] dark:bg-black sm:p-5">
                <h3 className="mb-3 text-base font-bold text-[#001c56] dark:text-white">Invoices</h3>
                <div className="hidden overflow-x-auto sm:block">
                    <table className="w-full text-left text-[13px]">
                        <thead className="text-[#888ea8]">
                            <tr>
                                <th className="pb-2 font-semibold">Date</th>
                                <th className="pb-2 font-semibold">Invoice number</th>
                                <th className="pb-2 font-semibold">Amount</th>
                                <th className="pb-2 font-semibold">Status</th>
                                <th className="pb-2 font-semibold">Receipt</th>
                            </tr>
                        </thead>
                        <tbody>
                            {(overview?.invoices ?? []).map((invoice) => (
                                <tr key={invoice.id} className="border-t border-[#eef1f6]">
                                    <td className="py-3">{formatBillingDate(invoice.date) ?? '—'}</td>
                                    <td className="py-3">{invoice.number ?? invoice.id}</td>
                                    <td className="py-3 font-semibold">{money(invoice.amountCents)}</td>
                                    <td className="py-3">
                                        <span className="rounded-full bg-[#16a34a]/10 px-2 py-0.5 text-[11px] font-bold capitalize text-[#15803d]">{invoice.status}</span>
                                    </td>
                                    <td className="py-3">
                                        <button type="button" className="font-semibold text-primary" onClick={() => void downloadInvoice(invoice.id)}>
                                            Download PDF
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {(overview?.invoices ?? []).length === 0 ? <p className="py-4 text-sm text-[#888ea8]">No invoices yet.</p> : null}
                </div>
                <div className="space-y-3 sm:hidden">
                    {(overview?.invoices ?? []).length === 0 ? <p className="py-2 text-sm text-[#888ea8]">No invoices yet.</p> : null}
                    {(overview?.invoices ?? []).map((invoice) => (
                        <div key={invoice.id} className="rounded-lg border border-[#eef1f6] p-3">
                            <div className="flex items-center justify-between">
                                <p className="font-semibold">{formatBillingDate(invoice.date) ?? '—'}</p>
                                <span className="rounded-full bg-[#16a34a]/10 px-2 py-0.5 text-[11px] font-bold capitalize text-[#15803d]">{invoice.status}</span>
                            </div>
                            <p className="text-[12px] text-[#888ea8]">{invoice.number ?? invoice.id}</p>
                            <div className="mt-2 flex items-center justify-between">
                                <button type="button" className="font-semibold text-primary" onClick={() => void downloadInvoice(invoice.id)}>
                                    Download PDF
                                </button>
                                <span className="font-semibold">{money(invoice.amountCents)}</span>
                            </div>
                        </div>
                    ))}
                </div>
            </section>

            {cancelAtPeriodEnd ? (
                <section className="flex flex-col gap-3 rounded-[10px] border border-[#e0e6ed] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <p className="font-bold text-[#001c56]">Cancellation scheduled — access ends {formatBillingDate(periodEnd) ?? 'at period end'}</p>
                        <p className="text-[13px] text-[#515365]">No further renewal charges. Reactivate before then to keep your plan.</p>
                    </div>
                    <button type="button" className="h-10 rounded-lg bg-primary px-4 text-sm font-bold text-white" onClick={() => void reactivate()}>
                        Reactivate
                    </button>
                </section>
            ) : status && status !== 'canceled' ? (
                <section className="flex flex-col gap-3 rounded-[10px] border border-[#f5c2c7] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <p className="font-bold text-danger">Cancel subscription</p>
                        <p className="text-[13px] text-[#515365]">
                            Your {plan?.name ?? 'current'} plan will remain available until {formatBillingDate(periodEnd) ?? 'the end of this period'}. You can reactivate before that date.
                        </p>
                    </div>
                    <button type="button" className="h-10 rounded-lg border border-[#f0b8c0] px-4 text-sm font-bold text-danger" onClick={() => setCancelOpen(true)}>
                        Cancel subscription
                    </button>
                </section>
            ) : null}

            <ChangePlanModal
                open={changeOpen}
                currentPlan={planTier}
                companyName={companyName}
                yearlyEnabled={overview?.yearlyEnabled === true}
                defaultLast4={overview?.defaultMethod?.last4 ?? null}
                onClose={() => setChangeOpen(false)}
                onConfirm={confirmPlan}
            />
            <CancelSubscriptionModal
                open={cancelOpen}
                planLabel={`${plan?.name ?? 'Plan'} · ${plan?.monthlyLabel ?? ''}`}
                accessEnds={formatBillingDate(periodEnd) ?? 'the end of this period'}
                onClose={() => setCancelOpen(false)}
                onConfirm={confirmCancel}
            />
            {tenantId ? (
                <TruckShareGateModal
                    open={gateOpen}
                    tenantId={tenantId}
                    onClose={() => setGateOpen(false)}
                    onCompleted={() => {
                        setGateOpen(false);
                        setChangeOpen(true);
                    }}
                />
            ) : null}
            <AddPaymentMethodModal open={addCardOpen} companyName={companyName} onClose={() => setAddCardOpen(false)} onSaved={saveMethodThenStart} />
        </div>
    );
}
