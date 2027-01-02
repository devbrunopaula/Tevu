'use client';

import { BillingModal } from '@/components/billing/billing-modal';
import { BillingNote } from '@/components/billing/billing-note';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe, type Stripe } from '@stripe/stripe-js';
import { useEffect, useMemo, useState } from 'react';

function AddPaymentForm({
    setDefault,
    onSetDefault,
    onSaved,
    onClose,
}: {
    setDefault: boolean;
    onSetDefault: (value: boolean) => void;
    onSaved: (paymentMethodId: string, setDefault: boolean) => Promise<void>;
    onClose: () => void;
}) {
    const stripe = useStripe();
    const elements = useElements();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const submit = async () => {
        if (!stripe || !elements || busy) {
            return;
        }
        setBusy(true);
        setError('');
        const result = await stripe.confirmSetup({
            elements,
            redirect: 'if_required',
        });
        if (result.error) {
            setBusy(false);
            setError(result.error.message || 'Could not save the payment method.');
            return;
        }
        const paymentMethodId = typeof result.setupIntent?.payment_method === 'string' ? result.setupIntent.payment_method : result.setupIntent?.payment_method?.id;
        if (!paymentMethodId) {
            setBusy(false);
            setError('Could not save the payment method.');
            return;
        }
        try {
            await onSaved(paymentMethodId, setDefault);
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not save the payment method.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div>
            <p className="mb-2 text-[13px] font-semibold text-[#515365]">Payment method</p>
            <div className="rounded-lg border border-[#e0e6ed] p-3">
                <PaymentElement />
            </div>
            <div className="mt-2 space-y-1">
                <BillingNote>Card details stay with the payment processor. Tevu stores only the brand and last four digits.</BillingNote>
                <BillingNote>Secured by Stripe</BillingNote>
            </div>
            <label className="mt-4 flex items-center gap-2 text-sm font-semibold text-[#0e1726]">
                <input type="checkbox" className="form-checkbox" checked={setDefault} onChange={(event) => onSetDefault(event.target.checked)} />
                Set as default
            </label>
            <div className="mt-2">
                <BillingNote>Your default payment method is used for subscription renewals.</BillingNote>
            </div>
            {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
            <div className="mt-4 flex justify-end gap-2">
                <button type="button" className="h-10 rounded-lg border border-[#e0e6ed] px-4 text-sm font-bold text-[#515365]" onClick={onClose}>
                    Cancel
                </button>
                <button type="button" className="h-10 rounded-lg bg-primary px-4 text-sm font-bold text-white disabled:opacity-60" disabled={busy || !stripe} onClick={() => void submit()}>
                    {busy ? 'Saving…' : 'Save payment method'}
                </button>
            </div>
        </div>
    );
}

export function AddPaymentMethodModal({
    open,
    companyName,
    onClose,
    onSaved,
}: {
    open: boolean;
    companyName: string;
    onClose: () => void;
    onSaved: (paymentMethodId: string, setDefault: boolean) => Promise<void>;
}) {
    const [clientSecret, setClientSecret] = useState<string | null>(null);
    const [publishableKey, setPublishableKey] = useState<string | null>(null);
    const [setDefault, setSetDefault] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!open) {
            setClientSecret(null);
            return;
        }
        setError('');
        void fetch('/api/billing/setup-intent', { method: 'POST' })
            .then(async (response) => {
                const payload = (await response.json().catch(() => null)) as { clientSecret?: string; publishableKey?: string; error?: string } | null;
                if (!response.ok || !payload?.clientSecret || !payload.publishableKey) {
                    throw new Error(payload?.error || 'Could not start payment method setup.');
                }
                setClientSecret(payload.clientSecret);
                setPublishableKey(payload.publishableKey);
            })
            .catch((err: unknown) => {
                setError(err instanceof Error ? err.message : 'Could not start payment method setup.');
            });
    }, [open]);

    const stripePromise = useMemo(() => (publishableKey ? loadStripe(publishableKey) : null), [publishableKey]);

    return (
        <BillingModal open={open} title="Add payment method" subtitle={`${companyName} · Card or bank account`} onClose={onClose}>
            {error ? <p className="text-sm text-danger">{error}</p> : null}
            {clientSecret && stripePromise ? (
                <Elements stripe={stripePromise as Promise<Stripe | null>} options={{ clientSecret, appearance: { theme: 'stripe' } }}>
                    <AddPaymentForm setDefault={setDefault} onSetDefault={setSetDefault} onSaved={onSaved} onClose={onClose} />
                </Elements>
            ) : !error ? (
                <p className="text-sm text-[#888ea8]">Loading payment form…</p>
            ) : null}
        </BillingModal>
    );
}
