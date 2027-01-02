'use client';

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
import { formatMoney } from '@/lib/admin/format';
import { toast } from '@/lib/ui/toast';
import { FormEvent, useState } from 'react';

type Invoice = { id: string; number: string | null; status: string | null; amountDue: number; amountPaid: number; pdf: string | null };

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
}) {
    const [preview, setPreview] = useState<string | null>(null);
    const [nextPlan, setNextPlan] = useState(plan);

    async function run(action: (data: FormData) => Promise<BillingActionResult>, data: FormData) {
        const result = await action(data);
        if (result.ok) {
            toast.success(result.message);
        } else {
            toast.error(result.error);
        }
    }

    async function onPreview() {
        const result = await previewPlanAction(tenantId, nextPlan);
        if (result.ok) {
            setPreview(`${result.message} Amount due: ${formatMoney(result.amountDueCents ?? 0)}.`);
        } else {
            toast.error(result.error);
        }
    }

    async function onSetupCard() {
        const result = await setupPaymentAction(tenantId);
        if (!result.ok) {
            toast.error(result.error);
            return;
        }
        toast.success('Card setup is ready. Enter the card in Stripe test mode from the customer Payment Element when the publishable key is configured.');
    }

    return (
        <div className="space-y-[10px]">
            <div className="panel space-y-[10px]">
                <h2 className="font-semibold">Billing</h2>
                <p className="text-sm">Plan {plan}</p>
                <p className="text-sm">Subscription {status || 'None'}</p>
                <p className="text-sm">Trial ends {trialEndsAt ? new Date(trialEndsAt).toLocaleDateString('en-US') : '—'}</p>
                <p className="text-sm">{cancelAtPeriodEnd ? 'Cancels at period end' : 'Renews unless canceled'}</p>
                <p className="text-sm">Card {cardBrand && cardLast4 ? `${cardBrand} ···· ${cardLast4}` : 'None on file'}</p>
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
                <label className="text-sm">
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
            </form>
            <form
                className="panel flex flex-wrap items-end gap-2"
                onSubmit={(event) => {
                    event.preventDefault();
                    const data = new FormData(event.currentTarget);
                    data.set('tenantId', tenantId);
                    void run(extendTrialBillingAction, data);
                }}
            >
                <label className="text-sm">
                    Extend trial
                    <input name="days" type="number" min={1} max={90} defaultValue={7} className="form-input mt-1 w-24" disabled={!canExtendTrial} />
                </label>
                <button type="submit" className="btn btn-outline-primary" disabled={!canExtendTrial}>
                    Extend trial
                </button>
            </form>
            <form
                className="panel space-y-[10px]"
                onSubmit={(event) => {
                    event.preventDefault();
                    const data = new FormData(event.currentTarget);
                    data.set('tenantId', tenantId);
                    void run(cancelSubscriptionAction, data);
                }}
            >
                <label className="text-sm">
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
                        disabled={!canEdit}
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
                <h3 className="font-semibold">Payment method</h3>
                <p className="text-sm text-white-dark">Card numbers are entered in Stripe and are never stored or shown in full.</p>
                <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn btn-outline-primary" disabled={!canEdit} onClick={() => void onSetupCard()}>
                        Add payment method
                    </button>
                    <button
                        type="button"
                        className="btn btn-outline-danger"
                        disabled={!canEdit || !cardLast4}
                        onClick={() => {
                            const data = new FormData();
                            data.set('tenantId', tenantId);
                            void run(removePaymentMethodAction, data);
                        }}
                    >
                        Remove payment method
                    </button>
                </div>
            </div>
            <div className="panel overflow-x-auto">
                <h3 className="mb-2 font-semibold">Invoices</h3>
                {invoiceError ? <p className="mb-2 text-sm text-danger">{invoiceError}</p> : null}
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
                                <td>{invoice.status ?? '—'}</td>
                                <td>{formatMoney(invoice.amountPaid)}</td>
                                <td>{invoice.pdf ? <a className="text-primary" href={invoice.pdf}>PDF</a> : '—'}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {invoices.length === 0 ? <p className="text-sm text-white-dark">No Stripe invoices yet.</p> : null}
                {canRefund && invoices[0] ? (
                    <form
                        className="mt-3 grid gap-2 md:grid-cols-3"
                        onSubmit={(event) => {
                            event.preventDefault();
                            const data = new FormData(event.currentTarget);
                            data.set('tenantId', tenantId);
                            void run(refundInvoiceAction, data);
                        }}
                    >
                        <select name="invoiceId" className="form-select" defaultValue={invoices[0].id}>
                            {invoices.map((invoice) => (
                                <option key={invoice.id} value={invoice.id}>
                                    {invoice.number ?? 'Invoice'}
                                </option>
                            ))}
                        </select>
                        <input name="amount" type="number" step="0.01" placeholder="Partial amount" className="form-input" />
                        <input name="reason" required placeholder="Refund reason" className="form-input" />
                        <button type="submit" className="btn btn-outline-primary">
                            Issue refund
                        </button>
                    </form>
                ) : null}
                {canRefund ? (
                    <form
                        className="mt-3 grid gap-2 md:grid-cols-3"
                        onSubmit={(event) => {
                            event.preventDefault();
                            const data = new FormData(event.currentTarget);
                            data.set('tenantId', tenantId);
                            void run(creditAccountAction, data);
                        }}
                    >
                        <input name="amount" type="number" step="0.01" required placeholder="Credit amount" className="form-input" />
                        <input name="reason" required placeholder="Credit reason" className="form-input" />
                        <button type="submit" className="btn btn-outline-primary">
                            Issue credit
                        </button>
                    </form>
                ) : null}
            </div>
        </div>
    );
}
