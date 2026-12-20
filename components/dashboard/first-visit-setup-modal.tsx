'use client';

import IconX from '@/components/icon/icon-x';
import { US_STATE_NAMES } from '@/lib/geo/us-states';
import {
    equipmentChipFromStored,
    EQUIPMENT_CHIP_TYPES,
    type EquipmentChipType,
    type TrailerMode,
    type TruckShareSetup,
    validateCompanyStep,
    validateTruckStep,
} from '@/lib/onboarding/truck-share';
import { passkeyClientMessage, passkeysSupported, registerPasskey } from '@/lib/auth/passkey-client';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';

type FirstVisitSetupModalProps = {
    tenantId: string;
    initialSetup: TruckShareSetup;
    onClosed: () => void;
};

const STEPS = ['Company', 'Truck & Share', 'Device & Alerts'] as const;

type FieldProps = {
    id: string;
    label: string;
    optional?: boolean;
    error?: string;
    touched?: boolean;
    value: string;
    children: ReactNode;
};

function FormField({ id, label, optional, error, touched, value, children }: FieldProps) {
    const valid = touched && !error && value.trim().length > 0;
    const wrapperClass = error && touched ? 'has-error' : valid ? 'has-success' : '';
    return (
        <div className={wrapperClass}>
            <label htmlFor={id}>
                {label}
                {optional ? <span className="text-white-dark"> (Optional)</span> : null}
            </label>
            {children}
            {error && touched ? <span className="mt-1 block text-xs text-danger">{error}</span> : null}
            {valid ? <span className="mt-1 block text-xs text-success">Looks Good!</span> : null}
        </div>
    );
}

function Stepper({ step }: { step: number }) {
    return (
        <ol className="mb-6 flex items-center justify-between gap-2">
            {STEPS.map((label, index) => {
                const number = index + 1;
                const completed = step > number;
                const active = step === number;
                const circleClass = completed
                    ? 'border-success bg-success text-white'
                    : active
                      ? 'border-primary bg-primary text-white'
                      : 'border-white-light bg-white text-white-dark dark:border-[#1b2e4b] dark:bg-dark';
                return (
                    <li key={label} className="flex flex-1 items-center last:flex-none">
                        <div className="flex min-w-0 flex-col items-center gap-1 text-center">
                            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold ${circleClass}`} aria-current={active ? 'step' : undefined}>
                                {completed ? (
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
                                        <path d="M20 6 9 17l-5-5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                                    </svg>
                                ) : (
                                    number
                                )}
                            </span>
                            <span className={`text-xs font-semibold ${active ? 'text-primary' : 'text-white-dark'}`}>
                                {number}. {label}
                            </span>
                        </div>
                        {index < STEPS.length - 1 ? <div className={`mx-1 hidden h-0.5 flex-1 sm:block ${step > number ? 'bg-success' : 'bg-white-light dark:bg-[#1b2e4b]'}`} aria-hidden /> : null}
                    </li>
                );
            })}
        </ol>
    );
}

function setupBody(tenantId: string, fields: Record<string, unknown>) {
    return JSON.stringify({ tenantId, ...fields });
}

export default function FirstVisitSetupModal({ tenantId, initialSetup, onClosed }: FirstVisitSetupModalProps) {
    const equipmentInit = useMemo(() => equipmentChipFromStored(initialSetup.equipmentType), [initialSetup.equipmentType]);

    const [step, setStep] = useState(1);
    const [pending, setPending] = useState(false);

    const [companyAddress, setCompanyAddress] = useState(initialSetup.companyAddress ?? '');
    const [city, setCity] = useState(initialSetup.city ?? '');
    const [baseState, setBaseState] = useState(initialSetup.baseState ?? '');
    const [zipCode, setZipCode] = useState(initialSetup.zipCode ?? '');
    const [mcNumber, setMcNumber] = useState(initialSetup.mcNumber ?? '');
    const [usdotNumber, setUsdotNumber] = useState(initialSetup.usdotNumber ?? '');

    const [truckUnitNumber, setTruckUnitNumber] = useState(initialSetup.truckUnitNumber ?? '');
    const [revenueSharePercent, setRevenueSharePercent] = useState(
        initialSetup.revenueSharePercent != null ? String(initialSetup.revenueSharePercent) : '65',
    );
    const [trailerMode, setTrailerMode] = useState<TrailerMode>(initialSetup.trailerMode ?? 'company_pool');
    const [trailerNumber, setTrailerNumber] = useState(initialSetup.trailerNumber ?? '');
    const [equipmentChip, setEquipmentChip] = useState<EquipmentChipType>(equipmentInit.chip);
    const [customEquipment, setCustomEquipment] = useState(equipmentInit.customOther);

    const [step1Touched, setStep1Touched] = useState(false);
    const [step2Touched, setStep2Touched] = useState(false);
    const step1Errors = validateCompanyStep({ companyAddress, city, baseState, zipCode });
    const step2Errors = validateTruckStep({
        truckUnitNumber,
        revenueSharePercent,
        equipmentChip,
        customEquipment,
        trailerMode,
        trailerNumber,
    });

    const [passkeyStatus, setPasskeyStatus] = useState<string | null>(null);
    const [passkeyError, setPasskeyError] = useState<string | null>(null);
    const [passkeyBusy, setPasskeyBusy] = useState(false);
    const [notificationStatus, setNotificationStatus] = useState<'unknown' | 'unsupported' | 'granted' | 'denied' | 'default'>('unknown');

    useEffect(() => {
        if (typeof window === 'undefined' || !('Notification' in window)) {
            setNotificationStatus('unsupported');
            return;
        }
        setNotificationStatus(Notification.permission as 'granted' | 'denied' | 'default');
    }, []);

    const patch = async (fields: Record<string, unknown>) => {
        setPending(true);
        const response = await fetch('/api/onboarding/truck-setup', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: setupBody(tenantId, fields),
        });
        setPending(false);
        return response.ok;
    };

    const dismissModal = async () => {
        await patch({ dismissNudge: true });
        onClosed();
    };

    const truckFields = () => ({
        truckUnitNumber,
        revenueSharePercent: Number(revenueSharePercent),
        trailerMode,
        trailerNumber: trailerMode === 'own' ? trailerNumber : '',
        equipmentChip,
        customEquipment: equipmentChip === 'Other' ? customEquipment : '',
    });

    const companyFields = () => ({
        companyAddress,
        city,
        baseState,
        zipCode,
        mcNumber,
        usdotNumber,
    });

    const goStep2 = async () => {
        setStep1Touched(true);
        if (Object.keys(step1Errors).length > 0) {
            return;
        }
        const ok = await patch(companyFields());
        if (ok) {
            setStep(2);
        }
    };

    const goStep3 = async () => {
        setStep2Touched(true);
        if (Object.keys(step2Errors).length > 0) {
            return;
        }
        const ok = await patch({ ...companyFields(), ...truckFields() });
        if (ok) {
            setStep(3);
        }
    };

    const finish = async () => {
        setStep2Touched(true);
        if (Object.keys(step2Errors).length > 0) {
            return;
        }
        const ok = await patch({ ...companyFields(), ...truckFields(), complete: true });
        if (ok) {
            onClosed();
        }
    };

    const enablePasskey = async () => {
        if (!passkeysSupported()) {
            setPasskeyError('Face ID or passkeys are not supported in this browser.');
            return;
        }
        setPasskeyBusy(true);
        setPasskeyError(null);
        setPasskeyStatus(null);
        try {
            await registerPasskey();
            setPasskeyStatus('enabled');
        } catch (caught) {
            setPasskeyError(passkeyClientMessage(caught, 'passkey_register_failed'));
        } finally {
            setPasskeyBusy(false);
        }
    };

    const allowNotifications = async () => {
        if (typeof window === 'undefined' || !('Notification' in window)) {
            setNotificationStatus('unsupported');
            return;
        }
        try {
            const result = await Notification.requestPermission();
            setNotificationStatus(result === 'granted' ? 'granted' : result === 'denied' ? 'denied' : 'default');
        } catch {
            setNotificationStatus('denied');
        }
    };

    const footerPrimaryLabel = step === 3 ? 'Finish Setup' : 'Continue →';
    const onPrimary = () => {
        if (step === 1) {
            void goStep2();
            return;
        }
        if (step === 2) {
            void goStep3();
            return;
        }
        void finish();
    };

    const requestDismiss = () => {
        if (pending) {
            return;
        }
        void dismissModal();
    };

    return (
        <Transition appear show as={Fragment}>
            <Dialog as="div" open onClose={requestDismiss} className="relative z-[999]" static={pending}>
                <TransitionChild as={Fragment} enter="ease-out duration-300" enterFrom="opacity-0" enterTo="opacity-100" leave="ease-in duration-200" leaveFrom="opacity-100" leaveTo="opacity-0">
                    <div className="fixed inset-0 bg-[black]/60" aria-hidden="true" />
                </TransitionChild>
                <div className="fixed inset-0 overflow-y-auto">
                    <div className="flex min-h-screen items-center justify-center px-4 py-8">
                        <TransitionChild
                            as={Fragment}
                            enter="ease-out duration-300"
                            enterFrom="opacity-0 scale-95"
                            enterTo="opacity-100 scale-100"
                            leave="ease-in duration-200"
                            leaveFrom="opacity-100 scale-100"
                            leaveTo="opacity-0 scale-95"
                        >
                            <DialogPanel className="panel w-full max-w-[600px] p-0 shadow-lg dark:bg-[#0e1726]">
                                <div className="flex items-start justify-between border-b border-white-light px-5 py-4 dark:border-[#1b2e4b]">
                                    <div className="pe-8">
                                        <DialogTitle className="text-lg font-bold text-black dark:text-white-light">Welcome to Tevu — Quick Setup</DialogTitle>
                                        <p className="mt-1 text-sm text-white-dark">Takes under a minute. You can update this anytime in Settings.</p>
                                    </div>
                                    <button type="button" className="text-white-dark hover:text-primary" onClick={requestDismiss} disabled={pending} aria-label="Close">
                                        <IconX />
                                    </button>
                                </div>

                <div className="px-5 pb-5 pt-4">
                    <Stepper step={step} />

                    {step === 1 ? (
                        <div className="grid gap-4">
                            <FormField id="company-address" label="Company Address" error={step1Errors.companyAddress} touched={step1Touched} value={companyAddress}>
                                <input id="company-address" className="form-input" value={companyAddress} onChange={(e) => setCompanyAddress(e.target.value)} autoComplete="street-address" />
                            </FormField>
                            <div className="grid gap-4 sm:grid-cols-2">
                                <FormField id="company-city" label="City" error={step1Errors.city} touched={step1Touched} value={city}>
                                    <input id="company-city" className="form-input" value={city} onChange={(e) => setCity(e.target.value)} autoComplete="address-level2" />
                                </FormField>
                                <FormField id="company-state" label="Base State" error={step1Errors.baseState} touched={step1Touched} value={baseState}>
                                    <select id="company-state" className="form-select" value={baseState} onChange={(e) => setBaseState(e.target.value)}>
                                        <option value="">Select state</option>
                                        {US_STATE_NAMES.map((state) => (
                                            <option key={state} value={state}>
                                                {state}
                                            </option>
                                        ))}
                                    </select>
                                </FormField>
                            </div>
                            <FormField id="company-zip" label="ZIP Code" error={step1Errors.zipCode} touched={step1Touched} value={zipCode}>
                                <input id="company-zip" className="form-input" value={zipCode} onChange={(e) => setZipCode(e.target.value)} inputMode="numeric" autoComplete="postal-code" />
                            </FormField>
                            <div className="grid gap-4 sm:grid-cols-2">
                                <FormField id="mc-number" label="MC Number" optional value={mcNumber} touched={Boolean(mcNumber.trim())}>
                                    <input id="mc-number" className="form-input" value={mcNumber} onChange={(e) => setMcNumber(e.target.value)} />
                                </FormField>
                                <FormField id="usdot-number" label="USDOT Number" optional value={usdotNumber} touched={Boolean(usdotNumber.trim())}>
                                    <input id="usdot-number" className="form-input" value={usdotNumber} onChange={(e) => setUsdotNumber(e.target.value)} />
                                </FormField>
                            </div>
                        </div>
                    ) : null}

                    {step === 2 ? (
                        <div className="grid gap-4">
                            <div className="grid grid-cols-2 gap-4">
                                <FormField id="truck-unit" label="Truck / Unit #" error={step2Errors.truckUnitNumber} touched={step2Touched} value={truckUnitNumber}>
                                    <input id="truck-unit" className="form-input" value={truckUnitNumber} onChange={(e) => setTruckUnitNumber(e.target.value)} />
                                </FormField>
                                <FormField id="revenue-share" label="Revenue Share %" error={step2Errors.revenueSharePercent} touched={step2Touched} value={revenueSharePercent}>
                                    <input
                                        id="revenue-share"
                                        className="form-input"
                                        value={revenueSharePercent}
                                        onChange={(e) => setRevenueSharePercent(e.target.value)}
                                        inputMode="decimal"
                                    />
                                </FormField>
                            </div>

                            <fieldset className="min-w-0 border-0 p-0">
                                <legend className="mb-2 text-sm font-semibold text-black dark:text-white-light">Trailer Setup</legend>
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <label
                                        className={`cursor-pointer rounded-md border p-4 ${trailerMode === 'company_pool' ? 'border-primary bg-primary/5' : 'border-white-light dark:border-[#1b2e4b]'}`}
                                    >
                                        <span className="flex items-start gap-2">
                                            <input type="radio" name="trailer-mode" className="form-radio mt-1" checked={trailerMode === 'company_pool'} onChange={() => setTrailerMode('company_pool')} />
                                            <span>
                                                <span className="block font-semibold text-black dark:text-white-light">Company / Pool Trailer</span>
                                                <span className="mt-1 block text-xs text-white-dark">Pulling company or pool trailers — no fixed trailer number required</span>
                                            </span>
                                        </span>
                                    </label>
                                    <label
                                        className={`cursor-pointer rounded-md border p-4 ${trailerMode === 'own' ? 'border-primary bg-primary/5' : 'border-white-light dark:border-[#1b2e4b]'}`}
                                    >
                                        <span className="flex items-start gap-2">
                                            <input type="radio" name="trailer-mode" className="form-radio mt-1" checked={trailerMode === 'own'} onChange={() => setTrailerMode('own')} />
                                            <span className="block w-full">
                                                <span className="block font-semibold text-black dark:text-white-light">Own Trailer</span>
                                                {trailerMode === 'own' ? (
                                                    <input
                                                        className="form-input mt-2"
                                                        placeholder="Trailer #"
                                                        value={trailerNumber}
                                                        onChange={(e) => setTrailerNumber(e.target.value)}
                                                        aria-invalid={Boolean(step2Touched && step2Errors.trailerNumber)}
                                                    />
                                                ) : (
                                                    <span className="mt-1 block text-xs text-white-dark">Use your own trailer number</span>
                                                )}
                                            </span>
                                        </span>
                                    </label>
                                </div>
                                {step2Touched && step2Errors.trailerNumber ? <p className="mt-1 text-xs text-danger">{step2Errors.trailerNumber}</p> : null}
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
                                    <input
                                        className="form-input mt-3"
                                        placeholder="Enter custom equipment type (e.g. Conestoga, Tanker, Hotshot)"
                                        value={customEquipment}
                                        onChange={(e) => setCustomEquipment(e.target.value)}
                                    />
                                ) : null}
                                {step2Touched && step2Errors.equipmentType ? <p className="mt-1 text-xs text-danger">{step2Errors.equipmentType}</p> : null}
                            </fieldset>
                        </div>
                    ) : null}

                    {step === 3 ? (
                        <div className="grid gap-4">
                            <div className="rounded-md border border-white-light p-4 dark:border-[#1b2e4b]">
                                <p className="font-semibold text-black dark:text-white-light">Set up Face ID / Passkey</p>
                                <p className="mt-1 text-sm text-white-dark">Sign in faster and more securely on this device.</p>
                                <button type="button" className="btn btn-outline-dark mt-3" onClick={() => void enablePasskey()} disabled={passkeyBusy}>
                                    {passkeyStatus === 'enabled' ? 'Enabled' : 'Enable Face ID'}
                                </button>
                                {passkeyError ? <p className="mt-2 text-xs text-danger">{passkeyError}</p> : null}
                                {passkeyStatus === 'enabled' ? <p className="mt-2 text-xs text-success">Passkey saved on this device.</p> : null}
                            </div>
                            <div className="rounded-md border border-white-light p-4 dark:border-[#1b2e4b]">
                                <div className="flex flex-wrap items-center gap-2">
                                    <p className="font-semibold text-black dark:text-white-light">Allow Notifications</p>
                                    {notificationStatus === 'granted' ? <span className="badge bg-success">Enabled</span> : null}
                                </div>
                                <p className="mt-1 text-sm text-white-dark">Get instant alerts for loads, dispatch messages, and settlements.</p>
                                <button type="button" className="btn btn-outline-dark mt-3" onClick={() => void allowNotifications()} disabled={notificationStatus === 'granted'}>
                                    {notificationStatus === 'granted' ? 'Notifications enabled' : 'Allow Notifications'}
                                </button>
                                {notificationStatus === 'unsupported' ? <p className="mt-2 text-xs text-white-dark">Notifications are not supported in this browser.</p> : null}
                                {notificationStatus === 'denied' ? <p className="mt-2 text-xs text-danger">Notifications were blocked. You can enable them in browser settings later.</p> : null}
                            </div>
                        </div>
                    ) : null}

                    <footer className="mt-6 sm:flex sm:items-center sm:justify-between">
                        <div>
                            {step > 1 ? (
                                <button type="button" className="btn btn-outline-primary hidden sm:inline-flex" onClick={() => setStep((current) => current - 1)} disabled={pending}>
                                    ← Back
                                </button>
                            ) : (
                                <span className="hidden sm:block" aria-hidden />
                            )}
                        </div>

                        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
                            <button type="button" className="btn btn-primary order-1 w-full sm:order-2 sm:w-auto" onClick={onPrimary} disabled={pending}>
                                {footerPrimaryLabel}
                            </button>
                            <div className={`order-2 sm:order-1 sm:flex sm:gap-3 ${step > 1 ? 'grid grid-cols-2 gap-2.5' : 'grid grid-cols-1'}`}>
                                {step > 1 ? (
                                    <button type="button" className="btn btn-outline-primary btn-sm sm:btn" onClick={() => setStep((current) => current - 1)} disabled={pending}>
                                        ← Back
                                    </button>
                                ) : null}
                                <button type="button" className="btn btn-outline-dark btn-sm sm:btn" onClick={() => void dismissModal()} disabled={pending}>
                                    Skip for now
                                </button>
                            </div>
                        </div>
                    </footer>
                </div>
                            </DialogPanel>
                        </TransitionChild>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
}