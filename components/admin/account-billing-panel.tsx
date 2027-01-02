'use client';

import AdminNote from '@/components/admin/admin-note';
import StatusPill from '@/components/admin/status-pill';
import {
    cancelSubscriptionAction,
    changePlanBillingAction,
    creditAccountAction,
    extendTrialBillingAction,
    previewPlanAction,
    reactivateSubscriptionAction,
    refundInvoiceAction,
    removePaymentMethodAction,
    setupPaymentAction,
    type BillingActionResult,
} from '@/lib/admin/billing-actions';
import { billingStatusLabel, cardLabel, formatMoney, formatTenantDate, planLabel } from '@/lib/admin/format';
import { toast } from '@/lib/ui/toast';
import { FormEvent, useState } from 'react';

type Invoice = { id: string; number: string | null; status: string | null; amountDue: number; amountPaid: number; pdf: string | null };

type ConfirmState =
    | { kind: 'cancel'; data: FormData }
    | { kind: 'remove-card' }
    | { kind: 'refund'; data: FormData }
    | { kind: 'credit'; data: FormData };

const CONFIRM_COPY: Record<ConfirmState['kind'], { title: string; body: string; action: string }> = {
    cancel: { title: 'Cancel subscription', body: 'This cancels the Stripe test subscription for this account.', action: 'Cancel subscription' },
    'remove-card': { title: 'Remove payment method', body: 'This removes the card on file in Stripe test mode.', action: 'Remove payment method' },
    refund: { title: 'Issue refund', body: 'This sends a refund to the payment processor. The reason is logged.', action: 'Issue refund' },
    credit: { title: 'Issue credit', body: 'This adds an account credit in Stripe test mode. The reason is logged.', action: 'Issue credit' },
};

export default function AccountBillingPanel({
    tenantId,
    plan,
    status,
    trialEndsAt,
    cancelAtPeriodEnd,
    cardBrand,
    cardLast4,
    invoices,
    invoiceError,
    canEdit,
    canRefund,
    canChangePlan,
    canExtendTrial,
    timeZone,
}: {
    tenantId: string;
    plan: string;
    status: string;
    trialEndsAt: string | null;
    cancelAtPeriodEnd: boolean;
    cardBrand: string | null;
    cardLast4: string | null;
    invoices: Invoice[];
    invoiceError: string | null;
    canEdit: boolean;
    canRefund: boolean;
    canChangePlan: boolean;
    canExtendTrial: boolean;
    timeZone: string;
}) {
    const [preview, setPreview] = useState<string | null>(null);
    const [previewNote, setPreviewNote] = useState<string | null>(null);
    const [nextPlan, setNextPlan] = useState(plan);
    const [confirm, setConfirm] = useState<ConfirmState | null>(null);
    const [pending, setPending] = useState(false);
    const hasCard = Boolean(cardBrand && cardLast4);
    const canReactivate = status === 'canceled' || status === 'cancelled' || cancelAtPeriodEnd;

    async function run(action: (data: FormData) => Promise<BillingActionResult>, data: FormData) {
        const result = await action(data);
        if (result.ok) {
            toast.success(result.message);
        } else {
            toast.error(result.error);
        }
        return result.ok;
    }

    async function onPreview() {
        setPreview(null);
        setPreviewNote(null);
        const result = await previewPlanAction(tenantId, nextPlan);
        if (result.ok) {
            setPreview(`${result.message} Amount due: ${formatMoney(result.amountDueCents ?? 0)}.`);
            return;
        }
        if (result.error.startsWith('The Stripe test key')) {
            setPreviewNote(result.error);
            return;
        }
        toast.error(result.error);
    }

    async function onSetupCard() {
        const result = await setupPaymentAction(tenantId);
        if (!result.ok) {
            toast.error(result.error);
            return;
        }
        toast.success('Card setup is ready. Enter the card in Stripe test mode from the customer Payment Element when the publishable key is configured.');
    }

    async function onConfirm() {
        if (!confirm) {
            return;
        }
        setPending(true);
        let ok = false;
        if (confirm.kind === 'cancel') {
            ok = await run(cancelSubscriptionAction, confirm.data);
        } else if (confirm.kind === 'remove-card') {
            const data = new FormData();
            data.set('tenantId', tenantId);
            ok = await run(removePaymentMethodAction, data);
        } else if (confirm.kind === 'refund') {
            ok = await run(refundInvoiceAction, confirm.data);
        } else {
            ok = await run(creditAccountAction, confirm.data);
        }
        setPending(false);
        if (ok) {
            setConfirm(null);
        }
    }

    return (
        <div className="space-y-[10px]">
            <div className="panel">
                <h2 className="mb-3 font-semibold">Billing</h2>
                <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                    <div>
                        <dt className="text-sm text-white-dark">Plan</dt>
                        <dd className="font-semibold">{planLabel(plan)}</dd>
                    </div>
                    <div>
                        <dt className="text-sm text-white-dark">Subscription</dt>
                        <dd>
                            <StatusPill status={status || 'unknown'} label={billingStatusLabel(status)} />
                        </dd>
                    </div>
                    <div>
                        <dt className="text-sm text-white-dark">Trial ends</dt>
                        <dd className="font-semibold">{formatTenantDate(trialEndsAt, timeZone)}</dd>
                    </div>
                    <div>
                        <dt className="text-sm text-white-dark">Renewal</dt>
                        <dd className="font-semibold">{cancelAtPeriodEnd ? 'Cancels at period end' : 'Renews unless canceled'}</dd>
                    </div>
                    <div>
                        <dt className="text-sm text-white-dark">Card</dt>
                        <dd className="font-semibold">{cardLabel(cardBrand, cardLast4)}</dd>
                    </div>
                </dl>
            </div>

            <form
                className="panel space-y-[10px]"
                onSubmit={(event: FormEvent<HTMLFormElement>) => {
                    event.preventDefault();
                    const data = new FormData(event.currentTarget);
                    data.set('tenantId', tenantId);
                    void run(changePlanBillingAction, data);
                }}
            >
                <h2 className="font-semibold">Plan</h2>
                <label className="block text-sm">
                    Change plan
                    <select name="plan" className="form-select mt-1" value={nextPlan} onChange={(event) => setNextPlan(event.target.value)} disabled={!canChangePlan}>
                        <option value="solo">Solo</option>
                        <option value="fleet">Fleet</option>
                        <option value="enterprise">Enterprise</option>
                    </select>
                </label>
                <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn btn-outline-primary" onClick={() => void onPreview()} disabled={!canChangePlan}>
                        Preview proration
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={!canChangePlan} title={canChangePlan ? 'Change plan' : 'Your role cannot change plans'}>
                        Change plan
                    </button>
                </div>
                {preview ? <p className="text-sm">{preview}</p> : null}
                {previewNote ? <AdminNote>{previewNote}</AdminNote> : null}
            </form>

            <form
                className="panel space-y-[10px]"
                onSubmit={(event) => {
                    event.preventDefault();
                    const data = new FormData(event.currentTarget);
                    data.set('tenantId', tenantId);
                    void run(extendTrialBillingAction, data);
                }}
            >
                <h2 className="font-semibold">Trial</h2>
                <div className="flex flex-wrap items-end gap-2">
                    <label className="text-sm">
                        Extend trial
                        <input name="days" type="number" min={1} max={90} defaultValue={7} className="form-input mt-1 w-24" disabled={!canExtendTrial} />
                    </label>
                    <button type="submit" className="btn btn-outline-primary" disabled={!canExtendTrial}>
                        Extend trial
                    </button>
                </div>
            </form>

            <form
                className="panel space-y-[10px]"
                onSubmit={(event) => {
                    event.preventDefault();
                    const data = new FormData(event.currentTarget);
                    data.set('tenantId', tenantId);
                    setConfirm({ kind: 'cancel', data });
                }}
            >
                <h2 className="font-semibold">Cancel/Reactivate</h2>
                <label className="block text-sm">
                    Cancel reason
                    <input name="reason" required className="form-input mt-1" disabled={!canEdit} />
                </label>
                <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="immediately" value="yes" disabled={!canEdit} />
                    Cancel immediately
                </label>
                <div className="flex flex-wrap gap-2">
                    <button type="submit" className="btn btn-outline-danger" disabled={!canEdit}>
                        Cancel subscription
                    </button>
                    <button
                        type="button"
                        className="btn btn-outline-primary"
                        disabled={!canEdit || !canReactivate}
                        title={canReactivate ? 'Reactivate' : 'This subscription is not canceled'}
                        onClick={() => {
                            const data = new FormData();
                            data.set('tenantId', tenantId);
                            void run(reactivateSubscriptionAction, data);
                        }}
                    >
                        Reactivate
                    </button>
                </div>
            </form>

            <div className="panel space-y-[10px]">
                <h2 className="font-semibold">Payment method</h2>
                <AdminNote>Card numbers are entered in Stripe and are never stored or shown in full.</AdminNote>
                <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn btn-outline-primary" disabled={!canEdit} onClick={() => void onSetupCard()}>
                        Add payment method
                    </button>
                    <button type="button" className="btn btn-outline-danger" disabled={!canEdit || !hasCard} title={hasCard ? 'Remove payment method' : 'No card on file'} onClick={() => setConfirm({ kind: 'remove-card' })}>
                        Remove payment method
                    </button>
                </div>
            </div>

            <div className="panel space-y-[10px]">
                <h2 className="font-semibold">Invoices & credits</h2>
                {invoiceError ? <AdminNote>{invoiceError}</AdminNote> : null}
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-left text-white-dark">
                                <th className="py-2">Invoice</th>
                                <th>Status</th>
                                <th>Paid</th>
                                <th>PDF</th>
                            </tr>
                        </thead>
                        <tbody>
                            {invoices.map((invoice) => (
                                <tr key={invoice.id} className="border-t border-[#e0e6ed]">
                                    <td className="py-2">{invoice.number ?? 'Invoice'}</td>
                                    <td className="capitalize">{invoice.status ?? '—'}</td>
                                    <td>{formatMoney(invoice.amountPaid)}</td>
                                    <td>{invoice.pdf ? <a className="text-primary" href={invoice.pdf}>PDF</a> : '—'}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                {invoices.length === 0 ? <p className="text-sm text-white-dark">No Stripe invoices yet.</p> : null}
                {canRefund && invoices[0] ? (
                    <form
                        className="grid gap-2 md:grid-cols-3"
                        onSubmit={(event) => {
                            event.preventDefault();
                            const data = new FormData(event.currentTarget);
                            data.set('tenantId', tenantId);
                            setConfirm({ kind: 'refund', data });
                        }}
                    >
                        <label className="text-sm">
                            Invoice
                            <select name="invoiceId" className="form-select mt-1" defaultValue={invoices[0].id}>
                                {invoices.map((invoice) => (
                                    <option key={invoice.id} value={invoice.id}>
                                        {invoice.number ?? 'Invoice'}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className="text-sm">
                            Refund amount
                            <input name="amount" type="number" step="0.01" placeholder="Partial amount" className="form-input mt-1" />
                        </label>
                        <label className="text-sm">
                            Refund reason
                            <input name="reason" required placeholder="Refund reason" className="form-input mt-1" />
                        </label>
                        <button type="submit" className="btn btn-outline-danger">
                            Issue refund
                        </button>
                    </form>
                ) : null}
                {canRefund ? (
                    <form
                        className="grid gap-2 md:grid-cols-3"
                        onSubmit={(event) => {
                            event.preventDefault();
                            const data = new FormData(event.currentTarget);
                            data.set('tenantId', tenantId);
                            setConfirm({ kind: 'credit', data });
                        }}
                    >
                        <label className="text-sm">
                            Credit amount
                            <span className="relative mt-1 block">
                                <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-white-dark">$</span>
                                <input name="amount" type="number" step="0.01" required className="form-input pl-7" />
                            </span>
                        </label>
                        <label className="text-sm">
                            Credit reason
                            <input name="reason" required placeholder="Credit reason" className="form-input mt-1" />
                        </label>
                        <button type="submit" className="btn btn-outline-danger self-end">
                            Issue credit
                        </button>
                    </form>
                ) : null}
                <AdminNote>Refunds and credits are issued here in Tevu and sent to the payment processor. Each one needs a reason and is logged.</AdminNote>
            </div>

            {confirm ? (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
                    <div role="dialog" aria-modal="true" aria-labelledby="billing-confirm-title" className="panel w-full max-w-lg space-y-[10px]">
                        <h2 id="billing-confirm-title" className="text-lg font-bold">
                            {CONFIRM_COPY[confirm.kind].title}
                        </h2>
                        <p className="text-sm text-white-dark">{CONFIRM_COPY[confirm.kind].body}</p>
                        <div className="flex justify-end gap-2">
                            <button type="button" className="btn btn-outline-primary" disabled={pending} onClick={() => setConfirm(null)}>
                                Go back
                            </button>
                            <button type="button" className="btn btn-danger" disabled={pending} onClick={() => void onConfirm()}>
                                {CONFIRM_COPY[confirm.kind].action}
                            </button>
                        </div>
                    </div>
                </div>
            ) : null}
        </div>
    );
}
