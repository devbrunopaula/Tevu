'use client';

import { TevuLoader } from '@/components/elements/tevu-loader';
import { CostProfileInput } from '@/components/settings/cost-profile/cost-profile-input';
import { CostProfileModeSwitch } from '@/components/settings/cost-profile/cost-profile-mode-switch';
import { CostProfilePreviewBanner } from '@/components/settings/cost-profile/cost-profile-preview-banner';
import IconLock from '@/components/icon/icon-lock';
import IconDroplet from '@/components/icon/icon-droplet';
import IconChartSquare from '@/components/icon/icon-chart-square';
import {
    calculateCostProfileMetrics,
    calculateFuelCostPerMile,
    formatMoneyPerMile,
} from '@/lib/cost-profile/calculations';
import { COST_PROFILE_DEFAULTS } from '@/lib/cost-profile/defaults';
import { formatCountInput, formatDecimalInput, formatMoneyInput, parseNumericInput } from '@/lib/cost-profile/format';
import type { CostProfileMetrics, CostProfileMode, CostProfileRecord } from '@/lib/cost-profile/types';
import { useCallback, useEffect, useMemo, useState } from 'react';

type LoadState =
    | { status: 'loading' }
    | { status: 'ready'; profile: CostProfileRecord; metrics: CostProfileMetrics; canEdit: boolean }
    | { status: 'error'; message: string };

type FieldBag = {
    mode: CostProfileMode;
    estimatedAnnualMiles: string;
    insuranceMonthly: string;
    permitsAnnual: string;
    truckTrailerPaymentMonthly: string;
    eldSoftwareMonthly: string;
    fuelPricePerGallon: string;
    fuelMpg: string;
    maintenancePerMile: string;
    tiresPerMile: string;
    driverPayPerMile: string;
    targetMarginPercent: string;
    soloAllOtherPerMile: string;
};

function fieldsFromProfile(profile: CostProfileRecord): FieldBag {
    return {
        mode: profile.mode,
        estimatedAnnualMiles: formatCountInput(profile.estimatedAnnualMiles),
        insuranceMonthly: formatMoneyInput(profile.insuranceMonthly),
        permitsAnnual: formatMoneyInput(profile.permitsAnnual),
        truckTrailerPaymentMonthly: formatMoneyInput(profile.truckTrailerPaymentMonthly),
        eldSoftwareMonthly: formatMoneyInput(profile.eldSoftwareMonthly),
        fuelPricePerGallon: formatDecimalInput(profile.fuelPricePerGallon),
        fuelMpg: formatDecimalInput(profile.fuelMpg),
        maintenancePerMile: formatDecimalInput(profile.maintenancePerMile),
        tiresPerMile: formatDecimalInput(profile.tiresPerMile),
        driverPayPerMile: formatDecimalInput(profile.driverPayPerMile),
        targetMarginPercent: String(Math.round(profile.targetMarginPercent)),
        soloAllOtherPerMile: formatDecimalInput(profile.soloAllOtherPerMile),
    };
}

function profileFromFields(fields: FieldBag, seed: CostProfileRecord): CostProfileRecord | null {
    const requireNumber = (label: string, raw: string): number | { error: string } => {
        const parsed = parseNumericInput(raw);
        if (parsed === null) {
            return { error: `Enter ${label}.` };
        }
        return parsed;
    };

    const fuelPricePerGallon = requireNumber('a fuel price', fields.fuelPricePerGallon);
    if (typeof fuelPricePerGallon === 'object') return null;
    const fuelMpg = requireNumber('average MPG', fields.fuelMpg);
    if (typeof fuelMpg === 'object') return null;
    const targetMarginPercent = requireNumber('a target margin', fields.targetMarginPercent);
    if (typeof targetMarginPercent === 'object') return null;

    if (fields.mode === 'solo') {
        const soloAllOtherPerMile = requireNumber('other costs per mile', fields.soloAllOtherPerMile);
        if (typeof soloAllOtherPerMile === 'object') return null;
        return {
            ...seed,
            mode: 'solo',
            fuelPricePerGallon,
            fuelMpg,
            targetMarginPercent,
            soloAllOtherPerMile,
        };
    }

    const estimatedAnnualMiles = requireNumber('estimated annual miles', fields.estimatedAnnualMiles);
    if (typeof estimatedAnnualMiles === 'object') return null;
    const insuranceMonthly = requireNumber('insurance', fields.insuranceMonthly);
    if (typeof insuranceMonthly === 'object') return null;
    const permitsAnnual = requireNumber('permits', fields.permitsAnnual);
    if (typeof permitsAnnual === 'object') return null;
    const truckTrailerPaymentMonthly = requireNumber('truck payment', fields.truckTrailerPaymentMonthly);
    if (typeof truckTrailerPaymentMonthly === 'object') return null;
    const eldSoftwareMonthly = requireNumber('software costs', fields.eldSoftwareMonthly);
    if (typeof eldSoftwareMonthly === 'object') return null;
    const maintenancePerMile = requireNumber('maintenance', fields.maintenancePerMile);
    if (typeof maintenancePerMile === 'object') return null;
    const tiresPerMile = requireNumber('tires', fields.tiresPerMile);
    if (typeof tiresPerMile === 'object') return null;
    const driverPayPerMile = requireNumber('driver pay', fields.driverPayPerMile);
    if (typeof driverPayPerMile === 'object') return null;

    return {
        mode: 'fleet',
        estimatedAnnualMiles,
        insuranceMonthly,
        permitsAnnual,
        truckTrailerPaymentMonthly,
        eldSoftwareMonthly,
        fuelPricePerGallon,
        fuelMpg,
        maintenancePerMile,
        tiresPerMile,
        driverPayPerMile,
        targetMarginPercent,
        soloAllOtherPerMile: seed.soloAllOtherPerMile,
    };
}

export function CostProfilePanel({ tenantId }: { tenantId: string }) {
    const [load, setLoad] = useState<LoadState>({ status: 'loading' });
    const [seedProfile, setSeedProfile] = useState<CostProfileRecord>(COST_PROFILE_DEFAULTS);
    const [fields, setFields] = useState<FieldBag>(() => fieldsFromProfile(COST_PROFILE_DEFAULTS));
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');
    const [touched, setTouched] = useState(false);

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
            setTouched(false);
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
        setTouched(true);
        setSaveError('');
    };

    const save = async () => {
        if (!canEdit || !liveProfile) {
            setSaveError('Enter valid values before saving.');
            setTouched(true);
            return;
        }
        setSaving(true);
        setSaveError('');
        try {
            const body =
                liveProfile.mode === 'solo'
                    ? {
                          tenantId,
                          mode: 'solo',
                          fuelPricePerGallon: liveProfile.fuelPricePerGallon,
                          fuelMpg: liveProfile.fuelMpg,
                          soloAllOtherPerMile: liveProfile.soloAllOtherPerMile,
                          targetMarginPercent: liveProfile.targetMarginPercent,
                      }
                    : {
                          tenantId,
                          mode: 'fleet',
                          estimatedAnnualMiles: liveProfile.estimatedAnnualMiles,
                          insuranceMonthly: liveProfile.insuranceMonthly,
                          permitsAnnual: liveProfile.permitsAnnual,
                          truckTrailerPaymentMonthly: liveProfile.truckTrailerPaymentMonthly,
                          eldSoftwareMonthly: liveProfile.eldSoftwareMonthly,
                          fuelPricePerGallon: liveProfile.fuelPricePerGallon,
                          fuelMpg: liveProfile.fuelMpg,
                          maintenancePerMile: liveProfile.maintenancePerMile,
                          tiresPerMile: liveProfile.tiresPerMile,
                          driverPayPerMile: liveProfile.driverPayPerMile,
                          targetMarginPercent: liveProfile.targetMarginPercent,
                      };

            const response = await fetch('/api/settings/cost-profile', {
                method: 'PATCH',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(body),
            });
            const payload = (await response.json()) as { error?: string; profile?: CostProfileRecord; metrics?: CostProfileMetrics; canEdit?: boolean };
            if (!response.ok || !payload.profile || !payload.metrics) {
                setSaveError(payload.error ?? 'Could not save cost profile.');
                return;
            }
            setSeedProfile(payload.profile);
            setFields(fieldsFromProfile(payload.profile));
            setLoad({ status: 'ready', profile: payload.profile, metrics: payload.metrics, canEdit: payload.canEdit === true });
            setTouched(false);
        } catch {
            setSaveError('Could not save cost profile.');
        } finally {
            setSaving(false);
        }
    };

    const resetDefaults = () => {
        const defaults = fieldsFromProfile(COST_PROFILE_DEFAULTS);
        setFields((current) => ({ ...defaults, mode: current.mode }));
        setTouched(true);
        setSaveError('');
    };

    const fixedPerMile = metrics.fixedPerMile;
    const fuelPerMile = metrics.fuelPerMile;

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
        <div className="space-y-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div>
                    <h1 className="text-xl font-bold text-black sm:text-[22px] dark:text-white-light">Cost Profile</h1>
                    <p className="mt-1 max-w-3xl text-sm text-white-dark">
                        Set your real operating costs so Profit Map and load reports automatically highlight profitable lanes.
                    </p>
                </div>
                <CostProfileModeSwitch
                    mode={fields.mode}
                    disabled={!canEdit || saving}
                    onChange={(mode) => {
                        patchField('mode', mode);
                    }}
                />
            </div>

            <CostProfilePreviewBanner profile={previewProfile} />

            {fields.mode === 'solo' ? (
                <div className="panel mx-auto max-w-[720px] border border-[#e0e6ed] shadow-[0_2px_3px_rgba(0,0,0,0.04)]">
                    <h2 className="text-lg font-bold text-black dark:text-white-light">Quick Cost Setup</h2>
                    <p className="mt-1 text-[13px] text-white-dark sm:whitespace-nowrap">Four simple numbers are all you need to see which loads make money.</p>
                    <div className="my-5 border-b border-[#e0e6ed]" />
                    <div className="space-y-5">
                        <CostProfileInput
                            id="solo-fuel-price"
                            label="Average Fuel Price ($/gal)"
                            value={fields.fuelPricePerGallon}
                            onChange={(value) => patchField('fuelPricePerGallon', value)}
                            prefix="$"
                            suffix="/gal"
                            disabled={!canEdit || saving}
                        />
                        <CostProfileInput
                            id="solo-mpg"
                            label="Average Truck MPG"
                            value={fields.fuelMpg}
                            onChange={(value) => patchField('fuelMpg', value)}
                            suffix="MPG"
                            disabled={!canEdit || saving}
                        />
                        <CostProfileInput
                            id="solo-other"
                            label="All Other Costs per Mile (Insurance, Permits & Maintenance)"
                            value={fields.soloAllOtherPerMile}
                            onChange={(value) => patchField('soloAllOtherPerMile', value)}
                            prefix="$"
                            suffix="/mi"
                            disabled={!canEdit || saving}
                        />
                        <CostProfileInput
                            id="solo-margin"
                            label="Target Profit Margin (%)"
                            value={fields.targetMarginPercent}
                            onChange={(value) => patchField('targetMarginPercent', value)}
                            suffix="%"
                            disabled={!canEdit || saving}
                            inputMode="numeric"
                        />
                    </div>
                    <div className="mt-6 border-t border-[#e0e6ed] pt-5">
                        <SoloFooterActions
                            canEdit={canEdit}
                            saving={saving}
                            saveError={saveError}
                            touched={touched}
                            onSave={() => void save()}
                            onSwitchFleet={() => patchField('mode', 'fleet')}
                        />
                    </div>
                </div>
            ) : (
                <div className="space-y-6">
                    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                        <div className="panel border border-[#e0e6ed] shadow-[0_2px_3px_rgba(0,0,0,0.04)]">
                            <div className="mb-5 flex items-start gap-3">
                                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                    <IconLock className="h-5 w-5" />
                                </span>
                                <div>
                                    <h2 className="text-lg font-bold">Fixed Costs</h2>
                                    <p className="text-[13px] text-white-dark">Spread across your estimated annual miles.</p>
                                </div>
                            </div>
                            <div className="mb-5 border-b border-[#e0e6ed]" />
                            <div className="space-y-5">
                                <CostProfileInput
                                    id="fleet-miles"
                                    label="Estimated Annual Miles"
                                    value={fields.estimatedAnnualMiles}
                                    onChange={(value) => patchField('estimatedAnnualMiles', value)}
                                    suffix="mi/yr"
                                    disabled={!canEdit || saving}
                                />
                                <CostProfileInput
                                    id="fleet-insurance"
                                    label="Insurance (Monthly)"
                                    value={fields.insuranceMonthly}
                                    onChange={(value) => patchField('insuranceMonthly', value)}
                                    prefix="$"
                                    suffix="/mo"
                                    disabled={!canEdit || saving}
                                />
                                <CostProfileInput
                                    id="fleet-permits"
                                    label="Permits, Plates & IFTA (Annual)"
                                    value={fields.permitsAnnual}
                                    onChange={(value) => patchField('permitsAnnual', value)}
                                    prefix="$"
                                    suffix="/yr"
                                    disabled={!canEdit || saving}
                                />
                                <CostProfileInput
                                    id="fleet-payment"
                                    label="Truck & Trailer Payment (Monthly)"
                                    value={fields.truckTrailerPaymentMonthly}
                                    onChange={(value) => patchField('truckTrailerPaymentMonthly', value)}
                                    prefix="$"
                                    suffix="/mo"
                                    disabled={!canEdit || saving}
                                />
                                <CostProfileInput
                                    id="fleet-eld"
                                    label="ELD, Software & Misc Fixed (Monthly)"
                                    value={fields.eldSoftwareMonthly}
                                    onChange={(value) => patchField('eldSoftwareMonthly', value)}
                                    prefix="$"
                                    suffix="/mo"
                                    disabled={!canEdit || saving}
                                />
                            </div>
                            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#e0e6ed] pt-4">
                                <p className="font-semibold text-[#3b3f5c]">Fixed costs per mile</p>
                                <span className="rounded-full bg-primary/10 px-3 py-1 text-[13px] font-bold text-primary">Fixed Cost: {formatMoneyPerMile(fixedPerMile)}</span>
                            </div>
                        </div>

                        <div className="space-y-6">
                            <div className="panel border border-[#e0e6ed] shadow-[0_2px_3px_rgba(0,0,0,0.04)]">
                                <div className="mb-5 flex items-start gap-3">
                                    <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                        <IconDroplet className="h-5 w-5" />
                                    </span>
                                    <div>
                                        <h2 className="text-lg font-bold">Variable Costs</h2>
                                        <p className="text-[13px] text-white-dark">Costs that change with every mile you drive.</p>
                                    </div>
                                </div>
                                <div className="mb-5 border-b border-[#e0e6ed]" />
                                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                                    <CostProfileInput
                                        id="fleet-fuel-price"
                                        label="Average Fuel Price"
                                        value={fields.fuelPricePerGallon}
                                        onChange={(value) => patchField('fuelPricePerGallon', value)}
                                        prefix="$"
                                        suffix="/gal"
                                        disabled={!canEdit || saving}
                                    />
                                    <CostProfileInput
                                        id="fleet-mpg"
                                        label="Average Fuel Economy"
                                        value={fields.fuelMpg}
                                        onChange={(value) => patchField('fuelMpg', value)}
                                        suffix="MPG"
                                        disabled={!canEdit || saving}
                                        extraLabel={
                                            <span className="rounded-full bg-[#e0e6ed] px-3 py-1 text-[12px] font-bold text-[#3b3f5c]">Fuel: {formatMoneyPerMile(fuelPerMile)}</span>
                                        }
                                    />
                                </div>
                                <div className="mt-5 space-y-5">
                                    <CostProfileInput
                                        id="fleet-maintenance"
                                        label="Maintenance & Repairs Reserve"
                                        value={fields.maintenancePerMile}
                                        onChange={(value) => patchField('maintenancePerMile', value)}
                                        prefix="$"
                                        suffix="/mi"
                                        disabled={!canEdit || saving}
                                    />
                                    <CostProfileInput
                                        id="fleet-tires"
                                        label="Tires & Wear"
                                        value={fields.tiresPerMile}
                                        onChange={(value) => patchField('tiresPerMile', value)}
                                        prefix="$"
                                        suffix="/mi"
                                        disabled={!canEdit || saving}
                                    />
                                    <CostProfileInput
                                        id="fleet-driver"
                                        label="Driver Pay / Owner Draw & Tolls"
                                        value={fields.driverPayPerMile}
                                        onChange={(value) => patchField('driverPayPerMile', value)}
                                        prefix="$"
                                        suffix="/mi"
                                        disabled={!canEdit || saving}
                                    />
                                </div>
                                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#e0e6ed] pt-4">
                                    <p className="font-semibold text-[#3b3f5c]">Variable costs per mile</p>
                                    <span className="rounded-full bg-primary/10 px-3 py-1 text-[13px] font-bold text-primary">Variable Cost: {formatMoneyPerMile(metrics.variablePerMile)}</span>
                                </div>
                            </div>

                            <div className="panel border border-[#e0e6ed] shadow-[0_2px_3px_rgba(0,0,0,0.04)]">
                                <div className="mb-5 flex items-start gap-3">
                                    <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                        <IconChartSquare className="h-5 w-5" />
                                    </span>
                                    <div>
                                        <h2 className="text-lg font-bold">Target Margin</h2>
                                        <p className="text-[13px] text-white-dark">The profit margin you want to earn above break-even.</p>
                                    </div>
                                </div>
                                <div className="mb-5 border-b border-[#e0e6ed]" />
                                <label className="mb-3 block font-semibold">Target Profit Margin</label>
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
                        </div>
                    </div>

                    <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                        <button type="button" className="btn btn-outline-dark" disabled={!canEdit || saving} onClick={resetDefaults}>
                            Reset to Defaults
                        </button>
                        <button type="button" className="btn btn-primary" disabled={!canEdit || saving} onClick={() => void save()}>
                            {saving ? <TevuLoader size="sm" centered={false} label="Saving cost profile" /> : 'Save Cost Profile'}
                        </button>
                    </div>
                    {saveError ? <p className="text-end text-sm text-danger">{saveError}</p> : null}
                </div>
            )}
        </div>
    );
}

function SoloFooterActions({
    canEdit,
    saving,
    saveError,
    touched,
    onSave,
    onSwitchFleet,
}: {
    canEdit: boolean;
    saving: boolean;
    saveError: string;
    touched: boolean;
    onSave: () => void;
    onSwitchFleet: () => void;
}) {
    return (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <button type="button" onClick={onSwitchFleet} className="text-left text-[13px] font-semibold text-primary hover:underline">
                Want to itemize insurance, permits, and payments? Switch to Full Breakdown →
            </button>
            <button type="button" className="btn btn-primary w-full sm:w-auto" disabled={!canEdit || saving} onClick={onSave}>
                {saving ? <TevuLoader size="sm" centered={false} label="Saving cost profile" /> : 'Save Cost Profile'}
            </button>
            {saveError && touched ? <p className="text-sm text-danger sm:col-span-2">{saveError}</p> : null}
        </div>
    );
}