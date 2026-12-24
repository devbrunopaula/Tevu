'use client';

import Link from 'next/link';
import { TevuLoader } from '@/components/elements/tevu-loader';
import { CostPerMileSummary } from '@/components/settings/cost-profile/cost-per-mile-summary';
import IconInfoCircle from '@/components/icon/icon-info-circle';
import IconLock from '@/components/icon/icon-lock';
import {
    calculateCostProfileMetrics,
    contributionPerMile,
    formatMoneyPerMile,
    formatMonthlyDollars,
    formatSpreadPerMile,
} from '@/lib/cost-profile/calculations';
import { COST_PROFILE_DEFAULTS } from '@/lib/cost-profile/defaults';
import { formatCountInput, formatDecimalInput, formatMoneyInput, parseNumericInput } from '@/lib/cost-profile/format';
import { applyFuelAutoSources, toggleFuelLock } from '@/lib/cost-profile/fuel-locks';
import type { CostProfileAutoSources, CostProfileRecord, FuelLockField } from '@/lib/cost-profile/types';
import { useCallback, useEffect, useMemo, useState } from 'react';

type LoadState =
    | { status: 'loading' }
    | { status: 'ready'; profile: CostProfileRecord; canEdit: boolean; auto: CostProfileAutoSources }
    | { status: 'error'; message: string };

type FieldBag = {
    monthlyMiles: string;
    targetMarginPercent: string;
    fuelPricePerGallon: string;
    fuelMpg: string;
    monthlyGallons: string;
    truckTrailerPaymentMonthly: string;
    insuranceMonthly: string;
    licensePlatesMonthly: string;
    permitsPrepassMonthly: string;
    subscriptionsMonthly: string;
    parkingStorageMonthly: string;
    accountingOfficeMonthly: string;
    miscellaneousFixedMonthly: string;
    maintenanceRepairsMonthly: string;
    tiresMonthly: string;
    defOilMonthly: string;
    tollsScalesMonthly: string;
    foodLodgingMonthly: string;
    truckWashSuppliesMonthly: string;
    freightRelatedMonthly: string;
    miscellaneousVariableMonthly: string;
};

const EMPTY_AUTO: CostProfileAutoSources = { dieselPricePerGallon: null, mpg: null, monthlyGallons: null };

function fieldsFromProfile(profile: CostProfileRecord): FieldBag {
    return {
        monthlyMiles: formatCountInput(profile.monthlyMiles),
        targetMarginPercent: String(Math.round(profile.targetMarginPercent)),
        fuelPricePerGallon: formatDecimalInput(profile.fuelPricePerGallon),
        fuelMpg: formatDecimalInput(profile.fuelMpg, 1),
        monthlyGallons: formatCountInput(profile.monthlyGallons),
        truckTrailerPaymentMonthly: formatMoneyInput(profile.truckTrailerPaymentMonthly),
        insuranceMonthly: formatMoneyInput(profile.insuranceMonthly),
        licensePlatesMonthly: formatMoneyInput(profile.licensePlatesMonthly),
        permitsPrepassMonthly: formatMoneyInput(profile.permitsPrepassMonthly),
        subscriptionsMonthly: formatMoneyInput(profile.subscriptionsMonthly),
        parkingStorageMonthly: formatMoneyInput(profile.parkingStorageMonthly),
        accountingOfficeMonthly: formatMoneyInput(profile.accountingOfficeMonthly),
        miscellaneousFixedMonthly: formatMoneyInput(profile.miscellaneousFixedMonthly),
        maintenanceRepairsMonthly: formatMoneyInput(profile.maintenanceRepairsMonthly),
        tiresMonthly: formatMoneyInput(profile.tiresMonthly),
        defOilMonthly: formatMoneyInput(profile.defOilMonthly),
        tollsScalesMonthly: formatMoneyInput(profile.tollsScalesMonthly),
        foodLodgingMonthly: formatMoneyInput(profile.foodLodgingMonthly),
        truckWashSuppliesMonthly: formatMoneyInput(profile.truckWashSuppliesMonthly),
        freightRelatedMonthly: formatMoneyInput(profile.freightRelatedMonthly),
        miscellaneousVariableMonthly: formatMoneyInput(profile.miscellaneousVariableMonthly),
    };
}

function numberOr(raw: string, fallback: number): number {
    const parsed = parseNumericInput(raw);
    return parsed === null ? fallback : parsed;
}

function profileFromFields(fields: FieldBag, seed: CostProfileRecord, auto: CostProfileAutoSources): CostProfileRecord | null {
    const monthlyMiles = parseNumericInput(fields.monthlyMiles);
    const targetMarginPercent = parseNumericInput(fields.targetMarginPercent);
    if (monthlyMiles === null || monthlyMiles <= 0 || targetMarginPercent === null) {
        return null;
    }
    const next: CostProfileRecord = {
        ...seed,
        mode: 'fleet',
        monthlyMiles,
        estimatedAnnualMiles: Math.round(monthlyMiles * 12),
        targetMarginPercent,
        fuelPricePerGallon: numberOr(fields.fuelPricePerGallon, seed.fuelPricePerGallon),
        fuelMpg: numberOr(fields.fuelMpg, seed.fuelMpg),
        monthlyGallons: numberOr(fields.monthlyGallons, seed.monthlyGallons),
        truckTrailerPaymentMonthly: numberOr(fields.truckTrailerPaymentMonthly, 0),
        insuranceMonthly: numberOr(fields.insuranceMonthly, 0),
        licensePlatesMonthly: numberOr(fields.licensePlatesMonthly, 0),
        permitsPrepassMonthly: numberOr(fields.permitsPrepassMonthly, 0),
        subscriptionsMonthly: numberOr(fields.subscriptionsMonthly, 0),
        parkingStorageMonthly: numberOr(fields.parkingStorageMonthly, 0),
        accountingOfficeMonthly: numberOr(fields.accountingOfficeMonthly, 0),
        miscellaneousFixedMonthly: numberOr(fields.miscellaneousFixedMonthly, 0),
        maintenanceRepairsMonthly: numberOr(fields.maintenanceRepairsMonthly, 0),
        tiresMonthly: numberOr(fields.tiresMonthly, 0),
        defOilMonthly: numberOr(fields.defOilMonthly, 0),
        tollsScalesMonthly: numberOr(fields.tollsScalesMonthly, 0),
        foodLodgingMonthly: numberOr(fields.foodLodgingMonthly, 0),
        truckWashSuppliesMonthly: numberOr(fields.truckWashSuppliesMonthly, 0),
        freightRelatedMonthly: numberOr(fields.freightRelatedMonthly, 0),
        miscellaneousVariableMonthly: numberOr(fields.miscellaneousVariableMonthly, 0),
    };
    return applyFuelAutoSources(next, auto);
}

function formatLastUpdated(value: string | null): string {
    if (!value) {
        return 'Last updated just now';
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return 'Last updated just now';
    }
    const day = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    return `Last updated ${day} · ${time}`;
}

function MoneyField({
    id,
    label,
    hint,
    value,
    perMile,
    disabled,
    onChange,
}: {
    id: string;
    label: string;
    hint?: string;
    value: string;
    perMile: number;
    disabled: boolean;
    onChange: (value: string) => void;
}) {
    return (
        <label htmlFor={id} className="block rounded-md border border-[#e0e6ed] px-3 py-2 dark:border-[#1b2e4b]">
            <span className="flex items-start justify-between gap-2">
                <span className="text-[13px] font-semibold text-[#0e1726] dark:text-white-light">
                    {label}
                    {hint ? <span className="ml-1 font-medium text-white-dark">({hint})</span> : null}
                </span>
                <span className="shrink-0 text-[12px] font-bold text-[#2889FE]">{formatMoneyPerMile(perMile)}</span>
            </span>
            <span className="mt-1 flex items-center gap-1">
                <span className="shrink-0 text-sm font-semibold text-white-dark">$</span>
                <input
                    id={id}
                    className="form-input min-w-0 border-0 !bg-transparent px-0 py-0 text-base font-bold text-[#0e1726] shadow-none focus:ring-0 dark:!bg-transparent dark:text-white-light"
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                    disabled={disabled}
                    inputMode="decimal"
                />
                <span className="shrink-0 whitespace-nowrap text-[12px] font-semibold text-white-dark">/ mo</span>
            </span>
        </label>
    );
}

function FuelTile({
    id,
    label,
    value,
    unit,
    sublabel,
    locked,
    editable,
    highlight,
    disabled,
    onChange,
    onToggleLock,
}: {
    id: string;
    label: string;
    value: string;
    unit: string;
    sublabel: string;
    locked?: boolean;
    editable?: boolean;
    highlight?: boolean;
    disabled: boolean;
    onChange?: (value: string) => void;
    onToggleLock?: () => void;
}) {
    const valueClass = highlight
        ? 'text-[#2889FE] dark:text-[#2889FE]'
        : locked
          ? 'text-success dark:text-success'
          : 'text-[#001C56] dark:text-white-light';
    return (
        <div className={`rounded-md border px-3 py-2 ${highlight ? 'border-[#2889FE]/30 bg-[#2889FE]/5 dark:bg-[#2889FE]/10' : 'border-[#e0e6ed] dark:border-[#1b2e4b]'}`}>
            <div className="flex items-start justify-between gap-2">
                <p className="text-[12px] font-semibold text-white-dark">{label}</p>
                {onToggleLock ? (
                    <button
                        type="button"
                        className={`rounded p-0.5 ${locked ? 'text-success dark:text-success' : 'text-[#001C56] dark:text-white-light'}`}
                        onClick={onToggleLock}
                        disabled={disabled}
                        aria-pressed={locked}
                        aria-label={locked ? `Unlock ${label}` : `Lock ${label}`}
                    >
                        <IconLock className="h-4 w-4" />
                    </button>
                ) : null}
            </div>
            <div className="mt-1 flex items-baseline gap-1">
                {editable && onChange ? (
                    <input
                        id={id}
                        className={`form-input min-w-0 w-full border-0 !bg-transparent px-0 py-0 text-lg font-extrabold shadow-none focus:ring-0 dark:!bg-transparent ${valueClass}`}
                        value={value}
                        onChange={(event) => onChange(event.target.value)}
                        disabled={disabled || locked}
                        inputMode="decimal"
                    />
                ) : (
                    <p id={id} className={`text-lg font-extrabold ${valueClass}`}>
                        {value}
                    </p>
                )}
                <span className="shrink-0 whitespace-nowrap text-[12px] font-semibold text-white-dark">{unit}</span>
            </div>
            <p className="mt-1 text-[11px] text-white-dark">{sublabel}</p>
        </div>
    );
}

export function CostProfilePanel({ tenantId }: { tenantId: string }) {
    const [load, setLoad] = useState<LoadState>({ status: 'loading' });
    const [seedProfile, setSeedProfile] = useState<CostProfileRecord>(COST_PROFILE_DEFAULTS);
    const [auto, setAuto] = useState<CostProfileAutoSources>(EMPTY_AUTO);
    const [fields, setFields] = useState<FieldBag>(() => fieldsFromProfile(COST_PROFILE_DEFAULTS));
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');
    const [savedToast, setSavedToast] = useState(false);

    const liveProfile = useMemo(() => profileFromFields(fields, seedProfile, auto), [fields, seedProfile, auto]);
    const previewProfile = useMemo(() => liveProfile ?? (load.status === 'ready' ? applyFuelAutoSources(load.profile, auto) : COST_PROFILE_DEFAULTS), [liveProfile, load, auto]);
    const metrics = useMemo(() => calculateCostProfileMetrics(previewProfile), [previewProfile]);

    const loadProfile = useCallback(async () => {
        setLoad({ status: 'loading' });
        try {
            const response = await fetch(`/api/settings/cost-profile?tenantId=${encodeURIComponent(tenantId)}`, { cache: 'no-store' });
            const payload = (await response.json()) as {
                error?: string;
                profile?: CostProfileRecord;
                canEdit?: boolean;
                auto?: CostProfileAutoSources;
            };
            if (!response.ok || !payload.profile) {
                setLoad({ status: 'error', message: payload.error ?? 'Could not load cost profile.' });
                return;
            }
            const nextAuto = payload.auto ?? EMPTY_AUTO;
            const profile = applyFuelAutoSources(payload.profile, nextAuto);
            setSeedProfile(profile);
            setAuto(nextAuto);
            setFields(fieldsFromProfile(profile));
            setLoad({ status: 'ready', profile, canEdit: payload.canEdit === true, auto: nextAuto });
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

    const toggleLock = (field: FuelLockField) => {
        if (!canEdit || saving) return;
        const current = liveProfile ?? seedProfile;
        const next = toggleFuelLock(current, field, auto);
        setSeedProfile(next);
        setFields(fieldsFromProfile(next));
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
                    subscriptionsMonthly: liveProfile.subscriptionsMonthly,
                    parkingStorageMonthly: liveProfile.parkingStorageMonthly,
                    accountingOfficeMonthly: liveProfile.accountingOfficeMonthly,
                    miscellaneousFixedMonthly: liveProfile.miscellaneousFixedMonthly,
                    fuelPricePerGallon: liveProfile.fuelPricePerGallon,
                    fuelMpg: liveProfile.fuelMpg,
                    monthlyGallons: liveProfile.monthlyGallons,
                    fuelPriceLocked: liveProfile.fuelPriceLocked,
                    fuelMpgLocked: liveProfile.fuelMpgLocked,
                    monthlyGallonsLocked: liveProfile.monthlyGallonsLocked,
                    fuelMonthly: liveProfile.fuelMonthly,
                    maintenanceRepairsMonthly: liveProfile.maintenanceRepairsMonthly,
                    tiresMonthly: liveProfile.tiresMonthly,
                    defOilMonthly: liveProfile.defOilMonthly,
                    tollsScalesMonthly: liveProfile.tollsScalesMonthly,
                    foodLodgingMonthly: liveProfile.foodLodgingMonthly,
                    truckWashSuppliesMonthly: liveProfile.truckWashSuppliesMonthly,
                    freightRelatedMonthly: liveProfile.freightRelatedMonthly,
                    miscellaneousVariableMonthly: liveProfile.miscellaneousVariableMonthly,
                    targetMarginPercent: liveProfile.targetMarginPercent,
                }),
            });
            const payload = (await response.json()) as { error?: string; profile?: CostProfileRecord; canEdit?: boolean; auto?: CostProfileAutoSources };
            if (!response.ok || !payload.profile) {
                setSaveError(payload.error ?? 'Could not save cost profile.');
                return;
            }
            const nextAuto = payload.auto ?? auto;
            const profile = applyFuelAutoSources(payload.profile, nextAuto);
            setSeedProfile(profile);
            setAuto(nextAuto);
            setFields(fieldsFromProfile(profile));
            setLoad({ status: 'ready', profile, canEdit: payload.canEdit === true, auto: nextAuto });
            setSavedToast(true);
        } catch {
            setSaveError('Could not save cost profile.');
        } finally {
            setSaving(false);
        }
    };

    if (load.status === 'loading') {
        return <TevuLoader label="Loading cost profile" />;
    }

    if (load.status === 'error') {
        return (
            <div className="-mt-5 pt-[10px] sm:-mt-6 xl:-mt-6">
                <div className="mb-[10px]">
                    <Link href="/settings" className="tevu-page-back !mb-[10px]">
                        ← Back to Settings
                    </Link>
                    <h1 className="tevu-page-title">Cost Per Mile</h1>
                </div>
                <div className="panel">
                    <p className="text-danger">{load.message}</p>
                    <button type="button" className="btn btn-primary mt-4" onClick={() => void loadProfile()}>
                        Try again
                    </button>
                </div>
            </div>
        );
    }

    const miles = previewProfile.monthlyMiles;
    const gallonsLabel = formatCountInput(previewProfile.monthlyGallons);

    return (
        <div className="-mt-5 pt-[10px] sm:-mt-6 xl:-mt-6">
            <div className="mb-[10px] flex flex-col gap-[10px] xl:flex-row xl:items-end xl:justify-between">
                <div>
                    <Link href="/settings" className="tevu-page-back !mb-[10px]">
                        ← Back to Settings
                    </Link>
                    <h1 className="tevu-page-title">Cost Per Mile</h1>
                </div>
                <p className="hidden text-right text-[12px] text-white-dark xl:block">
                    {formatCountInput(previewProfile.monthlyMiles)} monthly miles · {Math.round(previewProfile.targetMarginPercent)}% target margin · Live sync with Profit Map
                </p>
            </div>

            <div className="mb-[10px] xl:hidden">
                <button
                    type="button"
                    className="btn w-full bg-[#2889FE] text-white shadow-none hover:bg-[#1d74e0] disabled:opacity-60"
                    disabled={!canEdit || saving}
                    onClick={() => void save()}
                >
                    {saving ? <TevuLoader size="sm" centered={false} label="Saving cost profile" /> : 'Save Costs'}
                </button>
            </div>

            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
                <div className="flex min-w-0 flex-col gap-4">
                    <section className="panel border border-[#e0e6ed] p-4 shadow-[0_2px_3px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <label htmlFor="monthly-miles" className="block">
                                <span className="mb-1 block text-[13px] font-semibold text-[#0e1726] dark:text-white-light">Total Monthly Miles Driven (loaded + deadhead)</span>
                                <span className="flex items-center rounded-md border border-[#e0e6ed] px-3 py-2 dark:border-[#1b2e4b]">
                                    <input
                                        id="monthly-miles"
                                        className="form-input min-w-0 border-0 !bg-transparent px-0 py-0 text-base font-bold shadow-none focus:ring-0 dark:!bg-transparent dark:text-white-light"
                                        value={fields.monthlyMiles}
                                        onChange={(event) => patchField('monthlyMiles', event.target.value)}
                                        disabled={!canEdit || saving}
                                        inputMode="numeric"
                                    />
                                    <span className="shrink-0 whitespace-nowrap text-[12px] font-semibold text-white-dark">mi / mo</span>
                                </span>
                            </label>
                            <label htmlFor="target-margin" className="block">
                                <span className="mb-1 flex items-center justify-between gap-2 text-[13px] font-semibold text-[#0e1726] dark:text-white-light">
                                    Target Profit Margin
                                    <span className="text-[12px] font-bold text-[#2889FE]">{formatSpreadPerMile(metrics.profitSpreadPerMile)} spread</span>
                                </span>
                                <span className="flex items-center rounded-md border border-[#e0e6ed] px-3 py-2 dark:border-[#1b2e4b]">
                                    <input
                                        id="target-margin"
                                        className="form-input min-w-0 border-0 !bg-transparent px-0 py-0 text-base font-bold shadow-none focus:ring-0 dark:!bg-transparent dark:text-white-light"
                                        value={fields.targetMarginPercent}
                                        onChange={(event) => patchField('targetMarginPercent', event.target.value)}
                                        disabled={!canEdit || saving}
                                        inputMode="numeric"
                                    />
                                    <span className="shrink-0 whitespace-nowrap text-[12px] font-semibold text-white-dark">%</span>
                                </span>
                            </label>
                        </div>
                    </section>

                    <section className="panel border border-[#e0e6ed] p-4 shadow-[0_2px_3px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-base font-bold text-[#0e1726] dark:text-white-light">Fuel Cost</h2>
                                <span className="rounded-full bg-[#2889FE]/10 px-2 py-0.5 text-[11px] font-bold text-[#2889FE]">Auto-generated · Fuel & IFTA</span>
                            </div>
                            <p className="text-[12px] font-semibold text-[#2889FE] xl:hidden">
                                {formatMonthlyDollars(metrics.fuelMonthly)} · {formatMoneyPerMile(metrics.fuelPerMile)}
                            </p>
                        </div>
                        <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
                            <FuelTile
                                id="diesel-price"
                                label="Diesel Price"
                                value={previewProfile.fuelPriceLocked ? formatDecimalInput(previewProfile.fuelPricePerGallon) : fields.fuelPricePerGallon}
                                unit="$/gal"
                                sublabel={previewProfile.fuelPriceLocked ? 'Est. · U.S. Avg EIA' : 'Manual override'}
                                locked={previewProfile.fuelPriceLocked}
                                editable
                                disabled={!canEdit || saving}
                                onChange={(value) => patchField('fuelPricePerGallon', value)}
                                onToggleLock={() => toggleLock('price')}
                            />
                            <FuelTile
                                id="fuel-mpg"
                                label="Fuel Economy"
                                value={previewProfile.fuelMpgLocked ? formatDecimalInput(previewProfile.fuelMpg, 1) : fields.fuelMpg}
                                unit="MPG"
                                sublabel={`${formatCountInput(miles)} mi ÷ ${gallonsLabel} gal`}
                                locked={previewProfile.fuelMpgLocked}
                                editable
                                disabled={!canEdit || saving}
                                onChange={(value) => patchField('fuelMpg', value)}
                                onToggleLock={() => toggleLock('mpg')}
                            />
                            <FuelTile
                                id="monthly-gallons"
                                label="Monthly Gallons"
                                value={previewProfile.monthlyGallonsLocked ? formatCountInput(previewProfile.monthlyGallons) : fields.monthlyGallons}
                                unit="gal"
                                sublabel="Fuel Stops & IFTA"
                                locked={previewProfile.monthlyGallonsLocked}
                                editable
                                disabled={!canEdit || saving}
                                onChange={(value) => patchField('monthlyGallons', value)}
                                onToggleLock={() => toggleLock('gallons')}
                            />
                            <FuelTile
                                id="fuel-cost-mi"
                                label="Fuel Cost / Mi"
                                value={`$${metrics.fuelPerMile.toFixed(2)}`}
                                unit="/mi"
                                sublabel={formatMonthlyDollars(metrics.fuelMonthly)}
                                highlight
                                disabled
                            />
                        </div>
                        <p className="mt-3 flex items-start gap-1.5 text-[12px] text-white-dark">
                            <IconInfoCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            Locked by default · Fuel & IFTA auto-updates · EIA U.S. avg diesel · Tap a padlock to unlock & edit (navy); tap again to lock (green).
                        </p>
                    </section>

                    <section className="panel border border-[#e0e6ed] p-4 shadow-[0_2px_3px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                        <div className="mb-3 flex items-center justify-between gap-2">
                            <h2 className="text-base font-bold text-[#0e1726] dark:text-white-light">Fixed Costs (Monthly)</h2>
                            <p className="text-[12px] font-semibold text-[#2889FE]">
                                {formatMonthlyDollars(metrics.totalFixedMonthly)} · {formatMoneyPerMile(metrics.fixedPerMile)}
                            </p>
                        </div>
                        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                            <MoneyField id="fixed-truck" label="Truck & Trailer Payment" value={fields.truckTrailerPaymentMonthly} perMile={contributionPerMile(previewProfile.truckTrailerPaymentMonthly, miles)} disabled={!canEdit || saving} onChange={(value) => patchField('truckTrailerPaymentMonthly', value)} />
                            <MoneyField id="fixed-insurance" label="Insurance" hint="Liability, Cargo, Physical Damage, Bobtail" value={fields.insuranceMonthly} perMile={contributionPerMile(previewProfile.insuranceMonthly, miles)} disabled={!canEdit || saving} onChange={(value) => patchField('insuranceMonthly', value)} />
                            <MoneyField id="fixed-plates" label="License Plates" hint="IRP, 2290, IFTA, UCR" value={fields.licensePlatesMonthly} perMile={contributionPerMile(previewProfile.licensePlatesMonthly, miles)} disabled={!canEdit || saving} onChange={(value) => patchField('licensePlatesMonthly', value)} />
                            <MoneyField id="fixed-permits" label="Permits & PrePass" value={fields.permitsPrepassMonthly} perMile={contributionPerMile(previewProfile.permitsPrepassMonthly, miles)} disabled={!canEdit || saving} onChange={(value) => patchField('permitsPrepassMonthly', value)} />
                            <MoneyField id="fixed-subscriptions" label="Subscriptions" hint="ELD, Phone, Load Boards" value={fields.subscriptionsMonthly} perMile={contributionPerMile(previewProfile.subscriptionsMonthly, miles)} disabled={!canEdit || saving} onChange={(value) => patchField('subscriptionsMonthly', value)} />
                            <MoneyField id="fixed-parking" label="Parking & Storage" value={fields.parkingStorageMonthly} perMile={contributionPerMile(previewProfile.parkingStorageMonthly, miles)} disabled={!canEdit || saving} onChange={(value) => patchField('parkingStorageMonthly', value)} />
                            <MoneyField id="fixed-accounting" label="Accounting & Office" value={fields.accountingOfficeMonthly} perMile={contributionPerMile(previewProfile.accountingOfficeMonthly, miles)} disabled={!canEdit || saving} onChange={(value) => patchField('accountingOfficeMonthly', value)} />
                            <MoneyField id="fixed-misc" label="Miscellaneous" value={fields.miscellaneousFixedMonthly} perMile={contributionPerMile(previewProfile.miscellaneousFixedMonthly, miles)} disabled={!canEdit || saving} onChange={(value) => patchField('miscellaneousFixedMonthly', value)} />
                        </div>
                    </section>

                    <section className="panel border border-[#e0e6ed] p-4 shadow-[0_2px_3px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                        <div className="mb-3 flex items-center justify-between gap-2">
                            <h2 className="text-base font-bold text-[#0e1726] dark:text-white-light">Variable Costs — Non-Fuel (Monthly)</h2>
                            <p className="text-[12px] font-semibold text-[#2889FE]">
                                {formatMonthlyDollars(metrics.nonFuelVariableMonthly)} · {formatMoneyPerMile(metrics.nonFuelVariablePerMile)}
                            </p>
                        </div>
                        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                            <MoneyField id="var-maintenance" label="Maintenance & Repairs" value={fields.maintenanceRepairsMonthly} perMile={contributionPerMile(previewProfile.maintenanceRepairsMonthly, miles)} disabled={!canEdit || saving} onChange={(value) => patchField('maintenanceRepairsMonthly', value)} />
                            <MoneyField id="var-tires" label="Tires" value={fields.tiresMonthly} perMile={contributionPerMile(previewProfile.tiresMonthly, miles)} disabled={!canEdit || saving} onChange={(value) => patchField('tiresMonthly', value)} />
                            <MoneyField id="var-def" label="DEF & Oil" value={fields.defOilMonthly} perMile={contributionPerMile(previewProfile.defOilMonthly, miles)} disabled={!canEdit || saving} onChange={(value) => patchField('defOilMonthly', value)} />
                            <MoneyField id="var-tolls" label="Tolls & Scales" value={fields.tollsScalesMonthly} perMile={contributionPerMile(previewProfile.tollsScalesMonthly, miles)} disabled={!canEdit || saving} onChange={(value) => patchField('tollsScalesMonthly', value)} />
                            <MoneyField id="var-food" label="Food & Lodging" value={fields.foodLodgingMonthly} perMile={contributionPerMile(previewProfile.foodLodgingMonthly, miles)} disabled={!canEdit || saving} onChange={(value) => patchField('foodLodgingMonthly', value)} />
                            <MoneyField id="var-wash" label="Truck Wash & Supplies" value={fields.truckWashSuppliesMonthly} perMile={contributionPerMile(previewProfile.truckWashSuppliesMonthly, miles)} disabled={!canEdit || saving} onChange={(value) => patchField('truckWashSuppliesMonthly', value)} />
                            <MoneyField id="var-freight" label="Freight-Related" hint="Lumper, Detention" value={fields.freightRelatedMonthly} perMile={contributionPerMile(previewProfile.freightRelatedMonthly, miles)} disabled={!canEdit || saving} onChange={(value) => patchField('freightRelatedMonthly', value)} />
                            <MoneyField id="var-misc" label="Miscellaneous" value={fields.miscellaneousVariableMonthly} perMile={contributionPerMile(previewProfile.miscellaneousVariableMonthly, miles)} disabled={!canEdit || saving} onChange={(value) => patchField('miscellaneousVariableMonthly', value)} />
                        </div>
                    </section>
                </div>

                <div className="flex flex-col gap-3">
                    <CostPerMileSummary
                        metrics={metrics}
                        targetMarginPercent={previewProfile.targetMarginPercent}
                        canEdit={canEdit}
                        saving={saving}
                        saveLabel="Save Cost Profile"
                        onSave={() => void save()}
                    />
                    {savedToast ? <p className="text-sm font-semibold text-success">Cost profile saved.</p> : null}
                    {saveError ? <p className="text-sm text-danger">{saveError}</p> : null}
                    <p className="text-[12px] text-white-dark">{formatLastUpdated(previewProfile.updatedAt)}</p>
                </div>
            </div>
        </div>
    );
}
