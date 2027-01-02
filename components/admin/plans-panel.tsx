'use client';

import { saveCouponAction, savePlanAction } from '@/lib/admin/platform-actions';
import type { PlatformPlan } from '@/lib/admin/platform';
import { formatMoney } from '@/lib/admin/format';
import { toast } from '@/lib/ui/toast';
import { FormEvent, useState } from 'react';

export default function PlansPanel({
    plans,
    coupons,
    canEdit,
    accountCounts,
}: {
    plans: PlatformPlan[];
    coupons: Array<{ id: string; code: string; discount_label: string; duration_label: string; active: boolean }>;
    canEdit: boolean;
    accountCounts: Record<string, number>;
}) {
    const [editing, setEditing] = useState<string | null>(null);

    async function onSave(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const result = await savePlanAction(new FormData(event.currentTarget));
        if (result.ok) {
            toast.success(result.message);
            setEditing(null);
        } else {
            toast.error(result.error);
        }
    }

    async function onCoupon(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const result = await saveCouponAction(new FormData(event.currentTarget));
        if (result.ok) {
            toast.success(result.message);
            event.currentTarget.reset();
        } else {
            toast.error(result.error);
        }
    }

    return (
        <div className="space-y-[10px]">
            <div>
                <h1 className="text-2xl font-bold">Plans & Pricing</h1>
                <p className="text-sm text-white-dark">Plans, prices, limits, trials, and coupons.</p>
            </div>
            <div className="grid gap-[10px] lg:grid-cols-3">
                {plans.map((plan) => (
                    <div key={plan.plan} className="panel space-y-2">
                        <div className="flex items-center justify-between">
                            <h2 className="text-lg font-semibold capitalize">{plan.plan}</h2>
                            <span className="text-xs font-semibold text-[#00ab55]">{plan.status}</span>
                        </div>
                        <p className="text-2xl font-bold">
                            {formatMoney(plan.monthly_cents)} <span className="text-sm font-normal text-white-dark">/ month</span>
                        </p>
                        <p className="text-sm text-white-dark">{accountCounts[plan.plan] ?? 0} accounts on this plan</p>
                        <p className="text-sm">Trucks {plan.truck_limit ?? 'Unlimited'}</p>
                        <p className="text-sm">Users {plan.user_limit ?? 'Unlimited'}</p>
                        <p className="text-sm">Storage {plan.storage_gb ? `${plan.storage_gb} GB` : 'Unlimited'}</p>
                        <p className="text-sm">Public API {plan.public_api ? 'Included' : 'Not included'}</p>
                        <p className="text-sm">Integrations {plan.integrations || '—'}</p>
                        <p className="text-sm">Trial length {plan.trial_days} days</p>
                        <p className="text-sm">Yearly price {plan.yearly_cents == null ? 'Not set' : formatMoney(plan.yearly_cents)}</p>
                        {canEdit ? (
                            <button type="button" className="btn btn-outline-primary" onClick={() => setEditing(plan.plan)}>
                                Edit plan
                            </button>
                        ) : (
                            <p className="text-sm text-white-dark">Only the owner can edit plans.</p>
                        )}
                        {editing === plan.plan ? (
                            <form onSubmit={onSave} className="grid gap-2">
                                <input type="hidden" name="plan" value={plan.plan} />
                                <label className="text-sm">
                                    Monthly price
                                    <input name="monthly" type="number" step="0.01" defaultValue={(plan.monthly_cents / 100).toFixed(2)} className="form-input mt-1" />
                                </label>
                                <label className="text-sm">
                                    Yearly price
                                    <input name="yearly" type="number" step="0.01" defaultValue={plan.yearly_cents == null ? '' : (plan.yearly_cents / 100).toFixed(2)} className="form-input mt-1" placeholder="Not set" />
                                </label>
                                <label className="text-sm">
                                    Trial days
                                    <input name="trialDays" type="number" defaultValue={plan.trial_days} className="form-input mt-1" />
                                </label>
                                <label className="text-sm">
                                    Truck limit
                                    <input name="trucks" type="number" defaultValue={plan.truck_limit ?? ''} className="form-input mt-1" placeholder="Unlimited" />
                                </label>
                                <label className="text-sm">
                                    User limit
                                    <input name="users" type="number" defaultValue={plan.user_limit ?? ''} className="form-input mt-1" placeholder="Unlimited" />
                                </label>
                                <button type="submit" className="btn btn-primary">
                                    Save plan
                                </button>
                            </form>
                        ) : null}
                    </div>
                ))}
            </div>
            <div className="panel overflow-x-auto">
                <h2 className="mb-2 font-semibold">Limits and features by plan</h2>
                <table className="w-full text-sm">
                    <thead>
                        <tr className="text-left text-white-dark">
                            <th className="py-2">Feature</th>
                            {plans.map((plan) => (
                                <th key={plan.plan} className="capitalize">
                                    {plan.plan}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        <tr className="border-t border-[#e0e6ed]">
                            <td className="py-2">Trucks</td>
                            {plans.map((plan) => (
                                <td key={plan.plan}>{plan.truck_limit ?? 'Unlimited'}</td>
                            ))}
                        </tr>
                        <tr className="border-t border-[#e0e6ed]">
                            <td className="py-2">Users</td>
                            {plans.map((plan) => (
                                <td key={plan.plan}>{plan.user_limit ?? 'Unlimited'}</td>
                            ))}
                        </tr>
                        <tr className="border-t border-[#e0e6ed]">
                            <td className="py-2">Trial length</td>
                            {plans.map((plan) => (
                                <td key={plan.plan}>{plan.trial_days} days</td>
                            ))}
                        </tr>
                    </tbody>
                </table>
            </div>
            <div className="panel space-y-2">
                <h2 className="font-semibold">Coupons</h2>
                {coupons.length === 0 ? <p className="text-sm text-white-dark">No coupons yet.</p> : null}
                {coupons.map((coupon) => (
                    <p key={coupon.id} className="text-sm">
                        {coupon.code} · {coupon.discount_label} · {coupon.duration_label} · {coupon.active ? 'Active' : 'Off'}
                    </p>
                ))}
                {canEdit ? (
                    <form onSubmit={onCoupon} className="grid gap-2 md:grid-cols-4">
                        <input name="code" required placeholder="Code" className="form-input" />
                        <input name="percent" type="number" min={1} max={100} required placeholder="Percent off" className="form-input" />
                        <select name="duration" className="form-select">
                            <option value="once">Once</option>
                            <option value="repeating">3 months</option>
                            <option value="forever">Forever</option>
                        </select>
                        <button type="submit" className="btn btn-primary">
                            New coupon
                        </button>
                    </form>
                ) : null}
            </div>
        </div>
    );
}
