'use client';

import { AccountFormField } from '@/components/forms/account-form-field';
import { RevenueShareInput } from '@/components/forms/revenue-share-input';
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
import { IosHomeScreenNotificationsCard } from '@/components/push/ios-home-screen-notifications-card';
import { beginNotificationPermissionRequest, readBrowserWebPushEnvironment, type WebPushEnvironment } from '@/lib/push/notification-environment';
import { subscribePushAfterPermission } from '@/lib/push/browser';
import { SetupWizardStepSaving } from '@/components/onboarding/setup-wizard-step-saving';
import { useSetupWizardStepUrl } from '@/hooks/use-setup-wizard-step-url';
import {
    inferMaxReachableSetupStep,
    setupWizardStepHeadingId,
    withSetupSaveMinimumDisplay,
    type SetupWizardStep,
} from '@/lib/onboarding/setup-wizard-navigation';
import { buildTruckDraftForSave } from '@/lib/onboarding/draft';
import { toast } from '@/lib/ui/toast';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { useRouter } from 'next/navigation';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';

type FirstVisitSetupModalProps = {
    tenantId?: string;
    initialSetup: TruckShareSetup;
    onClosed: () => void;
    persistence?: 'tenant' | 'draft';
};

const STEPS = ['Company', 'Truck & Share', 'Device & Alerts'] as const;

function Stepper({
    step,
    maxReachable,
    onSelectStep,
    stepSaving,
}: {
    step: SetupWizardStep;
    maxReachable: SetupWizardStep;
    onSelectStep: (target: SetupWizardStep) => void;
    stepSaving: boolean;
}) {
    return (
        <ol className="mb-6 flex items-center justify-between gap-2">
            {STEPS.map((label, index) => {
                const number = (index + 1) as SetupWizardStep;
                const completed = step > number;
                const active = step === number;
                const reachable = number <= maxReachable;
                const jumpable = reachable && number !== step && !stepSaving;
                const circleClass = completed
                    ? 'border-success bg-success text-white'
                    : active
                      ? 'border-primary bg-primary text-white'
                      : 'border-white-light bg-white text-white-dark dark:border-[#1b2e4b] dark:bg-dark';
                return (
                    <li key={label} className="flex flex-1 items-center last:flex-none">
                        <div className="flex min-w-0 flex-col items-center gap-1 text-center">
                            {jumpable ? (
                                <button
                                    type="button"
                                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold transition-opacity hover:opacity-90 ${circleClass}`}
                                    onClick={() => onSelectStep(number)}
                                    aria-label={`Go to step ${number}: ${label}`}
                                >
                                    {completed ? (
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
                                            <path d="M20 6 9 17l-5-5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                                        </svg>
                                    ) : (
                                        number
                                    )}
                                </button>
                            ) : (
                                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold ${circleClass}`} aria-current={active ? 'step' : undefined}>
                                    {completed ? (
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
                                            <path d="M20 6 9 17l-5-5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                                        </svg>
                                    ) : (
                                        number
                                    )}
                                </span>
                            )}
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

const STEP_HEADING_TEXT: Record<SetupWizardStep, string> = {
    1: 'Company details',
    2: 'Truck and revenue share',
    3: 'Device and alerts',
};

function setupBody(tenantId: string, fields: Record<string, unknown>) {
    return JSON.stringify({ tenantId, ...fields });
}

export default function FirstVisitSetupModal({ tenantId, initialSetup, onClosed, persistence = 'tenant' }: FirstVisitSetupModalProps) {
    const router = useRouter();
    const draftMode = persistence === 'draft';
    const equipmentInit = useMemo(() => equipmentChipFromStored(initialSetup.equipmentType), [initialSetup.equipmentType]);

    const [step, setStep] = useState<SetupWizardStep>(1);
    const [maxReachable, setMaxReachable] = useState<SetupWizardStep>(() => inferMaxReachableSetupStep(initialSetup));
    const [stepSaving, setStepSaving] = useState(false);
    const [savingMessage, setSavingMessage] = useState('Saving…');
    const [open, setOpen] = useState(true);
    const stepHeadingRefs = useRef<Record<SetupWizardStep, HTMLHeadingElement | null>>({ 1: null, 2: null, 3: null });
    const { goToStep } = useSetupWizardStepUrl(open, maxReachable, setStep);

    const focusStepHeading = useCallback((target: SetupWizardStep) => {
        requestAnimationFrame(() => {
            stepHeadingRefs.current[target]?.focus();
        });
    }, []);

    const bumpMaxReachable = useCallback((target: SetupWizardStep) => {
        setMaxReachable((current) => (target > current ? target : current));
    }, []);

    const navigateToStep = useCallback(
        (target: SetupWizardStep, historyMode: 'push' | 'replace' = 'push', reachCap?: SetupWizardStep) => {
            goToStep(target, historyMode, reachCap ?? target);
            focusStepHeading(target);
        },
        [focusStepHeading, goToStep],
    );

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
    const [pushEnvironment, setPushEnvironment] = useState<WebPushEnvironment>('unsupported');
    const [notificationStatus, setNotificationStatus] = useState<'unknown' | 'granted' | 'denied' | 'default'>('unknown');
    const [showIosHomeScreenCard, setShowIosHomeScreenCard] = useState(false);
    const [notificationBusy, setNotificationBusy] = useState(false);

    useEffect(() => {
        const env = readBrowserWebPushEnvironment();
        setPushEnvironment(env);
        if (typeof window !== 'undefined' && 'Notification' in window) {
            setNotificationStatus(Notification.permission as 'granted' | 'denied' | 'default');
        }
        if (env === 'ios_home_screen_required') {
            setShowIosHomeScreenCard(true);
        }
    }, []);

    useEffect(() => {
        if (step === 3 && pushEnvironment === 'ios_home_screen_required') {
            setShowIosHomeScreenCard(true);
        }
    }, [step, pushEnvironment]);

    useEffect(() => {
        if (open && !stepSaving) {
            focusStepHeading(step);
        }
    }, [focusStepHeading, open, step, stepSaving]);

    const saveDraftAnswers = async (setupWizardStep: SetupWizardStep, currentStep: 'setup' | 'launch' = 'setup') => {
        const response = await fetch('/api/onboarding/draft', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                currentStep,
                answers: {
                    setupWizardStep,
                    company: companyFields(),
                    truck: buildTruckDraftForSave(truckFields()),
                },
            }),
        });
        if (response.ok) {
            return { ok: true as const };
        }
        let message = 'Could not save your setup. Try again.';
        try {
            const payload = (await response.json()) as { error?: string };
            if (payload.error) {
                message = payload.error;
            }
        } catch {
            // ignore
        }
        return { ok: false as const, error: message };
    };

    const patchSetup = async (fields: Record<string, unknown>): Promise<{ ok: true } | { ok: false; error: string }> => {
        if (draftMode) {
            return saveDraftAnswers(step);
        }
        const response = await fetch('/api/onboarding/truck-setup', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: setupBody(tenantId ?? '', fields),
        });
        if (response.ok) {
            return { ok: true };
        }
        let message = 'Could not save your setup. Try again.';
        try {
            const payload = (await response.json()) as { error?: string };
            if (payload.error) {
                message = payload.error;
            }
        } catch {
            // ignore parse errors
        }
        return { ok: false, error: message };
    };

    const runStepSave = async (
        fields: Record<string, unknown>,
        options: { message: string; successToast: string },
    ): Promise<boolean> => {
        setStepSaving(true);
        setSavingMessage(options.message);
        const startedAt = Date.now();
        const result = await patchSetup(fields);
        await withSetupSaveMinimumDisplay(startedAt);
        setStepSaving(false);
        if (!result.ok) {
            toast.error(result.error);
            return false;
        }
        toast.success(options.successToast);
        return true;
    };

    const dismissModal = async () => {
        if (stepSaving) {
            return;
        }
        if (draftMode) {
            router.push('/onboarding/launch');
            return;
        }
        setStepSaving(true);
        setSavingMessage('Saving…');
        const startedAt = Date.now();
        const result = await patchSetup({ dismissNudge: true });
        await withSetupSaveMinimumDisplay(startedAt);
        setStepSaving(false);
        if (!result.ok) {
            toast.error(result.error);
            return;
        }
        toast.success('You can finish setup anytime in Settings.');
        setOpen(false);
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
        if (Object.keys(validateCompanyStep(companyFields())).length > 0) {
            return;
        }
        const saved = await runStepSave(companyFields(), {
            message: 'Saving…',
            successToast: 'Company details saved.',
        });
        if (saved) {
            const draftSaved = draftMode ? await saveDraftAnswers(2) : { ok: true as const };
            if (!draftSaved.ok) {
                toast.error(draftSaved.error);
                return;
            }
            bumpMaxReachable(2);
            navigateToStep(2, 'push', 2);
        }
    };

    const goStep3 = async () => {
        setStep2Touched(true);
        const truckValidation = validateTruckStep({
            truckUnitNumber,
            revenueSharePercent,
            equipmentChip,
            customEquipment: equipmentChip === 'Other' ? customEquipment : '',
            trailerMode,
            trailerNumber: trailerMode === 'own' ? trailerNumber : '',
        });
        if (Object.keys(truckValidation).length > 0) {
            return;
        }
        const saved = await runStepSave({ ...companyFields(), ...truckFields() }, {
            message: 'Setting up…',
            successToast: 'Truck and share details saved.',
        });
        if (saved) {
            const draftSaved = draftMode ? await saveDraftAnswers(3) : { ok: true as const };
            if (!draftSaved.ok) {
                toast.error(draftSaved.error);
                return;
            }
            bumpMaxReachable(3);
            navigateToStep(3, 'push', 3);
        }
    };

    const finish = async () => {
        setStep2Touched(true);
        if (Object.keys(step2Errors).length > 0) {
            return;
        }
        if (draftMode) {
            setStepSaving(true);
            setSavingMessage('Finishing setup…');
            const startedAt = Date.now();
            const draftSaved = await saveDraftAnswers(3, 'launch');
            await withSetupSaveMinimumDisplay(startedAt);
            setStepSaving(false);
            if (!draftSaved.ok) {
                toast.error(draftSaved.error);
                return;
            }
            toast.success('Quick setup saved.');
            router.push('/onboarding/launch');
            router.refresh();
            return;
        }
        const saved = await runStepSave({ ...companyFields(), ...truckFields(), complete: true }, {
            message: 'Finishing setup…',
            successToast: 'Quick setup complete.',
        });
        if (saved) {
            setOpen(false);
            onClosed();
        }
    };

    const goBack = () => {
        if (stepSaving || step <= 1) {
            return;
        }
        navigateToStep((step - 1) as SetupWizardStep);
    };

    const jumpToStep = (target: SetupWizardStep) => {
        if (stepSaving || target === step || target > maxReachable) {
            return;
        }
        navigateToStep(target);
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

    const finishNotificationPermission = async (permission: NotificationPermission) => {
        if (permission === 'granted') {
            const push = await subscribePushAfterPermission(permission);
            if (push.ok) {
                setNotificationStatus('granted');
                toast.success('Notifications are on. You can finish setup whenever you are ready.');
                return;
            }
            if (push.reason === 'unconfigured') {
                toast.warning('Notifications are allowed, but push alerts are not configured on this server yet.');
                setNotificationStatus('granted');
                return;
            }
            toast.error('Could not finish notification setup. Try again or skip for now.');
            return;
        }
        if (permission === 'denied') {
            setNotificationStatus('denied');
            toast.warning('Notifications are blocked on this device. Open Settings → Notifications → Tevu to turn them on, or tap Finish Setup to continue without them.');
            return;
        }
        setNotificationStatus('default');
        toast.info('Notification permission was not granted. You can tap Allow Notifications again or continue with Finish Setup.');
    };

    const allowNotificationsClick = () => {
        if (notificationBusy || notificationStatus === 'granted') {
            return;
        }
        const env = readBrowserWebPushEnvironment();
        setPushEnvironment(env);
        if (env === 'ios_home_screen_required') {
            setShowIosHomeScreenCard(true);
            toast.info('Add Tevu to your Home Screen first, then allow notifications from the installed app.');
            return;
        }
        if (env === 'unsupported') {
            toast.warning('This browser cannot show notification prompts. Use an installed Tevu app or a supported desktop browser.');
            return;
        }

        setNotificationBusy(true);
        const started = beginNotificationPermissionRequest();
        if (started.kind === 'unsupported') {
            setNotificationBusy(false);
            toast.error('Notifications are not available in this browser.');
            return;
        }

        void started.promise
            .then((permission) => finishNotificationPermission(permission))
            .catch(() => {
                toast.error('Something went wrong while requesting notifications. You can still finish setup.');
            })
            .finally(() => {
                setNotificationBusy(false);
            });
    };

    const footerPrimaryLabel = step === 3 ? (draftMode ? 'Continue to Launch →' : 'Finish Setup') : 'Continue →';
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
        if (stepSaving) {
            return;
        }
        void dismissModal();
    };

    const stepHeading = (n: SetupWizardStep) => (
        <h2
            id={setupWizardStepHeadingId(n)}
            ref={(node) => {
                stepHeadingRefs.current[n] = node;
            }}
            tabIndex={-1}
            className="sr-only"
        >
            {STEP_HEADING_TEXT[n]}
        </h2>
    );

    return (
        <Transition appear show={open} as={Fragment}>
            <Dialog as="div" open={open} onClose={requestDismiss} className="relative z-[999]">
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
                                    <button type="button" className="text-white-dark hover:text-primary" onClick={requestDismiss} disabled={stepSaving} aria-label="Close">
                                        <IconX />
                                    </button>
                                </div>

                <div className="px-5 pb-5 pt-4" aria-busy={stepSaving}>
                    <Stepper step={step} maxReachable={maxReachable} onSelectStep={jumpToStep} stepSaving={stepSaving} />

                    <div className="relative min-h-[12rem]">
                        {stepSaving ? (
                            <div className="absolute inset-0 z-10 flex items-center justify-center">
                                <SetupWizardStepSaving message={savingMessage} />
                            </div>
                        ) : null}

                        <Transition
                            as={Fragment}
                            show={!stepSaving}
                            enter="ease-out duration-200"
                            enterFrom="opacity-0 translate-y-1"
                            enterTo="opacity-100 translate-y-0"
                            leave="ease-in duration-150"
                            leaveFrom="opacity-100 translate-y-0"
                            leaveTo="opacity-0 -translate-y-1"
                            key={step}
                        >
                            <div className={stepSaving ? 'pointer-events-none opacity-40' : ''}>
                    {step === 1 ? (
                        <div className="grid gap-4">
                            {stepHeading(1)}
                            <AccountFormField id="company-address" label="Company Address" error={step1Errors.companyAddress} touched={step1Touched} value={companyAddress}>
                                <input id="company-address" className="form-input" value={companyAddress} onChange={(e) => setCompanyAddress(e.target.value)} autoComplete="street-address" />
                            </AccountFormField>
                            <div className="grid gap-4 sm:grid-cols-2">
                                <AccountFormField id="company-city" label="City" error={step1Errors.city} touched={step1Touched} value={city}>
                                    <input id="company-city" className="form-input" value={city} onChange={(e) => setCity(e.target.value)} autoComplete="address-level2" />
                                </AccountFormField>
                                <AccountFormField id="company-state" label="State" error={step1Errors.baseState} touched={step1Touched} value={baseState}>
                                    <select id="company-state" className="form-select" value={baseState} onChange={(e) => setBaseState(e.target.value)}>
                                        <option value="">Select state</option>
                                        {US_STATE_NAMES.map((state) => (
                                            <option key={state} value={state}>
                                                {state}
                                            </option>
                                        ))}
                                    </select>
                                </AccountFormField>
                            </div>
                            <AccountFormField id="company-zip" label="ZIP Code" error={step1Errors.zipCode} touched={step1Touched} value={zipCode}>
                                <input id="company-zip" className="form-input" value={zipCode} onChange={(e) => setZipCode(e.target.value)} inputMode="numeric" autoComplete="postal-code" />
                            </AccountFormField>
                            <div className="grid gap-4 sm:grid-cols-2">
                                <AccountFormField id="mc-number" label="MC Number" optional value={mcNumber} touched={Boolean(mcNumber.trim())}>
                                    <input id="mc-number" className="form-input" value={mcNumber} onChange={(e) => setMcNumber(e.target.value)} />
                                </AccountFormField>
                                <AccountFormField id="usdot-number" label="USDOT Number" optional value={usdotNumber} touched={Boolean(usdotNumber.trim())}>
                                    <input id="usdot-number" className="form-input" value={usdotNumber} onChange={(e) => setUsdotNumber(e.target.value)} />
                                </AccountFormField>
                            </div>
                        </div>
                    ) : null}

                    {step === 2 ? (
                        <div className="grid gap-4">
                            {stepHeading(2)}
                            <div className="grid grid-cols-2 gap-4">
                                <AccountFormField id="truck-unit" label="Truck / Unit #" error={step2Errors.truckUnitNumber} touched={step2Touched} value={truckUnitNumber}>
                                    <input id="truck-unit" className="form-input" value={truckUnitNumber} onChange={(e) => setTruckUnitNumber(e.target.value)} />
                                </AccountFormField>
                                <AccountFormField id="revenue-share" label="Revenue Share %" error={step2Errors.revenueSharePercent} touched={step2Touched} value={revenueSharePercent}>
                                    <RevenueShareInput id="revenue-share" value={revenueSharePercent} onChange={setRevenueSharePercent} disabled={stepSaving} />
                                </AccountFormField>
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
                            {stepHeading(3)}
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
                                {showIosHomeScreenCard ? (
                                    <IosHomeScreenNotificationsCard className="mt-3" onSkip={() => setShowIosHomeScreenCard(false)} />
                                ) : (
                                    <button
                                        type="button"
                                        className="btn btn-outline-dark mt-3"
                                        onClick={allowNotificationsClick}
                                        disabled={notificationStatus === 'granted' || notificationBusy}
                                    >
                                        {notificationBusy
                                            ? 'Working…'
                                            : notificationStatus === 'granted'
                                              ? 'Notifications enabled'
                                              : 'Allow Notifications'}
                                    </button>
                                )}
                                {notificationStatus === 'denied' && !showIosHomeScreenCard ? (
                                    <p className="mt-2 text-xs text-danger">Notifications were blocked. Enable them in device Settings or continue with Finish Setup.</p>
                                ) : null}
                            </div>
                        </div>
                    ) : null}
                            </div>
                        </Transition>
                    </div>

                    <footer className="mt-6 sm:flex sm:items-center sm:justify-between">
                        <div>
                            {step > 1 ? (
                                <button type="button" className="btn btn-outline-primary hidden sm:inline-flex" onClick={goBack} disabled={stepSaving}>
                                    ← Back
                                </button>
                            ) : (
                                <span className="hidden sm:block" aria-hidden />
                            )}
                        </div>

                        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
                            <button type="button" className="btn btn-primary order-1 w-full sm:order-2 sm:w-auto" onClick={onPrimary} disabled={stepSaving} aria-busy={stepSaving}>
                                {stepSaving ? (
                                    <span className="inline-flex items-center justify-center gap-2">
                                        <span className="inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-hidden />
                                        <span>{savingMessage}</span>
                                    </span>
                                ) : (
                                    footerPrimaryLabel
                                )}
                            </button>
                            <div className={`order-2 sm:order-1 sm:flex sm:gap-3 ${step > 1 ? 'grid grid-cols-2 gap-2.5' : 'grid grid-cols-1'}`}>
                                {step > 1 ? (
                                    <button type="button" className="btn btn-outline-primary btn-sm sm:hidden" onClick={goBack} disabled={stepSaving}>
                                        ← Back
                                    </button>
                                ) : null}
                                <button type="button" className="btn btn-outline-dark btn-sm sm:btn" onClick={() => void dismissModal()} disabled={stepSaving}>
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