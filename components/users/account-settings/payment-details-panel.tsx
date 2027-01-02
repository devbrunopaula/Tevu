'use client';

import { AddPaymentMethodModal } from '@/components/billing/add-payment-method-modal';
import { BillingNote } from '@/components/billing/billing-note';
import { PastDueBanner } from '@/components/billing/past-due-banner';
import { RestrictedBillingNotice } from '@/components/billing/restricted-billing-notice';
import { toast } from '@/lib/ui/toast';
import { useCallback, useEffect, useState } from 'react';

type Method = {
    id: string;
    brand: string;
    last4: string;
    expMonth: number | null;
    expYear: number | null;
    isDefault: boolean;
    kind: 'card' | 'bank';
};

type Overview = {
    status: string | null;
    methods: Method[];
    details: { company: string; email: string; address: string; taxId: string };
};

function brandLabel(method: Method) {
    if (method.kind === 'bank') {
        return 'ACH';
    }
    if (method.brand === 'mastercard') {
        return 'MC';
    }
    return method.brand.slice(0, 4).toUpperCase();
}

function methodTitle(method: Method) {
    if (method.kind === 'bank') {
        return `US bank account ending in ${method.last4}`;
    }
    const name = method.brand === 'amex' ? 'American Express' : method.brand.charAt(0).toUpperCase() + method.brand.slice(1);
    return `${name} ending in ${method.last4}`;
}

export function PaymentDetailsPanel({ canManage = true, companyName = 'Your company' }: { canManage?: boolean; companyName?: string }) {
    const [overview, setOverview] = useState<Overview | null>(null);
    const [addOpen, setAddOpen] = useState(false);
    const [details, setDetails] = useState({ company: '', email: '', address: '', taxId: '' });
    const [saving, setSaving] = useState(false);

    const refresh = useCallback(async () => {
        const response = await fetch('/api/billing/overview', { cache: 'no-store' });
        if (!response.ok) {
            return;
        }
        const payload = (await response.json()) as Overview;
        setOverview(payload);
        setDetails(payload.details);
    }, []);

    useEffect(() => {
        if (canManage) {
            void refresh();
        }
    }, [canManage, refresh]);

    if (!canManage) {
        return <RestrictedBillingNotice />;
    }

    const saveMethod = async (paymentMethodId: string, setDefault: boolean) => {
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
    };

    const makeDefault = async (id: string) => {
        const response = await fetch('/api/billing/payment-methods', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ paymentMethodId: id, action: 'default' }),
        });
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        if (!response.ok) {
            toast.error(payload?.error || 'Could not update the default payment method.');
            return;
        }
        toast.success('Default payment method updated');
        await refresh();
    };

    const remove = async (id: string) => {
        const response = await fetch(`/api/billing/payment-methods?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        if (!response.ok) {
            toast.error(payload?.error || 'Could not remove the payment method.');
            return;
        }
        toast.success('Payment method removed');
        await refresh();
    };

    const saveDetails = async () => {
        setSaving(true);
        const response = await fetch('/api/billing/details', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(details),
        });
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        setSaving(false);
        if (!response.ok) {
            toast.error(payload?.error || 'Could not save billing details.');
            return;
        }
        toast.success('Billing details saved');
        await refresh();
    };

    const methods = overview?.methods ?? [];

    return (
        <div className="space-y-4" data-billing-tab="payment-details">
            {overview?.status === 'past_due' ? <PastDueBanner /> : null}
            <div className="flex items-start justify-between gap-3">
                <h2 className="text-[22px] font-bold text-[#001c56] dark:text-white">Payment details</h2>
                <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary">{companyName}</span>
            </div>

            <section className="rounded-[10px] border border-[#e0e6ed] bg-white p-4 dark:border-[#191e3a] dark:bg-black sm:p-5">
                <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <h3 className="text-base font-bold text-[#001c56] dark:text-white">Payment methods</h3>
                    <button type="button" className="inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-bold text-white" onClick={() => setAddOpen(true)}>
                        + Add payment method
                    </button>
                </div>
                <div className="divide-y divide-[#eef1f6]">
                    {methods.map((method) => (
                        <div key={method.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex items-center gap-3">
                                <div className={`flex h-10 w-[52px] items-center justify-center rounded-md text-[12px] font-extrabold ${method.isDefault ? 'bg-primary/10 text-[#343cb7]' : 'bg-[#f1f5f9] text-[#001c56]'}`}>
                                    {brandLabel(method)}
                                </div>
                                <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <p className="text-sm font-bold text-[#0e1726] dark:text-white">{methodTitle(method)}</p>
                                        {method.isDefault ? <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary">Default</span> : null}
                                    </div>
                                    <p className="text-[12px] text-[#515365]">
                                        {method.kind === 'bank' ? 'ACH bank account · Verified' : `Expires ${String(method.expMonth ?? '').padStart(2, '0')}/${method.expYear ?? ''}`}
                                    </p>
                                </div>
                            </div>
                            <div className="flex gap-2">
                                {!method.isDefault ? (
                                    <button type="button" className="h-9 rounded-lg border border-[#e0e6ed] px-3 text-[13px] font-bold text-[#515365]" onClick={() => void makeDefault(method.id)}>
                                        Make default
                                    </button>
                                ) : null}
                                <button
                                    type="button"
                                    className={`h-9 rounded-lg px-3 text-[13px] font-bold ${method.isDefault ? 'bg-[#f1f3f7] text-[#888ea8]' : 'border border-[#f0b8c0] text-danger'}`}
                                    disabled={method.isDefault && methods.length === 1}
                                    onClick={() => void remove(method.id)}
                                >
                                    Remove
                                </button>
                            </div>
                        </div>
                    ))}
                    {methods.length === 0 ? <p className="py-3 text-sm text-[#888ea8]">No payment methods yet.</p> : null}
                </div>
                <div className="mt-3">
                    <BillingNote>To remove the default payment method, choose another default first. Tevu stores only the payment brand and last four digits.</BillingNote>
                </div>
            </section>

            <section className="rounded-[10px] border border-[#e0e6ed] bg-white p-4 dark:border-[#191e3a] dark:bg-black sm:p-5">
                <h3 className="mb-4 text-base font-bold text-[#001c56] dark:text-white">Billing details</h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="block text-[12px] font-semibold text-[#515365]">
                        Company name
                        <input className="form-input mt-1" value={details.company} onChange={(event) => setDetails({ ...details, company: event.target.value })} />
                    </label>
                    <label className="block text-[12px] font-semibold text-[#515365]">
                        Billing email
                        <input className="form-input mt-1" type="email" value={details.email} onChange={(event) => setDetails({ ...details, email: event.target.value })} />
                    </label>
                    <label className="block text-[12px] font-semibold text-[#515365]">
                        Billing address
                        <input className="form-input mt-1" value={details.address} onChange={(event) => setDetails({ ...details, address: event.target.value })} />
                    </label>
                    <label className="block text-[12px] font-semibold text-[#515365]">
                        Tax ID (optional)
                        <input className="form-input mt-1" placeholder="Enter tax ID" value={details.taxId} onChange={(event) => setDetails({ ...details, taxId: event.target.value })} />
                    </label>
                </div>
                <div className="mt-4 flex justify-end">
                    <button type="button" className="h-10 w-full rounded-lg bg-primary px-4 text-sm font-bold text-white sm:w-auto" disabled={saving} onClick={() => void saveDetails()}>
                        {saving ? 'Saving…' : 'Save billing details'}
                    </button>
                </div>
            </section>
            <BillingNote>You can manage cards, bank accounts, and billing details here without leaving Tevu.</BillingNote>

            <AddPaymentMethodModal open={addOpen} companyName={companyName} onClose={() => setAddOpen(false)} onSaved={saveMethod} />
        </div>
    );
}
