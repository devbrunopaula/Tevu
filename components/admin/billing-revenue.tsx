'use client';

import { retryInvoiceAction } from '@/lib/admin/platform-actions';
import { formatDate, formatMoney, planLabel } from '@/lib/admin/format';
import AdminNote from '@/components/admin/admin-note';
import StatusPill from '@/components/admin/status-pill';
import { toast } from '@/lib/ui/toast';
import Link from 'next/link';

type Revenue = {
    mrr: number;
    active: number;
    trialing: number;
    pastDue: number;
    stripeReady: boolean;
    stripeError: string | null;
    accounts: Array<{ id: string; name: string; plan_tier: string; status: string; trial_ends_at: string | null; current_period_end: string | null }>;
    invoices: Array<{ id: string; number: string | null; account: string; amount: number; status: string | null; pdf: string | null }>;
    failed: Array<{ id: string; account: string; amount: number; reason: string }>;
};

export default function BillingRevenue({ data, canEdit }: { data: Revenue; canEdit: boolean }) {
    async function retry(invoiceId: string) {
        const form = new FormData();
        form.set('invoiceId', invoiceId);
        const result = await retryInvoiceAction(form);
        if (result.ok) toast.success(result.message);
        else toast.error(result.error);
    }

    const cards = [
        ['MRR', formatMoney(data.mrr)],
        ['Active', String(data.active)],
        ['Trialing', String(data.trialing)],
        ['Past due', String(data.pastDue)],
    ];

    return (
        <div className="space-y-[10px]">
            <div>
                <h1 className="text-2xl font-bold">Billing & Revenue</h1>
                <p className="text-sm text-white-dark">Subscriptions, failed payments, and invoices from Stripe test mode.</p>
            </div>
            <div className="grid gap-[10px] md:grid-cols-4">
                {cards.map(([label, value]) => (
                    <div key={label} className="panel">
                        <p className="text-sm text-white-dark">{label}</p>
                        <p className="text-xl font-bold">{value}</p>
                    </div>
                ))}
            </div>
            {!data.stripeReady ? <p className="text-sm text-white-dark">Stripe test mode is not configured in this environment. Account counts still come from Tevu.</p> : null}
            {data.stripeError ? <AdminNote>{data.stripeError}</AdminNote> : null}
            <div className="panel overflow-x-auto">
                <h2 className="mb-2 font-semibold">Subscriptions</h2>
                <table className="w-full text-sm">
                    <thead>
                        <tr className="text-left text-white-dark">
                            <th className="py-2">Account</th>
                            <th>Plan</th>
                            <th>Status</th>
                            <th>Renews</th>
                            <th></th>
                        </tr>
                    </thead>
                    <tbody>
                        {data.accounts.map((account) => (
                            <tr key={account.id} className="border-t border-[#e0e6ed]">
                                <td className="py-2">{account.name}</td>
                                <td>{planLabel(account.plan_tier)}</td>
                                <td>
                                    <StatusPill status={account.status} />
                                </td>
                                <td>{formatDate(account.current_period_end ?? account.trial_ends_at)}</td>
                                <td>
                                    <Link href={`/admin/accounts/${account.id}?tab=billing`} className="font-semibold text-primary">
                                        Manage
                                    </Link>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <div className="panel overflow-x-auto">
                <h2 className="mb-2 font-semibold">Failed payments</h2>
                {data.failed.length === 0 ? <p className="text-sm text-white-dark">No failed Stripe payments.</p> : null}
                {data.failed.map((row) => (
                    <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e0e6ed] py-2">
                        <p className="text-sm">
                            {row.account} · {formatMoney(row.amount)} · {row.reason}
                        </p>
                        <button type="button" className="btn btn-outline-primary" disabled={!canEdit} onClick={() => void retry(row.id)}>
                            Retry
                        </button>
                    </div>
                ))}
            </div>
            <div className="panel overflow-x-auto">
                <h2 className="mb-2 font-semibold">Invoices</h2>
                <table className="w-full text-sm">
                    <thead>
                        <tr className="text-left text-white-dark">
                            <th className="py-2">Invoice</th>
                            <th>Account</th>
                            <th>Amount</th>
                            <th>Status</th>
                            <th>PDF</th>
                        </tr>
                    </thead>
                    <tbody>
                        {data.invoices.map((invoice) => (
                            <tr key={invoice.id} className="border-t border-[#e0e6ed]">
                                <td className="py-2">{invoice.number ?? 'Invoice'}</td>
                                <td>{invoice.account}</td>
                                <td>{formatMoney(invoice.amount)}</td>
                                <td>{invoice.status ?? '—'}</td>
                                <td>{invoice.pdf ? <a className="text-primary" href={invoice.pdf}>PDF</a> : '—'}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {data.invoices.length === 0 ? <p className="text-sm text-white-dark">No Stripe invoices yet.</p> : null}
            </div>
        </div>
    );
}
