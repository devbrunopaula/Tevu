'use client';

import { savePayPlan } from '@/app/(defaults)/settlements/actions';
import { formatCents } from '@/lib/ratecon-parser';
import {
    DRIVER_TYPE_LABELS,
    DRIVER_TYPES,
    PAY_PLAN_TYPE_LABELS,
    PAY_PLAN_TYPES,
    type DriverType,
    type PayPlanRecord,
    type PayPlanType,
    type SettlementDriverOption,
} from '@/lib/settlements/types';
import { toast } from '@/lib/ui/toast';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function PayPlansBoard({ plans, drivers }: { plans: PayPlanRecord[]; drivers: SettlementDriverOption[] }) {
    const router = useRouter();
    const [name, setName] = useState('');
    const [planType, setPlanType] = useState<PayPlanType>('percent_of_gross');
    const [driverType, setDriverType] = useState<DriverType>('owner_operator');
    const [percent, setPercent] = useState('80');
    const [fsc, setFsc] = useState('100');
    const [accessorials, setAccessorials] = useState('100');
    const [loaded, setLoaded] = useState('0.65');
    const [empty, setEmpty] = useState('0.45');
    const [flat, setFlat] = useState('250');
    const [isDefault, setIsDefault] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);

    async function onSave() {
        const result = await savePayPlan({
            name,
            planType,
            driverType,
            percentOfGross: planType === 'percent_of_gross' ? Number(percent) : null,
            percentOfFsc: planType === 'percent_of_gross' ? Number(fsc) : null,
            percentOfAccessorials: planType === 'percent_of_gross' ? Number(accessorials) : null,
            loadedCentsPerMile: planType === 'per_mile' ? Math.round(Number(loaded) * 100) : null,
            emptyCentsPerMile: planType === 'per_mile' ? Math.round(Number(empty) * 100) : null,
            flatCentsPerLoad: planType === 'flat_per_load' ? Math.round(Number(flat) * 100) : null,
            isDefault,
            assignedDriverUserIds: drivers.filter((driver) => driver.driverType === driverType).map((driver) => driver.userId),
        });
        setNotice(result.ok ? 'Pay plan saved.' : result.error);
        if (result.ok) {
            toast.success('Pay plan saved');
        } else {
            toast.error(result.error);
        }
        if (result.ok) {
            setName('');
            router.refresh();
        }
    }

    return (
        <div className="settlements-stack">
            <h1 className="tevu-page-title">Pay Plans</h1>
            <div className="panel settlements-builder-fields">
                <label className="settlements-field">
                    <span>Name</span>
                    <input className="form-input" value={name} onChange={(event) => setName(event.target.value)} />
                </label>
                <label className="settlements-field">
                    <span>Plan type</span>
                    <select className="form-select" value={planType} onChange={(event) => setPlanType(event.target.value as PayPlanType)}>
                        {PAY_PLAN_TYPES.map((value) => (
                            <option key={value} value={value}>
                                {PAY_PLAN_TYPE_LABELS[value]}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="settlements-field">
                    <span>Driver type</span>
                    <select className="form-select" value={driverType} onChange={(event) => setDriverType(event.target.value as DriverType)}>
                        {DRIVER_TYPES.map((value) => (
                            <option key={value} value={value}>
                                {DRIVER_TYPE_LABELS[value]}
                            </option>
                        ))}
                    </select>
                </label>
                {planType === 'percent_of_gross' ? (
                    <>
                        <label className="settlements-field">
                            <span>% of linehaul</span>
                            <input className="form-input" value={percent} onChange={(event) => setPercent(event.target.value)} />
                        </label>
                        <label className="settlements-field">
                            <span>% of FSC</span>
                            <input className="form-input" value={fsc} onChange={(event) => setFsc(event.target.value)} />
                        </label>
                        <label className="settlements-field">
                            <span>% of accessorials</span>
                            <input className="form-input" value={accessorials} onChange={(event) => setAccessorials(event.target.value)} />
                        </label>
                    </>
                ) : null}
                {planType === 'per_mile' ? (
                    <>
                        <label className="settlements-field">
                            <span>Loaded $/mi</span>
                            <input className="form-input" value={loaded} onChange={(event) => setLoaded(event.target.value)} />
                        </label>
                        <label className="settlements-field">
                            <span>Empty $/mi</span>
                            <input className="form-input" value={empty} onChange={(event) => setEmpty(event.target.value)} />
                        </label>
                    </>
                ) : null}
                {planType === 'flat_per_load' ? (
                    <label className="settlements-field">
                        <span>Flat $ / load</span>
                        <input className="form-input" value={flat} onChange={(event) => setFlat(event.target.value)} />
                    </label>
                ) : null}
                <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={isDefault} onChange={(event) => setIsDefault(event.target.checked)} />
                    Default plan
                </label>
                <button type="button" className="btn btn-primary" onClick={onSave}>
                    Save plan
                </button>
            </div>
            {notice ? <p className="text-sm text-white-dark">{notice}</p> : null}
            <div className="panel settlements-table-panel">
                <div className="settlements-table-wrap">
                    <table className="settlements-table">
                        <thead>
                            <tr>
                                <th>Plan</th>
                                <th>Type</th>
                                <th>Driver Type</th>
                                <th>Rate</th>
                                <th>Assigned</th>
                                <th>Default</th>
                            </tr>
                        </thead>
                        <tbody>
                            {plans.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="text-white-dark">
                                        No pay plans yet.
                                    </td>
                                </tr>
                            ) : (
                                plans.map((plan) => (
                                    <tr key={plan.id}>
                                        <td className="font-semibold">{plan.name}</td>
                                        <td>{PAY_PLAN_TYPE_LABELS[plan.planType]}</td>
                                        <td>
                                            <span className="badge bg-primary/10 text-primary">{DRIVER_TYPE_LABELS[plan.driverType]}</span>
                                        </td>
                                        <td>{planRateLabel(plan)}</td>
                                        <td>{plan.assignedDriverUserIds.length}</td>
                                        <td>{plan.isDefault ? 'Yes' : '—'}</td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}

function planRateLabel(plan: PayPlanRecord): string {
    if (plan.planType === 'percent_of_gross') {
        return `${plan.percentOfGross ?? 0}% linehaul`;
    }
    if (plan.planType === 'per_mile') {
        return `${formatCents(plan.loadedCentsPerMile)}/mi loaded`;
    }
    return `${formatCents(plan.flatCentsPerLoad)} / load`;
}
