'use client';

import { TevuLoader } from '@/components/elements/tevu-loader';
import { CostProfileInput } from '@/components/settings/cost-profile/cost-profile-input';
import { CostProfilePreviewBanner } from '@/components/settings/cost-profile/cost-profile-preview-banner';
import IconChartSquare from '@/components/icon/icon-chart-square';
import IconDroplet from '@/components/icon/icon-droplet';
import IconLock from '@/components/icon/icon-lock';
import IconMapPin from '@/components/icon/icon-map-pin';
import { calculateCostProfileMetrics, formatMoneyPerMile } from '@/lib/cost-profile/calculations';
import { COST_PROFILE_DEFAULTS } from '@/lib/cost-profile/defaults';
import { formatCountInput, formatMoneyInput, parseNumericInput } from '@/lib/cost-profile/format';
import type { CostProfileMetrics, CostProfileRecord } from '@/lib/cost-profile/types';
import { useCallback, useEffect, useMemo, useState } from 'react';

type LoadState =
    | { status: 'loading' }
    | { status: 'ready'; profile: CostProfileRecord; metrics: CostProfileMetrics; canEdit: boolean }
    | { status: 'error'; message: string };

type FieldBag = {
    monthlyMiles: string;
    truckTrailerPaymentMonthly: string;
    insuranceMonthly: string;
    licensePlatesMonthly: string;
    permitsPrepassMonthly: string;
    fuelMonthly: string;
    foodMonthly: string;
    freightCostsMonthly: string;
    maintenanceTiresMonthly: string;
    miscVariableMonthly: string;
    targetMarginPercent: string;
};

function fieldsFromProfile(profile: CostProfileRecord): FieldBag {
    return {
        monthlyMiles: formatCountInput(profile.monthlyMiles),
        truckTrailerPaymentMonthly: formatMoneyInput(profile.truckTrailerPaymentMonthly),
        insuranceMonthly: formatMoneyInput(profile.insuranceMonthly),
        licensePlatesMonthly: formatMoneyInput(profile.licensePlatesMonthly),
        permitsPrepassMonthly: formatMoneyInput(profile.permitsPrepassMonthly),
        fuelMonthly: formatMoneyInput(profile.fuelMonthly),
        foodMonthly: formatMoneyInput(profile.foodMonthly),
        freightCostsMonthly: formatMoneyInput(profile.freightCostsMonthly),
        maintenanceTiresMonthly: formatMoneyInput(profile.maintenanceTiresMonthly),
        miscVariableMonthly: formatMoneyInput(profile.miscVariableMonthly),
        targetMarginPercent: String(Math.round(profile.targetMarginPercent)),
    };
}

function profileFromFields(fields: FieldBag, seed: CostProfileRecord): CostProfileRecord | null {
    const parse = (raw: string) => parseNumericInput(raw);
    const monthlyMiles = parse(fields.monthlyMiles);
    const truckTrailerPaymentMonthly = parse(fields.truckTrailerPaymentMonthly);
    const insuranceMonthly = parse(fields.insuranceMonthly);
    const licensePlatesMonthly = parse(fields.licensePlatesMonthly);
    const permitsPrepassMonthly = parse(fields.permitsPrepassMonthly);
    const fuelMonthly = parse(fields.fuelMonthly);
    const foodMonthly = parse(fields.foodMonthly);
    const freightCostsMonthly = parse(fields.freightCostsMonthly);
    const maintenanceTiresMonthly = parse(fields.maintenanceTiresMonthly);
    const miscVariableMonthly = parse(fields.miscVariableMonthly);
    const targetMarginPercent = parse(fields.targetMarginPercent);

    if (
        monthlyMiles === null ||
        monthlyMiles <= 0 ||
        truckTrailerPaymentMonthly === null ||
        insuranceMonthly === null ||
        licensePlatesMonthly === null ||
        permitsPrepassMonthly === null ||
        fuelMonthly === null ||
        foodMonthly === null ||
        freightCostsMonthly === null ||
        maintenanceTiresMonthly === null ||
        miscVariableMonthly === null ||
        targetMarginPercent === null
    ) {
        return null;
    }

    return {
        ...seed,
        mode: 'fleet',
        monthlyMiles,
        estimatedAnnualMiles: Math.round(monthlyMiles * 12),
        truckTrailerPaymentMonthly,
        insuranceMonthly,
        licensePlatesMonthly,
        permitsPrepassMonthly,
        permitsAnnual: Math.round(licensePlatesMonthly * 12 * 100) / 100,
        eldSoftwareMonthly: permitsPrepassMonthly,
        fuelMonthly,
        foodMonthly,
        freightCostsMonthly,
        maintenanceTiresMonthly,
        miscVariableMonthly,
        targetMarginPercent,
    };
}

function formatMonthlyDollars(value: number): string {
    return `$${Math.round(value).toLocaleString()}/mo`;
}

export function CostProfilePanel({ tenantId }: { tenantId: string }) {
    const [load, setLoad] = useState<LoadState>({ status: 'loading' });
    const [seedProfile, setSeedProfile] = useState<CostProfileRecord>(COST_PROFILE_DEFAULTS);
    const [fields, setFields] = useState<FieldBag>(() => fieldsFromProfile(COST_PROFILE_DEFAULTS));
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');
    const [savedToast, setSavedToast] = useState(false);

    const liveProfile = useMemo(() => profileFromFields(fields, seedProfile), [fields, seedProfile]);
    const previewProfile = useMemo(() => liveProfile ?? (load.status === 'ready' ? load.profile : COST_PROFILE_DEFAULTS), [liveProfile, load]);
    const metrics = useMemo(() => calculateCostProfileMetrics(previewProfile), [previewProfile]);

    const loadProfile = useCallback(async () => {
        setLoad({ status: 'loading' });
        try {
            const response = await fetch(`/api/settings/cost-profile?tenantId=${encodeURIComponent(tenantId)}`, { cache: 'no-store' });
            const payload = (await response.json()) as {
                error?: string;
                profile?: CostProfileRecord;
                canEdit?: boolean;
            };
            if (!response.ok || !payload.profile) {
                setLoad({ status: 'error', message: payload.error ?? 'Could not load cost profile.' });
                return;
            }
            setSeedProfile(payload.profile);
            setFields(fieldsFromProfile(payload.profile));
            setLoad({ status: 'ready', profile: payload.profile, metrics: calculateCostProfileMetrics(payload.profile), canEdit: payload.canEdit === true });
            setSaveError('');
        } catch {
            setLoad({ status: 'error', message: 'Could not load cost profile.' });
        }
    }, [tenantId]);

    useEffect(() => {
        void loadProfile();
    }, [loadProfile]);

    const canEdit = load.status === 'ready' ? load.canEdit : false;

    const patchField = <K extends keyof FieldBag>(key: K, value: FieldBag[K]) => {
        setFields((current) => ({ ...current, [key]: value }));
        setSaveError('');
        setSavedToast(false);
    };

    const save = async () => {
        if (!canEdit || !liveProfile) {
            setSaveError('Enter valid monthly amounts and monthly miles above 0 before saving.');
            return;
        }
        setSaving(true);
        setSaveError('');
        setSavedToast(false);
        try {
            const response = await fetch('/api/settings/cost-profile', {
                method: 'PATCH',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    tenantId,
                    mode: 'fleet',
                    monthlyMiles: liveProfile.monthlyMiles,
                    truckTrailerPaymentMonthly: liveProfile.truckTrailerPaymentMonthly,
                    insuranceMonthly: liveProfile.insuranceMonthly,
                    licensePlatesMonthly: liveProfile.licensePlatesMonthly,
                    permitsPrepassMonthly: liveProfile.permitsPrepassMonthly,
                    fuelMonthly: liveProfile.fuelMonthly,
                    foodMonthly: liveProfile.foodMonthly,
                    freightCostsMonthly: liveProfile.freightCostsMonthly,
                    maintenanceTiresMonthly: liveProfile.maintenanceTiresMonthly,
                    miscVariableMonthly: liveProfile.miscVariableMonthly,
                    targetMarginPercent: liveProfile.targetMarginPercent,
                }),
            });
            const payload = (await response.json()) as { error?: string; profile?: CostProfileRecord; metrics?: CostProfileMetrics; canEdit?: boolean };
            if (!response.ok || !payload.profile || !payload.metrics) {
                setSaveError(payload.error ?? 'Could not save cost profile.');
                return;
            }
            setSeedProfile(payload.profile);
            setFields(fieldsFromProfile(payload.profile));
            setLoad({ status: 'ready', profile: payload.profile, metrics: payload.metrics, canEdit: payload.canEdit === true });
            setSavedToast(true);
        } catch {
            setSaveError('Could not save cost profile.');
        } finally {
            setSaving(false);
        }
    };

    const resetDefaults = () => {
        setFields(fieldsFromProfile(COST_PROFILE_DEFAULTS));
        setSaveError('');
        setSavedToast(false);
    };

    if (load.status === 'loading') {
        return <TevuLoader label="Loading cost profile" />;
    }

    if (load.status === 'error') {
        return (
            <div className="panel">
                <p className="text-danger">{load.message}</p>
                <button type="button" className="btn btn-primary mt-4" onClick={() => void loadProfile()}>
                    Try again
                </button>
            </div>
        );
    }

    return (
        <div>
            <div className="tevu-page-header">
                <h1 className="tevu-page-title">Cost Profile</h1>
                <p className="mt-1 max-w-3xl text-sm text-white-dark">
                    Enter your monthly fixed and variable expenses and total monthly miles (loaded + deadhead) to calculate your true Cost per Mile.
                </p>
            </div>

            <div className="flex flex-col gap-6">
            <CostProfilePreviewBanner profile={previewProfile} />

            <div className="panel border border-[#e0e6ed] shadow-[0_2px_3px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b]">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                            <IconMapPin className="h-5 w-5" />
                        </span>
                        <div>
                            <h2 className="text-lg font-bold text-black dark:text-white-light">Total Monthly Miles Driven</h2>
                            <p className="text-[13px] text-white-dark">Include both compensated (loaded) and uncompensated (deadhead) miles.</p>
                        </div>
                    </div>
                    <div className="w-full sm:w-64">
                        <CostProfileInput
                            id="monthly-miles"
                            label=""
                            value={fields.monthlyMiles}
                            onChange={(value) => patchField('monthlyMiles', value)}
                            suffix="mi/mo"
                            disabled={!canEdit || saving}
                            className="mb-0"
                        />
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="panel flex flex-col justify-between border border-[#e0e6ed] shadow-[0_2px_3px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b]">
                    <div>
                        <div className="mb-5 flex items-start gap-3">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <IconLock className="h-5 w-5" />
                            </span>
                            <div>
                                <h2 className="text-lg font-bold text-black dark:text-white-light">Fixed Costs (Monthly)</h2>
                                <p className="text-[13px] text-white-dark">Expenses that stay the same each month. Divide annual costs by 12.</p>
                            </div>
                        </div>
                        <div className="mb-5 border-b border-[#e0e6ed] dark:border-[#1b2e4b]" />
                        <div className="space-y-5">
                            <CostProfileInput
                                id="fixed-truck-payment"
                                label="Truck & Trailer Payment"
                                value={fields.truckTrailerPaymentMonthly}
                                onChange={(value) => patchField('truckTrailerPaymentMonthly', value)}
                                prefix="$"
                                suffix="/mo"
                                disabled={!canEdit || saving}
                            />
                            <CostProfileInput
                                id="fixed-insurance"
                                label="Insurance Total (Occ-Acc, Bobtail, Physical Damage, Liability)"
                                value={fields.insuranceMonthly}
                                onChange={(value) => patchField('insuranceMonthly', value)}
                                prefix="$"
                                suffix="/mo"
                                disabled={!canEdit || saving}
                            />
                            <CostProfileInput
                                id="fixed-plates"
                                label="License Plates & IRP (Annual ÷ 12)"
                                value={fields.licensePlatesMonthly}
                                onChange={(value) => patchField('licensePlatesMonthly', value)}
                                prefix="$"
                                suffix="/mo"
                                disabled={!canEdit || saving}
                            />
                            <CostProfileInput
                                id="fixed-permits"
                                label="Permits & PrePass (Annual ÷ 12)"
                                value={fields.permitsPrepassMonthly}
                                onChange={(value) => patchField('permitsPrepassMonthly', value)}
                                prefix="$"
                                suffix="/mo"
                                disabled={!canEdit || saving}
                            />
                        </div>
                    </div>
                    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#e0e6ed] pt-4 dark:border-[#1b2e4b]">
                        <div>
                            <p className="font-semibold text-[#3b3f5c] dark:text-white-light">Total Fixed: {formatMonthlyDollars(metrics.totalFixedMonthly)}</p>
                            <p className="text-xs text-white-dark">Divided by {previewProfile.monthlyMiles.toLocaleString()} mi/mo</p>
                        </div>
                        <span className="rounded-full bg-primary/10 px-3 py-1 text-[13px] font-bold text-primary">
                            Fixed Cost: {formatMoneyPerMile(metrics.fixedPerMile)}
                        </span>
                    </div>
                </div>

                <div className="panel flex flex-col justify-between border border-[#e0e6ed] shadow-[0_2px_3px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b]">
                    <div>
                        <div className="mb-5 flex items-start gap-3">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <IconDroplet className="h-5 w-5" />
                            </span>
                            <div>
                                <h2 className="text-lg font-bold text-black dark:text-white-light">Variable Costs (Monthly)</h2>
                                <p className="text-[13px] text-white-dark">Expenses that change each month based on miles driven and loads hauled.</p>
                            </div>
                        </div>
                        <div className="mb-5 border-b border-[#e0e6ed] dark:border-[#1b2e4b]" />
                        <div className="space-y-5">
                            <CostProfileInput
                                id="var-fuel"
                                label="Fuel"
                                value={fields.fuelMonthly}
                                onChange={(value) => patchField('fuelMonthly', value)}
                                prefix="$"
                                suffix="/mo"
                                disabled={!canEdit || saving}
                            />
                            <CostProfileInput
                                id="var-food"
                                label="Food"
                                value={fields.foodMonthly}
                                onChange={(value) => patchField('foodMonthly', value)}
                                prefix="$"
                                suffix="/mo"
                                disabled={!canEdit || saving}
                            />
                            <CostProfileInput
                                id="var-freight"
                                label="Freight-Related Costs (Brokers, Dispatch, Load Boards)"
                                value={fields.freightCostsMonthly}
                                onChange={(value) => patchField('freightCostsMonthly', value)}
                                prefix="$"
                                suffix="/mo"
                                disabled={!canEdit || saving}
                            />
                            <CostProfileInput
                                id="var-maintenance"
                                label="Truck Maintenance & Tires"
                                value={fields.maintenanceTiresMonthly}
                                onChange={(value) => patchField('maintenanceTiresMonthly', value)}
                                prefix="$"
                                suffix="/mo"
                                disabled={!canEdit || saving}
                            />
                            <CostProfileInput
                                id="var-misc"
                                label="Miscellaneous Expenses (Tolls, Scales, Other)"
                                value={fields.miscVariableMonthly}
                                onChange={(value) => patchField('miscVariableMonthly', value)}
                                prefix="$"
                                suffix="/mo"
                                disabled={!canEdit || saving}
                            />
                        </div>
                    </div>
                    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#e0e6ed] pt-4 dark:border-[#1b2e4b]">
                        <div>
                            <p className="font-semibold text-[#3b3f5c] dark:text-white-light">Total Variable: {formatMonthlyDollars(metrics.totalVariableMonthly)}</p>
                            <p className="text-xs text-white-dark">Divided by {previewProfile.monthlyMiles.toLocaleString()} mi/mo</p>
                        </div>
                        <span className="rounded-full bg-primary/10 px-3 py-1 text-[13px] font-bold text-primary">
                            Variable Cost: {formatMoneyPerMile(metrics.variablePerMile)}
                        </span>
                    </div>
                </div>
            </div>

            <div className="panel border border-[#e0e6ed] shadow-[0_2px_3px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b]">
                <div className="mb-5 flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <IconChartSquare className="h-5 w-5" />
                    </span>
                    <div>
                        <h2 className="text-lg font-bold text-black dark:text-white-light">Target Margin</h2>
                        <p className="text-[13px] text-white-dark">The profit margin you want to earn above your break-even Cost per Mile.</p>
                    </div>
                </div>
                <div className="mb-5 border-b border-[#e0e6ed] dark:border-[#1b2e4b]" />
                <label className="mb-3 block font-semibold text-black dark:text-white-light">Target Profit Margin</label>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                    <input
                        type="range"
                        min={0}
                        max={60}
                        step={1}
                        value={Math.min(60, Math.max(0, Number.parseInt(fields.targetMarginPercent || '0', 10) || 0))}
                        onChange={(event) => patchField('targetMarginPercent', event.target.value)}
                        disabled={!canEdit || saving}
                        className="h-1.5 w-full flex-1 cursor-pointer accent-primary"
                    />
                    <CostProfileInput
                        id="fleet-margin"
                        label=""
                        value={fields.targetMarginPercent}
                        onChange={(value) => patchField('targetMarginPercent', value)}
                        suffix="%"
                        disabled={!canEdit || saving}
                        inputMode="numeric"
                        className="mb-0 sm:w-36"
                        inputClassName="py-2"
                    />
                </div>
                <div className="mt-1 flex justify-between text-[11px] text-white-dark">
                    <span>0%</span>
                    <span>60%</span>
                </div>
                <p className="mt-4 text-[13px] text-white-dark">
                    Loads at or above {formatMoneyPerMile(metrics.targetRatePerMile)} appear green on your Profit Map.
                </p>
            </div>

            <div className="flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-end">
                {savedToast ? <span className="text-sm font-semibold text-success">Cost profile saved.</span> : null}
                <button type="button" className="btn btn-outline-dark" disabled={!canEdit || saving} onClick={resetDefaults}>
                    Reset to Defaults
                </button>
                <button type="button" className="btn btn-primary" disabled={!canEdit || saving} onClick={() => void save()}>
                    {saving ? <TevuLoader size="sm" centered={false} label="Saving cost profile" /> : 'Save Cost Profile'}
                </button>
            </div>
            {saveError ? <p className="text-end text-sm text-danger">{saveError}</p> : null}
            </div>
        </div>
    );
}
