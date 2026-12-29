'use client';

import { AccountFormField } from '@/components/forms/account-form-field';
import { RevenueShareInput } from '@/components/forms/revenue-share-input';
import { CompanyLogoEditor } from '@/components/users/account-settings/company-logo-editor';
import { validateCompanySettingsForm, maskUsPhoneInput } from '@/lib/account/company-settings';
import { US_STATE_NAMES } from '@/lib/geo/us-states';
import {
    equipmentChipFromStored,
    EQUIPMENT_CHIP_TYPES,
    type EquipmentChipType,
    type TrailerMode,
    type TruckShareSetup,
} from '@/lib/onboarding/truck-share';
import { TevuLoader } from '@/components/elements/tevu-loader';
import type { CompanySettingsPreloadState } from '@/lib/account/company-truck-setup-client';
import { WeekPeriodDefinitionCard, weekDefinitionFromSetup } from '@/components/users/account-settings/week-period-definition-card';
import type { AppRole } from '@/lib/auth/access';
import { useEffect, useMemo, useState } from 'react';

type CompanyTabPanelProps = {
    tenantId: string;
    role: AppRole;
    preload: CompanySettingsPreloadState;
};

function setupBody(tenantId: string, fields: Record<string, unknown>) {
    return JSON.stringify({ tenantId, ...fields });
}

export function CompanyTabPanel({ tenantId, preload }: CompanyTabPanelProps) {
    const [hydrated, setHydrated] = useState(false);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');
    const [touched, setTouched] = useState(false);

    const [companyName, setCompanyName] = useState('');
    const [companyAddress, setCompanyAddress] = useState('');
    const [city, setCity] = useState('');
    const [baseState, setBaseState] = useState('');
    const [zipCode, setZipCode] = useState('');
    const [companyPhone, setCompanyPhone] = useState('');
    const [companyEmail, setCompanyEmail] = useState('');
    const [operatingMode, setOperatingMode] = useState<'own_authority' | 'leased_on'>('leased_on');
    const [mcNumber, setMcNumber] = useState('');
    const [usdotNumber, setUsdotNumber] = useState('');

    const [truckUnitNumber, setTruckUnitNumber] = useState('');
    const [revenueSharePercent, setRevenueSharePercent] = useState('65');
    const [trailerMode, setTrailerMode] = useState<TrailerMode>('company_pool');
    const [trailerNumber, setTrailerNumber] = useState('');
    const [equipmentChip, setEquipmentChip] = useState<EquipmentChipType>('Dry Van');
    const [customEquipment, setCustomEquipment] = useState('');

    const [logoUrl, setLogoUrl] = useState<string | null>(null);
    const [logoPath, setLogoPath] = useState<string | null>(null);

    const [initialSnapshot, setInitialSnapshot] = useState('');

    const applySetup = (setup: TruckShareSetup, name: string | null, signedLogo: string | null, mode: 'own_authority' | 'leased_on' = 'leased_on') => {
        const equipmentInit = equipmentChipFromStored(setup.equipmentType);
        const next = {
            companyName: name ?? '',
            companyAddress: setup.companyAddress ?? '',
            city: setup.city ?? '',
            baseState: setup.baseState ?? '',
            zipCode: setup.zipCode ?? '',
            companyPhone: setup.companyPhone ?? '',
            companyEmail: setup.companyEmail ?? '',
            operatingMode: mode,
            mcNumber: setup.mcNumber ?? '',
            usdotNumber: setup.usdotNumber ?? '',
            truckUnitNumber: setup.truckUnitNumber ?? '',
            revenueSharePercent: setup.revenueSharePercent != null ? String(setup.revenueSharePercent) : '65',
            trailerMode: (setup.trailerMode ?? 'company_pool') as TrailerMode,
            trailerNumber: setup.trailerNumber ?? '',
            equipmentChip: equipmentInit.chip,
            customEquipment: equipmentInit.customOther,
            logoPath: setup.logoPath,
        };
        setCompanyName(next.companyName);
        setCompanyAddress(next.companyAddress);
        setCity(next.city);
        setBaseState(next.baseState);
        setZipCode(next.zipCode);
        setCompanyPhone(next.companyPhone);
        setCompanyEmail(next.companyEmail);
        setOperatingMode(next.operatingMode);
        setMcNumber(next.mcNumber);
        setUsdotNumber(next.usdotNumber);
        setTruckUnitNumber(next.truckUnitNumber);
        setRevenueSharePercent(next.revenueSharePercent);
        setTrailerMode(next.trailerMode);
        setTrailerNumber(next.trailerNumber);
        setEquipmentChip(next.equipmentChip);
        setCustomEquipment(next.customEquipment);
        setLogoPath(next.logoPath);
        setLogoUrl(signedLogo);
        setInitialSnapshot(JSON.stringify(next));
    };

    useEffect(() => {
        if (preload.status !== 'ready') {
            setHydrated(false);
            return;
        }
        applySetup(preload.data.setup, preload.data.companyName, preload.data.logoUrl, preload.data.operatingMode === 'own_authority' ? 'own_authority' : 'leased_on');
        setHydrated(true);
    }, [preload, tenantId]);

    const errors = useMemo(
        () =>
            validateCompanySettingsForm({
                companyName,
                companyAddress,
                city,
                baseState,
                zipCode,
                companyPhone,
                companyEmail,
                truckUnitNumber,
                revenueSharePercent,
                equipmentChip,
                customEquipment,
                trailerMode,
                trailerNumber,
            }),
        [
            companyName,
            companyAddress,
            city,
            baseState,
            zipCode,
            companyPhone,
            companyEmail,
            truckUnitNumber,
            revenueSharePercent,
            equipmentChip,
            customEquipment,
            trailerMode,
            trailerNumber,
        ],
    );

    const resetForm = () => {
        try {
            const parsed = JSON.parse(initialSnapshot) as {
                companyName: string;
                companyAddress: string;
                city: string;
                baseState: string;
                zipCode: string;
                companyPhone: string;
                companyEmail: string;
                operatingMode: 'own_authority' | 'leased_on';
                mcNumber: string;
                usdotNumber: string;
                truckUnitNumber: string;
                revenueSharePercent: string;
                trailerMode: TrailerMode;
                trailerNumber: string;
                equipmentChip: EquipmentChipType;
                customEquipment: string;
            };
            setCompanyName(parsed.companyName);
            setCompanyAddress(parsed.companyAddress);
            setCity(parsed.city);
            setBaseState(parsed.baseState);
            setZipCode(parsed.zipCode);
            setCompanyPhone(parsed.companyPhone);
            setCompanyEmail(parsed.companyEmail);
            setOperatingMode(parsed.operatingMode === 'own_authority' ? 'own_authority' : 'leased_on');
            setMcNumber(parsed.mcNumber);
            setUsdotNumber(parsed.usdotNumber);
            setTruckUnitNumber(parsed.truckUnitNumber);
            setRevenueSharePercent(parsed.revenueSharePercent);
            setTrailerMode(parsed.trailerMode);
            setTrailerNumber(parsed.trailerNumber);
            setEquipmentChip(parsed.equipmentChip);
            setCustomEquipment(parsed.customEquipment);
            setSaveError('');
            setTouched(false);
        } catch {
            setSaveError('Could not reset changes.');
        }
    };

    const save = async () => {
        setTouched(true);
        if (Object.keys(errors).length > 0) {
            return;
        }
        setSaving(true);
        setSaveError('');
        const response = await fetch('/api/onboarding/truck-setup', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: setupBody(tenantId, {
                companyName,
                companyAddress,
                city,
                baseState,
                zipCode,
                companyPhone,
                companyEmail,
                operatingMode,
                mcNumber,
                usdotNumber,
                truckUnitNumber,
                revenueSharePercent: Number(revenueSharePercent),
                trailerMode,
                trailerNumber: trailerMode === 'own' ? trailerNumber : '',
                equipmentChip,
                customEquipment: equipmentChip === 'Other' ? customEquipment : '',
            }),
        });
        setSaving(false);
        if (!response.ok) {
            const body = (await response.json().catch(() => null)) as { error?: string } | null;
            setSaveError(body?.error ?? 'Could not save changes.');
            return;
        }
        setInitialSnapshot(
            JSON.stringify({
                companyName,
                companyAddress,
                city,
                baseState,
                zipCode,
                companyPhone,
                companyEmail,
                operatingMode,
                mcNumber,
                usdotNumber,
                truckUnitNumber,
                revenueSharePercent,
                trailerMode,
                trailerNumber,
                equipmentChip,
                customEquipment,
                logoPath,
            }),
        );
        setTouched(false);
    };

    if (preload.status === 'error') {
        return <p className="panel text-danger">{preload.error}</p>;
    }
    if (preload.status === 'idle' || preload.status === 'loading' || !hydrated) {
        return <TevuLoader label="Loading company settings" />;
    }

    return (
        <div className="space-y-5" data-company-tab>
            <form
            className="panel"
            onSubmit={(event) => {
                event.preventDefault();
                void save();
            }}
        >
            <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
                <div className="w-full shrink-0 lg:w-2/12">
                    <CompanyLogoEditor
                        tenantId={tenantId}
                        companyName={companyName}
                        logoUrl={logoUrl}
                        logoPath={logoPath}
                        onUploaded={(next) => {
                            setLogoPath(next.path);
                            setLogoUrl(next.logoUrl);
                        }}
                    />
                </div>
                <div className="grid min-w-0 flex-1 grid-cols-1 gap-5">
                    <AccountFormField id="company-name" label="Company Name" error={errors.companyName} touched={touched} value={companyName}>
                        <input id="company-name" className="form-input" value={companyName} onChange={(e) => setCompanyName(e.target.value)} autoComplete="organization" />
                    </AccountFormField>
                    <AccountFormField id="company-address" label="Company Address" error={errors.companyAddress} touched={touched} value={companyAddress}>
                        <input id="company-address" className="form-input" value={companyAddress} onChange={(e) => setCompanyAddress(e.target.value)} autoComplete="street-address" />
                    </AccountFormField>
                    <div className="grid gap-5 sm:grid-cols-3">
                        <AccountFormField id="company-city" label="City" error={errors.city} touched={touched} value={city}>
                            <input id="company-city" className="form-input" value={city} onChange={(e) => setCity(e.target.value)} autoComplete="address-level2" />
                        </AccountFormField>
                        <AccountFormField id="company-state" label="State" error={errors.baseState} touched={touched} value={baseState}>
                            <select id="company-state" className="form-select" value={baseState} onChange={(e) => setBaseState(e.target.value)}>
                                <option value="">Select state</option>
                                {US_STATE_NAMES.map((state) => (
                                    <option key={state} value={state}>
                                        {state}
                                    </option>
                                ))}
                            </select>
                        </AccountFormField>
                        <AccountFormField id="company-zip" label="ZIP Code" error={errors.zipCode} touched={touched} value={zipCode}>
                            <input
                                id="company-zip"
                                className="form-input"
                                value={zipCode}
                                onChange={(e) => setZipCode(e.target.value.replace(/\D/g, '').slice(0, 5))}
                                inputMode="numeric"
                                autoComplete="postal-code"
                            />
                        </AccountFormField>
                    </div>
                    <div className="grid gap-5 sm:grid-cols-2">
                        <AccountFormField id="company-phone" label="Company Phone" error={errors.companyPhone} touched={touched} value={companyPhone}>
                            <input
                                id="company-phone"
                                className="form-input"
                                value={companyPhone}
                                onChange={(e) => setCompanyPhone(maskUsPhoneInput(e.target.value))}
                                inputMode="tel"
                                autoComplete="tel"
                            />
                        </AccountFormField>
                        <AccountFormField id="company-email" label="Company Email" error={errors.companyEmail} touched={touched} value={companyEmail}>
                            <input id="company-email" type="email" className="form-input" value={companyEmail} onChange={(e) => setCompanyEmail(e.target.value)} autoComplete="email" />
                        </AccountFormField>
                    </div>
                    <AccountFormField id="operating-mode" label="Operating Mode" value={operatingMode} touched={false}>
                        <select id="operating-mode" className="form-select" value={operatingMode} onChange={(e) => setOperatingMode(e.target.value === 'own_authority' ? 'own_authority' : 'leased_on')}>
                            <option value="own_authority">Own authority</option>
                            <option value="leased_on">Leased-on</option>
                        </select>
                    </AccountFormField>
                    <p className="text-xs text-white-dark">ELD & Telematics marketplace apps are available only for full independent owner-operators with own authority.</p>
                    <div className="grid gap-5 sm:grid-cols-2">
                        <AccountFormField id="mc-number" label="MC Number" optional value={mcNumber} touched={Boolean(mcNumber.trim())}>
                            <input id="mc-number" className="form-input" value={mcNumber} onChange={(e) => setMcNumber(e.target.value)} />
                        </AccountFormField>
                        <AccountFormField id="usdot-number" label="USDOT Number" optional value={usdotNumber} touched={Boolean(usdotNumber.trim())}>
                            <input id="usdot-number" className="form-input" value={usdotNumber} onChange={(e) => setUsdotNumber(e.target.value)} />
                        </AccountFormField>
                    </div>

                    <hr className="border-[#ebedf2] dark:border-[#1b2e4b]" />

                    <div className="grid gap-5 sm:grid-cols-2">
                        <AccountFormField id="truck-unit" label="Truck / Unit #" error={errors.truckUnitNumber} touched={touched} value={truckUnitNumber}>
                            <input id="truck-unit" className="form-input" value={truckUnitNumber} onChange={(e) => setTruckUnitNumber(e.target.value)} />
                        </AccountFormField>
                        <AccountFormField id="revenue-share" label="Revenue Share %" error={errors.revenueSharePercent} touched={touched} value={revenueSharePercent}>
                            <RevenueShareInput id="revenue-share" value={revenueSharePercent} onChange={setRevenueSharePercent} disabled={saving} />
                        </AccountFormField>
                    </div>

                    <fieldset className="min-w-0 border-0 p-0">
                        <legend className="mb-2 text-sm font-semibold text-black dark:text-white-light">Trailer Setup</legend>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <label className={`cursor-pointer rounded-md border p-4 ${trailerMode === 'company_pool' ? 'border-primary bg-primary/5' : 'border-white-light dark:border-[#1b2e4b]'}`}>
                                <span className="flex items-start gap-2">
                                    <input type="radio" name="company-trailer-mode" className="form-radio mt-1" checked={trailerMode === 'company_pool'} onChange={() => setTrailerMode('company_pool')} />
                                    <span>
                                        <span className="block font-semibold text-black dark:text-white-light">Company / Pool Trailer</span>
                                        <span className="mt-1 block text-xs text-white-dark">Pulling company or pool trailers — no fixed trailer number required</span>
                                    </span>
                                </span>
                            </label>
                            <label className={`cursor-pointer rounded-md border p-4 ${trailerMode === 'own' ? 'border-primary bg-primary/5' : 'border-white-light dark:border-[#1b2e4b]'}`}>
                                <span className="flex items-start gap-2">
                                    <input type="radio" name="company-trailer-mode" className="form-radio mt-1" checked={trailerMode === 'own'} onChange={() => setTrailerMode('own')} />
                                    <span className="block w-full">
                                        <span className="block font-semibold text-black dark:text-white-light">Own Trailer</span>
                                        {trailerMode === 'own' ? (
                                            <input className="form-input mt-2" placeholder="Trailer #" value={trailerNumber} onChange={(e) => setTrailerNumber(e.target.value)} aria-invalid={Boolean(touched && errors.trailerNumber)} />
                                        ) : (
                                            <span className="mt-1 block text-xs text-white-dark">Use your own trailer number</span>
                                        )}
                                    </span>
                                </span>
                            </label>
                        </div>
                        {touched && errors.trailerNumber ? <p className="mt-1 text-xs text-danger">{errors.trailerNumber}</p> : null}
                    </fieldset>

                    <fieldset className="min-w-0 border-0 p-0">
                        <legend className="mb-2 text-sm font-semibold text-black dark:text-white-light">Equipment Type</legend>
                        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                            {EQUIPMENT_CHIP_TYPES.map((type) => {
                                const selected = equipmentChip === type;
                                const otherUnselected = type === 'Other' && !selected;
                                return (
                                    <button
                                        key={type}
                                        type="button"
                                        className={`rounded-md border px-2 py-2 text-center text-xs font-bold transition-colors ${
                                            selected
                                                ? 'border-primary bg-primary text-white'
                                                : otherUnselected
                                                  ? 'border-dashed border-white-light text-white-dark dark:border-[#1b2e4b]'
                                                  : 'border-white-light text-white-dark dark:border-[#1b2e4b]'
                                        }`}
                                        onClick={() => setEquipmentChip(type)}
                                    >
                                        {type}
                                    </button>
                                );
                            })}
                        </div>
                        {equipmentChip === 'Other' ? (
                            <input className="form-input mt-3" placeholder="Enter custom equipment type" value={customEquipment} onChange={(e) => setCustomEquipment(e.target.value)} />
                        ) : null}
                        {touched && errors.equipmentType ? <p className="mt-1 text-xs text-danger">{errors.equipmentType}</p> : null}
                    </fieldset>

                </div>
            </div>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
                <button type="button" className="btn btn-outline-dark hidden w-full sm:inline-flex sm:w-auto" onClick={resetForm} disabled={saving}>
                    Cancel
                </button>
                <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={saving}>
                    {saving ? 'Saving…' : 'Save Changes'}
                </button>
            </div>
            {saveError ? <p className="mt-2 text-sm text-danger">{saveError}</p> : null}
            </form>
            <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
                <div className="hidden lg:block" data-company-open-slot="" />
                <WeekPeriodDefinitionCard tenantId={tenantId} hydrated={hydrated} initial={weekDefinitionFromSetup(preload.status === 'ready' ? preload.data.setup : null)} />
            </div>
        </div>
    );
}