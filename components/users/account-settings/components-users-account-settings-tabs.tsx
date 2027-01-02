'use client';
import AccountAvatar from '@/components/account/account-avatar';
import IconLock from '@/components/icon/icon-lock';
import IconPencil from '@/components/icon/icon-pencil';
import IconX from '@/components/icon/icon-x';
import { AccountSettingsTabBar } from '@/components/users/account-settings/account-settings-tab-bar';
import { AuditLogPanel } from '@/components/users/account-settings/audit-log-panel';
import { CompanyTabPanel } from '@/components/users/account-settings/company-tab-panel';
import AvatarEditor from '@/components/users/account-settings/avatar-editor';
import { PushNotificationControl } from '@/components/push/push-notification-control';
import { SubscriptionPanel } from '@/components/users/account-settings/subscription-panel';
import { useTranslation } from '@/components/i18n/use-translation';
import { setLocale } from '@/i18n';
import { translateKnown } from '@/lib/i18n/known-copy';
import { canSeeCompanySettings } from '@/lib/account/company-settings';
import { fetchCompanyTruckSetup, shouldPreloadCompanySettings, type CompanySettingsPreloadState } from '@/lib/account/company-truck-setup-client';
import { accountDataExport, canSeePaymentDetails, formatProfilePhone, languageLabel, PROFILE_COUNTRIES, PROFILE_LANGUAGES, type AccountProfile, type PreferenceSettings } from '@/lib/account/settings';
import { saveAccountPreferences, saveAccountProfile } from '@/lib/account/client-settings';
import { recordSettingsActivityAction } from '@/lib/activity/record-settings';
import { toast } from '@/lib/ui/toast';
import { useSyncedAvatarUrl } from '@/lib/account/use-avatar-sync';
import { goToSavedProfile, profileCardModel } from '@/lib/account/profile-card';
import { commitAccountHistory, externalBillingTraversalActive, installExternalBillingReturnRepair, planAccountTabChange, planBillingQueryCleanup } from '@/lib/billing/navigation';
import { EMPTY_SUBSCRIPTION, resolveAccountSettingsTab, type AccountSettingsTabId, type BillingReturnNotice, type SubscriptionSnapshot } from '@/lib/billing/subscription';
import type { AccountSummary } from '@/lib/auth/access';
import {
    DIRECTION_OPTIONS,
    LAYOUT_STYLE_OPTIONS,
    NAVBAR_OPTIONS,
    NAVIGATION_OPTIONS,
    ROUTER_TRANSITION_OPTIONS,
    type LayoutDirection,
    type LayoutStyle,
    type NavbarType,
    type NavigationPosition,
    type RouterTransition,
} from '@/lib/theme/layout';
import type { ThemePreference } from '@/lib/theme/preference';
import { IRootState } from '@/store';
import { validateSidebarIdleSecondsInput } from '@/lib/navigation/sidebar-idle';
import { SidebarIdleSecondsStepper, type SidebarIdleSaveStatus } from '@/components/users/account-settings/sidebar-idle-seconds-stepper';
import { setHideLeftNav, setSidebarIdleSeconds, toggleAnimation, toggleLayout, toggleMenu, toggleNavbar, toggleRTL, toggleTheme } from '@/store/themeConfigSlice';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { useRouter } from 'next/navigation';
import React, { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

type BillingAddress = {
    id: string;
    name: string;
    email: string;
    address: string;
    city: string;
    state: string;
    zip: string;
};

type PaymentMethod = {
    id: string;
    brand: string;
    maskedNumber: string;
    image: string;
};

type AddressDraft = Omit<BillingAddress, 'id'>;

type PaymentDraft = {
    brand: string;
    number: string;
    holder: string;
    cvv: string;
    expiry: string;
};

const BILLING_STATES = [
    'Alabama',
    'Alaska',
    'Arizona',
    'Arkansas',
    'California',
    'Colorado',
    'Connecticut',
    'Delaware',
    'District of Columbia',
    'Florida',
    'Georgia',
    'Hawaii',
    'Idaho',
    'Illinois',
    'Indiana',
    'Iowa',
    'Kansas',
    'Kentucky',
    'Louisiana',
    'Maine',
    'Maryland',
    'Massachusetts',
    'Michigan',
    'Minnesota',
    'Mississippi',
    'Missouri',
    'Montana',
    'Nebraska',
    'Nevada',
    'New Hampshire',
    'New Jersey',
    'New Mexico',
    'New York',
    'North Carolina',
    'North Dakota',
    'Ohio',
    'Oklahoma',
    'Oregon',
    'Pennsylvania',
    'Rhode Island',
    'South Carolina',
    'South Dakota',
    'Tennessee',
    'Texas',
    'Utah',
    'Vermont',
    'Virginia',
    'Washington',
    'West Virginia',
    'Wisconsin',
    'Wyoming',
];

const CARD_BRANDS = ['Mastercard', 'American Express', 'Visa', 'Discover'] as const;

const INITIAL_ADDRESSES: BillingAddress[] = [
    { id: 'address-1', name: '', email: '', address: '2249 Caynor Circle', city: 'New Brunswick', state: 'New Jersey', zip: '' },
    { id: 'address-2', name: '', email: '', address: '4262 Leverton Cove Road', city: 'Springfield', state: 'Massachusetts', zip: '' },
    { id: 'address-3', name: '', email: '', address: '2692 Berkshire Circle', city: 'Knoxville', state: 'Tennessee', zip: '' },
];

const INITIAL_PAYMENTS: PaymentMethod[] = [
    { id: 'payment-1', brand: 'Mastercard', maskedNumber: 'XXXX XXXX XXXX 9704', image: '/assets/images/card-mastercard.svg' },
    { id: 'payment-2', brand: 'American Express', maskedNumber: 'XXXX XXXX XXXX 310', image: '/assets/images/card-americanexpress.svg' },
    { id: 'payment-3', brand: 'Visa', maskedNumber: 'XXXX XXXX XXXX 5264', image: '/assets/images/card-visa.svg' },
];

const emptyAddress = (): AddressDraft => ({ name: '', email: '', address: '', city: '', state: '', zip: '' });

const emptyPayment = (): PaymentDraft => ({ brand: '', number: '', holder: '', cvv: '', expiry: '' });

const addressLine = (address: AddressDraft) => [address.address, address.city, address.state, address.zip].filter(Boolean).join(', ');

const cardImage = (brand: string) => {
    switch (brand) {
        case 'Mastercard':
            return '/assets/images/card-mastercard.svg';
        case 'American Express':
            return '/assets/images/card-americanexpress.svg';
        case 'Visa':
            return '/assets/images/card-visa.svg';
        default:
            return '';
    }
};

// Persist a display mask only. The full card number and CVV are never kept.
const maskCardNumber = (value: string) => {
    const digits = value.replace(/\D/g, '');
    if (!digits) {
        return '';
    }
    return `XXXX XXXX XXXX ${digits.slice(-4)}`;
};

const SettingsModal = ({ open, title, onClose, onSubmit, children }: { open: boolean; title: string; onClose: () => void; onSubmit: () => void; children: React.ReactNode }) => {
    const { t } = useTranslation();
    return (
        <Transition appear show={open} as={Fragment}>
            <Dialog as="div" open={open} onClose={onClose} className="relative z-[999]">
                <TransitionChild
                    as={Fragment}
                    enter="ease-out duration-300"
                    enterFrom="opacity-0"
                    enterTo="opacity-100"
                    leave="ease-in duration-200"
                    leaveFrom="opacity-100"
                    leaveTo="opacity-0"
                >
                    <div className="fixed inset-0 bg-[black]/60" />
                </TransitionChild>
                <div className="fixed inset-0 overflow-y-auto">
                    <div className="flex min-h-full items-center justify-center px-4 py-8">
                        <TransitionChild
                            as={Fragment}
                            enter="ease-out duration-300"
                            enterFrom="opacity-0 scale-95"
                            enterTo="opacity-100 scale-100"
                            leave="ease-in duration-200"
                            leaveFrom="opacity-100 scale-100"
                            leaveTo="opacity-0 scale-95"
                        >
                            <DialogPanel className="panel w-full max-w-lg overflow-hidden rounded-lg border-0 p-0 text-black dark:text-white-dark">
                                <button type="button" onClick={onClose} className="absolute top-4 text-gray-400 outline-none hover:text-gray-800 ltr:right-4 rtl:left-4 dark:hover:text-gray-600" aria-label={t('close')}>
                                    <IconX />
                                </button>
                                <DialogTitle className="bg-[#fbfbfb] py-3 text-lg font-medium ltr:pl-5 ltr:pr-[50px] rtl:pl-[50px] rtl:pr-5 dark:bg-[#121c2c]">{title}</DialogTitle>
                                <form
                                    className="p-5"
                                    autoComplete="off"
                                    onSubmit={(event) => {
                                        event.preventDefault();
                                        onSubmit();
                                    }}
                                >
                                    {children}
                                    <div className="mt-8 flex items-center justify-end">
                                        <button type="button" className="btn btn-outline-danger" onClick={onClose}>
                                            {t('cancel')}
                                        </button>
                                        <button type="submit" className="btn btn-primary ltr:ml-4 rtl:mr-4">
                                            {t('save')}
                                        </button>
                                    </div>
                                </form>
                            </DialogPanel>
                        </TransitionChild>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
};

function PreferenceRow({ id, label, description, checked, onChange }: { id: string; label: string; description: React.ReactNode; checked: boolean; onChange: (value: boolean) => void }) {
    return (
        <div className="flex flex-col gap-3 border-b border-[#ebedf2] py-4 last:border-b-0 dark:border-[#1b2e4b] sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
                <p className="font-semibold text-black dark:text-white-light">{label}</p>
                <p className="text-white-dark">{description}</p>
            </div>
            <label className="relative h-6 w-12 shrink-0" htmlFor={id}>
                <input id={id} type="checkbox" className="custom_switch peer absolute z-10 h-full w-full cursor-pointer opacity-0" checked={checked} onChange={(event) => onChange(event.target.checked)} />
                <span className="block h-full rounded-full bg-[#ebedf2] before:absolute before:bottom-1 before:left-1 before:h-4 before:w-4 before:rounded-full before:bg-white before:transition-all before:duration-300 peer-checked:bg-primary peer-checked:before:left-7 dark:bg-dark dark:before:bg-white-dark dark:peer-checked:before:bg-white"></span>
            </label>
        </div>
    );
}

function ChoiceGroup<T extends string>({
    label,
    value,
    options,
    onChange,
    alignEnd = false,
}: {
    label: string;
    value: string;
    options: ReadonlyArray<{ value: T; label: string }>;
    onChange: (value: T) => void;
    alignEnd?: boolean;
}) {
    return (
        <div className={`flex flex-wrap gap-2 ${alignEnd ? 'w-full justify-end' : ''}`} role="group" aria-label={label}>
            {options.map((option) => {
                const selected = option.value === value;
                return (
                    <button key={option.value} type="button" className={`btn btn-sm btn-touch-choice ${selected ? 'btn-primary' : 'btn-outline-primary'}`} aria-pressed={selected} onClick={() => onChange(option.value)}>
                        {option.label}
                    </button>
                );
            })}
        </div>
    );
}

function SettingRow({
    title,
    description,
    children,
    alignControlsEnd = false,
    verticalPadding = 'default',
}: {
    title: string;
    description: string;
    children: React.ReactNode;
    alignControlsEnd?: boolean;
    /** Matches stepper block: equal gap-3 above/below controls inside the row. */
    verticalPadding?: 'default' | 'balanced-controls';
}) {
    const padClass = verticalPadding === 'balanced-controls' ? 'pt-4 pb-3' : 'py-4';
    return (
        <div
            className={`flex flex-col gap-3 border-b border-[#ebedf2] ${padClass} last:border-b-0 dark:border-[#1b2e4b] sm:flex-row sm:justify-between ${
                alignControlsEnd ? 'sm:items-start' : 'sm:items-center'
            }`}
        >
            <div className="min-w-0 sm:max-w-[28rem]">
                <p className="font-semibold text-black dark:text-white-light">{title}</p>
                <p className="text-white-dark">{description}</p>
            </div>
            <div className={`w-full min-w-0 sm:max-w-full ${alignControlsEnd ? 'sm:ml-auto sm:w-auto' : 'sm:w-auto'}`}>{children}</div>
        </div>
    );
}

function ThemeThumb({ variant }: { variant: 'light' | 'dark' | 'system' }) {
    if (variant === 'light') {
        return <img width={100} height={68} alt="" src="/assets/images/settings-light.svg" />;
    }
    if (variant === 'dark') {
        return <img width={100} height={68} alt="" src="/assets/images/settings-dark.svg" />;
    }
    return (
        <span className="relative block h-[68px] w-[100px] overflow-hidden">
            <img className="absolute left-0 top-0" width={100} height={68} alt="" src="/assets/images/settings-dark.svg" />
            <img className="absolute left-0 top-0 [clip-path:polygon(0_0,100%_0,0_100%)]" width={100} height={68} alt="" src="/assets/images/settings-light.svg" />
        </span>
    );
}

const COLOR_SCHEMES: ReadonlyArray<{ value: ThemePreference; labelKey: string; captionKey: string; badgeKey?: string }> = [
    { value: 'light', labelKey: 'theme_light', captionKey: 'theme_light_caption' },
    { value: 'dark', labelKey: 'theme_dark', captionKey: 'theme_dark_caption' },
    { value: 'system', labelKey: 'theme_system', captionKey: 'theme_system_caption', badgeKey: 'theme_new_badge' },
];

const NAV_LABEL_KEYS: Record<NavigationPosition, string> = {
    vertical: 'nav_vertical',
    horizontal: 'nav_horizontal',
    'collapsible-vertical': 'nav_collapsible',
    'auto-close': 'nav_auto_close',
};

const LAYOUT_LABEL_KEYS: Record<LayoutStyle, string> = {
    full: 'layout_full',
    'boxed-layout': 'layout_box',
};

const DIRECTION_LABEL_KEYS: Record<LayoutDirection, string> = {
    ltr: 'direction_ltr',
    rtl: 'direction_rtl',
};

const NAVBAR_LABEL_KEYS: Record<NavbarType, string> = {
    'navbar-sticky': 'navbar_sticky',
    'navbar-floating': 'navbar_floating',
    'navbar-static': 'navbar_static',
};

const TRANSITION_LABEL_KEYS: Record<RouterTransition, string> = {
    '': 'transition_none',
    animate__fadeIn: 'transition_fade',
    animate__fadeInDown: 'transition_fade_down',
    animate__fadeInUp: 'transition_fade_up',
    animate__fadeInLeft: 'transition_fade_left',
    animate__fadeInRight: 'transition_fade_right',
    animate__slideInDown: 'transition_slide_down',
    animate__slideInLeft: 'transition_slide_left',
    animate__slideInRight: 'transition_slide_right',
    animate__zoomIn: 'transition_zoom_in',
};

function labeledOptions<T extends string>(options: ReadonlyArray<{ value: T; label: string }>, keys: Record<T, string>, t: (key: string) => string) {
    return options.map((option) => ({ value: option.value, label: t(keys[option.value]) }));
}

function shown(value: string) {
    return value.trim() ? value : '—';
}

const ComponentsUsersAccountSettingsTabs = ({
    account,
    profile,
    initialTab = 'personal',
    initialEditing = false,
    titleKey,
    tenantId = null,
    tenantName = null,
    tenantTimeZone = null,
    subscription = EMPTY_SUBSCRIPTION,
    billingNotice = null,
}: {
    account: AccountSummary;
    profile: AccountProfile;
    initialTab?: AccountSettingsTabId;
    initialEditing?: boolean;
    titleKey?: string;
    tenantId?: string | null;
    tenantName?: string | null;
    tenantTimeZone?: string | null;
    subscription?: SubscriptionSnapshot;
    billingNotice?: BillingReturnNotice | null;
}) => {
    const { t } = useTranslation();
    const router = useRouter();
    const dispatch = useDispatch();
    const liveTheme = useSelector((state: IRootState) => state.themeConfig.theme);
    const liveHideLeftNav = useSelector((state: IRootState) => state.themeConfig.hideLeftNav);
    const liveMenu = useSelector((state: IRootState) => state.themeConfig.menu);
    const liveLayout = useSelector((state: IRootState) => state.themeConfig.layout);
    const liveDirection = useSelector((state: IRootState) => state.themeConfig.rtlClass);
    const liveNavbar = useSelector((state: IRootState) => state.themeConfig.navbar);
    const liveTransition = useSelector((state: IRootState) => state.themeConfig.animation);
    const liveSidebarIdleSeconds = useSelector((state: IRootState) => state.themeConfig.sidebarIdleSeconds);
    const showPaymentDetails = canSeePaymentDetails(account.role);
    const showCompanySettings = canSeeCompanySettings(account.role);
    const startingTab = resolveAccountSettingsTab(initialTab, account.role);
    const [tabs, setTabs] = useState<AccountSettingsTabId>(startingTab);
    const [returnNotice, setReturnNotice] = useState<BillingReturnNotice | null>(billingNotice);
    const [editing, setEditing] = useState(initialEditing && startingTab === 'personal');
    const [general, setGeneral] = useState({
        fullName: profile.fullName,
        displayName: profile.displayName,
        phone: profile.phone,
        address: profile.address,
        city: profile.city,
        zipCode: profile.zipCode,
        country: profile.country,
    });
    const [generalError, setGeneralError] = useState('');
    const [savingGeneral, setSavingGeneral] = useState(false);
    const [preferences, setPreferences] = useState<PreferenceSettings>({
        theme: profile.theme,
        language: profile.language,
        hideLeftNav: profile.hideLeftNav,
        emailNotifications: profile.emailNotifications,
        settlementAlerts: profile.settlementAlerts,
        complianceReminders: profile.complianceReminders,
        maintenanceReminders: profile.maintenanceReminders,
        navigationPosition: profile.navigationPosition,
        layoutStyle: profile.layoutStyle,
        direction: profile.direction,
        navbarType: profile.navbarType,
        routerTransition: profile.routerTransition,
        sidebarIdleSeconds: profile.sidebarIdleSeconds,
    });
    const [sidebarIdleSecondsInput, setSidebarIdleSecondsInput] = useState(String(profile.sidebarIdleSeconds));
    const [sidebarIdleSecondsError, setSidebarIdleSecondsError] = useState('');
    const [idleSaveStatus, setIdleSaveStatus] = useState<SidebarIdleSaveStatus>('idle');
    const idlePersistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const idleSavedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [preferenceError, setPreferenceError] = useState('');
    const [preferenceSaved, setPreferenceSaved] = useState(false);
    const [avatarPath, setAvatarPath] = useState(profile.avatarPath);
    const syncedAvatarUrl = useSyncedAvatarUrl(profile.avatarUrl);

    useEffect(() => {
        setGeneral({
            fullName: profile.fullName,
            displayName: profile.displayName,
            phone: profile.phone,
            address: profile.address,
            city: profile.city,
            zipCode: profile.zipCode,
            country: profile.country,
        });
        setAvatarPath(profile.avatarPath);
    }, [profile.fullName, profile.displayName, profile.phone, profile.address, profile.city, profile.zipCode, profile.country, profile.avatarPath]);

    useEffect(() => {
        setPreferences({
            theme: profile.theme,
            language: profile.language,
            hideLeftNav: profile.hideLeftNav,
            emailNotifications: profile.emailNotifications,
            settlementAlerts: profile.settlementAlerts,
            complianceReminders: profile.complianceReminders,
            maintenanceReminders: profile.maintenanceReminders,
            navigationPosition: profile.navigationPosition,
            layoutStyle: profile.layoutStyle,
            direction: profile.direction,
            navbarType: profile.navbarType,
            routerTransition: profile.routerTransition,
            sidebarIdleSeconds: profile.sidebarIdleSeconds,
        });
        setSidebarIdleSecondsInput(String(profile.sidebarIdleSeconds));
    }, [
        profile.theme,
        profile.language,
        profile.hideLeftNav,
        profile.emailNotifications,
        profile.settlementAlerts,
        profile.complianceReminders,
        profile.maintenanceReminders,
        profile.navigationPosition,
        profile.layoutStyle,
        profile.direction,
        profile.navbarType,
        profile.routerTransition,
        profile.sidebarIdleSeconds,
    ]);

    useEffect(() => {
        return () => {
            if (idlePersistTimerRef.current) {
                clearTimeout(idlePersistTimerRef.current);
            }
            if (idleSavedTimerRef.current) {
                clearTimeout(idleSavedTimerRef.current);
            }
        };
    }, []);

    const queueSidebarIdleSecondsPersist = useCallback(
        (seconds: number) => {
            if (idlePersistTimerRef.current) {
                clearTimeout(idlePersistTimerRef.current);
            }
            if (idleSavedTimerRef.current) {
                clearTimeout(idleSavedTimerRef.current);
            }
            setIdleSaveStatus('saving');
            idlePersistTimerRef.current = setTimeout(() => {
                void (async () => {
                    const result = await saveAccountPreferences({ sidebarIdleSeconds: seconds });
                    if (!result.ok) {
                        const message = translateKnown(t, result.error);
                        setSidebarIdleSecondsError(message);
                        toast.error(message);
                        setIdleSaveStatus('idle');
                        return;
                    }
                    setPreferences((current) => ({ ...current, sidebarIdleSeconds: seconds }));
                    toast.success('Sidebar idle preference saved');
                    setIdleSaveStatus('saved');
                    idleSavedTimerRef.current = setTimeout(() => setIdleSaveStatus('idle'), 2000);
                })();
            }, 400);
        },
        [t],
    );

    const applySidebarIdleSecondsLive = useCallback(
        (seconds: number) => {
            setSidebarIdleSecondsError('');
            dispatch(setSidebarIdleSeconds(seconds));
            setSidebarIdleSecondsInput(String(seconds));
            setPreferences((current) => ({ ...current, sidebarIdleSeconds: seconds }));
            queueSidebarIdleSecondsPersist(seconds);
        },
        [dispatch, queueSidebarIdleSecondsPersist],
    );

    useEffect(() => {
        setPreferences((current) => (current.hideLeftNav === liveHideLeftNav ? current : { ...current, hideLeftNav: liveHideLeftNav }));
    }, [liveHideLeftNav]);
    const [addresses, setAddresses] = useState<BillingAddress[]>(INITIAL_ADDRESSES);
    const [payments, setPayments] = useState<PaymentMethod[]>(INITIAL_PAYMENTS);
    const [addressModal, setAddressModal] = useState<{ open: boolean; editingId: string | null; draft: AddressDraft }>({ open: false, editingId: null, draft: emptyAddress() });
    const [paymentModal, setPaymentModal] = useState<{ open: boolean; editingId: string | null; draft: PaymentDraft }>({ open: false, editingId: null, draft: emptyPayment() });
    const [companyPreload, setCompanyPreload] = useState<CompanySettingsPreloadState>({ status: 'idle' });

    useEffect(() => {
        if (!shouldPreloadCompanySettings(showCompanySettings, tenantId)) {
            setCompanyPreload({ status: 'idle' });
            return;
        }
        let cancelled = false;
        setCompanyPreload({ status: 'loading' });
        void fetchCompanyTruckSetup(tenantId).then((result) => {
            if (cancelled) {
                return;
            }
            if (!result.ok) {
                setCompanyPreload({ status: 'error', error: result.error });
                return;
            }
            setCompanyPreload({ status: 'ready', data: result.data });
        });
        return () => {
            cancelled = true;
        };
    }, [showCompanySettings, tenantId]);

    useLayoutEffect(() => installExternalBillingReturnRepair(), []);

    useEffect(() => {
        const syncTab = () => {
            const next = resolveAccountSettingsTab(new URLSearchParams(window.location.search).get('tab'), account.role);
            setTabs(next);
            if (next !== 'subscription') {
                setReturnNotice(null);
            }
        };
        window.addEventListener('popstate', syncTab);
        return () => window.removeEventListener('popstate', syncTab);
    }, [account.role]);

    const toggleTabs = (name: AccountSettingsTabId) => {
        setTabs(name);
        if (name !== 'subscription') {
            setReturnNotice(null);
        }
        setAddressModal({ open: false, editingId: null, draft: emptyAddress() });
        setPaymentModal({ open: false, editingId: null, draft: emptyPayment() });
        commitAccountHistory(router, planAccountTabChange({ pathname: window.location.pathname, search: window.location.search, activeTab: tabs }, name));
    };

    useEffect(() => {
        if (!returnNotice || externalBillingTraversalActive()) {
            return;
        }
        commitAccountHistory(router, planBillingQueryCleanup({ pathname: window.location.pathname, search: window.location.search }));
    }, [returnNotice, router]);

    const closeAddressModal = () => setAddressModal({ open: false, editingId: null, draft: emptyAddress() });
    const closePaymentModal = () => setPaymentModal({ open: false, editingId: null, draft: emptyPayment() });

    const openAddAddress = () => setAddressModal({ open: true, editingId: null, draft: emptyAddress() });
    const openEditAddress = (address: BillingAddress) =>
        setAddressModal({
            open: true,
            editingId: address.id,
            draft: { name: address.name, email: address.email, address: address.address, city: address.city, state: address.state, zip: address.zip },
        });

    const openAddPayment = () => setPaymentModal({ open: true, editingId: null, draft: emptyPayment() });

    const saveGeneral = async (event: React.FormEvent) => {
        event.preventDefault();
        setSavingGeneral(true);
        setGeneralError('');
        const result = await saveAccountProfile({
            ...general,
            companyName: profile.companyName,
            unitNumber: profile.unitNumber,
            trailerNumber: profile.trailerNumber,
        });
        if (!result.ok) {
            setSavingGeneral(false);
            setGeneralError(result.error);
            toast.error(result.error);
            return;
        }
        toast.success('Profile saved');
        void recordSettingsActivityAction('Updated personal settings');
        setEditing(false);
        setSavingGeneral(false);
        goToSavedProfile(router);
    };

    const persistPreferences = async (patch: Partial<PreferenceSettings>) => {
        const next = { ...preferences, ...patch };
        setPreferences(next);
        setPreferenceError('');
        setPreferenceSaved(false);
        const result = await saveAccountPreferences(patch);
        if (!result.ok) {
            setPreferences(preferences);
            setPreferenceError(result.error);
            toast.error(result.error);
            return false;
        }
        toast.success('Preferences saved');
        void recordSettingsActivityAction('Updated preferences');
        setPreferenceSaved(true);
        if (patch.language) {
            setLocale(patch.language);
        }
        router.refresh();
        return true;
    };

    const chooseTheme = async (theme: ThemePreference) => {
        dispatch(toggleTheme(theme));
        const saved = await persistPreferences({ theme });
        if (!saved) {
            dispatch(toggleTheme(liveTheme));
        }
    };

    const chooseNavigation = async (navigationPosition: NavigationPosition) => {
        const previous = liveMenu;
        dispatch(toggleMenu(navigationPosition));
        const saved = await persistPreferences({ navigationPosition });
        if (!saved) {
            dispatch(toggleMenu(previous));
        }
    };

    const chooseLayoutStyle = async (layoutStyle: LayoutStyle) => {
        const previous = liveLayout;
        dispatch(toggleLayout(layoutStyle));
        const saved = await persistPreferences({ layoutStyle });
        if (!saved) {
            dispatch(toggleLayout(previous));
        }
    };

    const chooseDirection = async (direction: LayoutDirection) => {
        const previous = liveDirection;
        dispatch(toggleRTL(direction));
        const saved = await persistPreferences({ direction });
        if (!saved) {
            dispatch(toggleRTL(previous));
        }
    };

    const chooseNavbar = async (navbarType: NavbarType) => {
        const previous = liveNavbar;
        dispatch(toggleNavbar(navbarType));
        const saved = await persistPreferences({ navbarType });
        if (!saved) {
            dispatch(toggleNavbar(previous));
        }
    };

    const chooseTransition = async (routerTransition: RouterTransition) => {
        const previous = liveTransition;
        dispatch(toggleAnimation(routerTransition));
        const saved = await persistPreferences({ routerTransition });
        if (!saved) {
            dispatch(toggleAnimation(previous));
        }
    };

    const chooseLanguage = async (language: PreferenceSettings['language']) => {
        await persistPreferences({ language });
    };

    const chooseHideLeftNav = async (hideLeftNav: boolean) => {
        dispatch(setHideLeftNav(hideLeftNav));
        const saved = await persistPreferences({ hideLeftNav });
        if (!saved) {
            dispatch(setHideLeftNav(!hideLeftNav));
        }
    };

    const commitSidebarIdleSeconds = (raw: string) => {
        const parsed = validateSidebarIdleSecondsInput(raw);
        if (!parsed.ok) {
            setSidebarIdleSecondsError(parsed.error);
            setSidebarIdleSecondsInput(String(liveSidebarIdleSeconds));
            return;
        }
        applySidebarIdleSecondsLive(parsed.value);
    };

    const togglePreference = async (key: 'emailNotifications' | 'settlementAlerts' | 'complianceReminders' | 'maintenanceReminders', value: boolean) => {
        await persistPreferences({ [key]: value });
    };

    const downloadData = () => {
        const payload = accountDataExport({
            ...profile,
            ...general,
            ...preferences,
            theme: liveTheme === 'dark' || liveTheme === 'light' || liveTheme === 'system' ? liveTheme : preferences.theme,
            avatarPath,
        });
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = 'tevu-account-data.json';
        anchor.click();
        URL.revokeObjectURL(url);
    };
    const openEditPayment = (payment: PaymentMethod) =>
        setPaymentModal({
            open: true,
            editingId: payment.id,
            draft: { brand: payment.brand, number: payment.maskedNumber, holder: '', cvv: '', expiry: '' },
        });

    const updateAddressDraft = (field: keyof AddressDraft, value: string) => {
        setAddressModal((current) => ({ ...current, draft: { ...current.draft, [field]: value } }));
    };

    const updatePaymentDraft = (field: keyof PaymentDraft, value: string) => {
        setPaymentModal((current) => ({ ...current, draft: { ...current.draft, [field]: value } }));
    };

    const saveAddress = () => {
        const draft: AddressDraft = {
            name: addressModal.draft.name.trim(),
            email: addressModal.draft.email.trim(),
            address: addressModal.draft.address.trim(),
            city: addressModal.draft.city.trim(),
            state: addressModal.draft.state.trim(),
            zip: addressModal.draft.zip.trim(),
        };
        const editingId = addressModal.editingId;
        const hasValue = Object.values(draft).some(Boolean);

        if (editingId) {
            setAddresses((current) => current.map((item) => (item.id === editingId ? { ...item, ...draft } : item)));
        } else if (hasValue) {
            setAddresses((current) => [...current, { id: `address-${current.length + 1}`, ...draft }]);
        }
        closeAddressModal();
    };

    const savePayment = () => {
        const brand = paymentModal.draft.brand.trim();
        const maskedNumber = maskCardNumber(paymentModal.draft.number);
        const editingId = paymentModal.editingId;

        if (!editingId && !brand && !maskedNumber) {
            closePaymentModal();
            return;
        }

        setPayments((current) => {
            if (editingId) {
                return current.map((item) => {
                    if (item.id !== editingId) {
                        return item;
                    }
                    const image = item.brand === brand ? item.image : cardImage(brand);
                    return { id: item.id, brand, maskedNumber, image };
                });
            }
            return [...current, { id: `payment-${current.length + 1}`, brand, maskedNumber, image: cardImage(brand) }];
        });
        closePaymentModal();
    };

    const card = profileCardModel({
        fullName: general.fullName,
        displayName: general.displayName,
        phone: general.phone,
        address: general.address,
        city: general.city,
        zipCode: general.zipCode,
        country: general.country,
        companyName: profile.companyName,
        unitNumber: profile.unitNumber,
        trailerNumber: profile.trailerNumber,
        email: profile.email,
        avatarUrl: syncedAvatarUrl,
    });

    const cancelEdit = () => {
        setGeneral({
            fullName: profile.fullName,
            displayName: profile.displayName,
            phone: profile.phone,
            address: profile.address,
            city: profile.city,
            zipCode: profile.zipCode,
            country: profile.country,
        });
        setGeneralError('');
        setEditing(false);
    };

    return (
        <div className="min-w-0 max-w-full">
            {titleKey ? (
                <div className="mb-4 flex items-center justify-between">
                    <h1 className="tevu-page-title">{t(titleKey)}</h1>
                </div>
            ) : null}
            <AccountSettingsTabBar role={account.role} active={tabs} onSelect={toggleTabs} />
            {tabs === 'personal' ? (
                editing ? (
                    <form className="panel" onSubmit={(event) => void saveGeneral(event)}>
                        <div className="mb-5 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3">
                            <h6 className="text-lg font-bold">{t('general_information')}</h6>
                            <p className="text-xs text-white-dark">{t('general_information_hint')}</p>
                        </div>
                        <div className="flex flex-col items-center lg:flex-row lg:items-start">
                            <div className="mb-5 w-full lg:w-2/12 ltr:lg:mr-4 rtl:lg:ml-4">
                                <AvatarEditor
                                    name={card.displayName || profile.email}
                                    avatarUrl={syncedAvatarUrl}
                                    avatarPath={avatarPath}
                                    userId={profile.userId}
                                    onUploaded={(next) => {
                                        setAvatarPath(next.path);
                                        router.refresh();
                                    }}
                                />
                            </div>
                            <div className="grid w-full flex-1 grid-cols-1 gap-5 lg:grid-cols-2">
                                <div>
                                    <label htmlFor="name">{t('profile_full_legal_name')}</label>
                                    <input id="name" type="text" className="form-input" value={general.fullName} onChange={(event) => setGeneral({ ...general, fullName: event.target.value })} />
                                    <p className="mt-1 text-xs text-white-dark">{t('profile_full_name_hint')}</p>
                                </div>
                                <div>
                                    <label htmlFor="displayName">{t('display_name')}</label>
                                    <input id="displayName" type="text" className="form-input" value={general.displayName} onChange={(event) => setGeneral({ ...general, displayName: event.target.value })} />
                                    <p className="mt-1 text-xs text-white-dark">{t('display_name_hint')}</p>
                                </div>
                                <div>
                                    <label htmlFor="email">{t('email')}</label>
                                    <div className="relative">
                                        <input id="email" type="email" className="form-input cursor-not-allowed bg-[#f1f2f3] ltr:pr-10 rtl:pl-10 dark:bg-[#1b2e4b]" value={profile.email} readOnly />
                                        <IconLock className="absolute top-1/2 h-4 w-4 -translate-y-1/2 text-white-dark ltr:right-3 rtl:left-3" />
                                    </div>
                                    <p className="mt-1 text-xs text-white-dark">{t('login_email_locked')}</p>
                                </div>
                                <div>
                                    <label htmlFor="phone">{t('phone')}</label>
                                    <input id="phone" type="text" className="form-input" value={general.phone} onChange={(event) => setGeneral({ ...general, phone: event.target.value })} />
                                </div>
                                <div>
                                    <label htmlFor="address">{t('address')}</label>
                                    <input id="address" type="text" className="form-input" value={general.address} onChange={(event) => setGeneral({ ...general, address: event.target.value })} />
                                </div>
                                <div>
                                    <label htmlFor="city">{t('city')}</label>
                                    <input id="city" type="text" className="form-input" value={general.city} onChange={(event) => setGeneral({ ...general, city: event.target.value })} />
                                </div>
                                <div>
                                    <label htmlFor="zipCode">{t('zip_code')}</label>
                                    <input id="zipCode" type="text" className="form-input" value={general.zipCode} onChange={(event) => setGeneral({ ...general, zipCode: event.target.value })} />
                                </div>
                                <div>
                                    <label htmlFor="country">{t('country')}</label>
                                    <select id="country" className="form-select" value={general.country} onChange={(event) => setGeneral({ ...general, country: event.target.value })}>
                                        {PROFILE_COUNTRIES.map((country) => (
                                            <option key={country} value={country}>
                                                {country}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-center lg:col-span-2">
                                    <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={savingGeneral}>
                                        {savingGeneral ? t('saving') : t('save')}
                                    </button>
                                    <button type="button" className="btn btn-outline-dark w-full sm:w-auto" onClick={cancelEdit} disabled={savingGeneral}>
                                        {t('cancel')}
                                    </button>
                                    {generalError ? <span className="text-sm text-danger">{translateKnown(t, generalError)}</span> : null}
                                </div>
                            </div>
                        </div>
                    </form>
                ) : (
                    <section className="panel">
                        <div className="flex flex-col items-center gap-4 text-center md:flex-row md:items-center md:text-left">
                            <div className="relative">
                                <AccountAvatar name={card.displayName || profile.email} src={card.avatarUrl} className="h-28 w-28 rounded-full text-2xl" />
                                <button
                                    type="button"
                                    className="absolute bottom-0 grid h-8 w-8 place-content-center rounded-full border-[3px] border-white bg-primary text-white shadow ltr:right-0 rtl:left-0"
                                    aria-label={t('edit_general_information')}
                                    onClick={() => setEditing(true)}
                                >
                                    <IconPencil className="h-4 w-4" />
                                </button>
                            </div>
                            <div>
                                <p className="text-[11px] font-bold uppercase tracking-wide text-white-dark">{t('display_name')}</p>
                                <p className="text-3xl font-extrabold text-black dark:text-white-light" data-profile-name={card.displayName}>
                                    {card.displayName || '—'}
                                </p>
                                <p className="text-white-dark">{t('profile_role_account', { role: account.roleLabel })}</p>
                            </div>
                        </div>
                        <dl className="mt-6 grid grid-cols-1 gap-x-8 gap-y-5 border-t border-[#ebedf2] pt-6 dark:border-[#1b2e4b] md:grid-cols-2 xl:grid-cols-3">
                            <div data-profile-full-name={card.fullName}>
                                <dt className="text-[13px] font-semibold text-white-dark">{t('profile_full_legal_name')}</dt>
                                <dd className="mt-1 text-base font-semibold text-black dark:text-white-light">{shown(card.fullName)}</dd>
                            </div>
                            <div data-profile-email={card.email}>
                                <dt className="text-[13px] font-semibold text-white-dark">{t('email')}</dt>
                                <dd className="mt-1 text-base font-semibold text-black dark:text-white-light">{shown(card.email)}</dd>
                            </div>
                            <div data-profile-phone={card.phone}>
                                <dt className="text-[13px] font-semibold text-white-dark">{t('phone')}</dt>
                                <dd className="mt-1 text-base font-semibold text-black dark:text-white-light" dir="ltr">
                                    {shown(formatProfilePhone(card.phone))}
                                </dd>
                            </div>
                            <div data-profile-address={card.address}>
                                <dt className="text-[13px] font-semibold text-white-dark">{t('address')}</dt>
                                <dd className="mt-1 text-base font-semibold text-black dark:text-white-light">{shown(card.address)}</dd>
                            </div>
                            <div data-profile-city={card.city}>
                                <dt className="text-[13px] font-semibold text-white-dark">{t('city')}</dt>
                                <dd className="mt-1 text-base font-semibold text-black dark:text-white-light">{shown(card.city)}</dd>
                            </div>
                            <div data-profile-zip={card.zipCode}>
                                <dt className="text-[13px] font-semibold text-white-dark">{t('zip_code')}</dt>
                                <dd className="mt-1 text-base font-semibold text-black dark:text-white-light">{shown(card.zipCode)}</dd>
                            </div>
                            <div data-profile-country={card.country}>
                                <dt className="text-[13px] font-semibold text-white-dark">{t('country')}</dt>
                                <dd className="mt-1 text-base font-semibold text-black dark:text-white-light">{shown(card.country)}</dd>
                            </div>
                        </dl>
                    </section>
                )
            ) : (
                ''
            )}
            {showPaymentDetails && tabs === 'subscription' ? <SubscriptionPanel subscription={subscription} notice={returnNotice} /> : null}
            {showPaymentDetails && tabs === 'payment-details' ? (
                <div>
                    <div className="mb-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
                        <div className="panel">
                            <div className="mb-5">
                                <h5 className="mb-4 text-lg font-semibold">Billing Address</h5>
                                <p>
                                    Changes to your <span className="text-primary">Billing</span> information will take effect starting with scheduled payment and will be refelected on your next
                                    invoice.
                                </p>
                            </div>
                            <div className="mb-5">
                                {addresses.map((address, index) => (
                                    <div key={address.id} className={index < addresses.length - 1 ? 'border-b border-[#ebedf2] dark:border-[#1b2e4b]' : undefined}>
                                        <div className="flex items-start justify-between py-3">
                                            <h6 className="text-[15px] font-bold text-[#515365] dark:text-white-dark">
                                                Address #{index + 1}
                                                <span className="mt-1 block text-xs font-normal text-white-dark dark:text-white-light">{addressLine(address)}</span>
                                            </h6>
                                            <div className="flex items-start justify-between ltr:ml-auto rtl:mr-auto">
                                                <button type="button" className="btn btn-dark" onClick={() => openEditAddress(address)}>
                                                    Edit
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                            <button type="button" className="btn btn-primary" onClick={openAddAddress}>
                                Add Address
                            </button>
                        </div>
                        <div className="panel">
                            <div className="mb-5">
                                <h5 className="mb-4 text-lg font-semibold">Payment History</h5>
                                <p>
                                    Changes to your <span className="text-primary">Payment Method</span> information will take effect starting with scheduled payment and will be refelected on your
                                    next invoice.
                                </p>
                            </div>
                            <div className="mb-5">
                                {payments.map((payment, index) => (
                                    <div key={payment.id} className={index < payments.length - 1 ? 'border-b border-[#ebedf2] dark:border-[#1b2e4b]' : undefined}>
                                        <div className="flex items-start justify-between py-3">
                                            {payment.image ? (
                                                <div className="flex-none ltr:mr-4 rtl:ml-4">
                                                    <img src={payment.image} alt="img" />
                                                </div>
                                            ) : null}
                                            <h6 className="text-[15px] font-bold text-[#515365] dark:text-white-dark">
                                                {payment.brand}
                                                <span className="mt-1 block text-xs font-normal text-white-dark dark:text-white-light">{payment.maskedNumber}</span>
                                            </h6>
                                            <div className="flex items-start justify-between ltr:ml-auto rtl:mr-auto">
                                                <button type="button" className="btn btn-dark" onClick={() => openEditPayment(payment)}>
                                                    Edit
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                            <button type="button" className="btn btn-primary" onClick={openAddPayment}>
                                Add Payment Method
                            </button>
                        </div>
                    </div>
                    <SettingsModal open={addressModal.open} title={addressModal.editingId ? 'Edit Billing Address' : 'Add Billing Address'} onClose={closeAddressModal} onSubmit={saveAddress}>
                        <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                                <label htmlFor="billingName">Name</label>
                                <input id="billingName" type="text" placeholder="Enter Name" className="form-input" value={addressModal.draft.name} onChange={(event) => updateAddressDraft('name', event.target.value)} />
                            </div>
                            <div>
                                <label htmlFor="billingEmail">Email</label>
                                <input
                                    id="billingEmail"
                                    type="email"
                                    placeholder="Enter Email"
                                    className="form-input"
                                    value={addressModal.draft.email}
                                    onChange={(event) => updateAddressDraft('email', event.target.value)}
                                />
                            </div>
                        </div>
                        <div className="mb-5">
                            <label htmlFor="billingAddress">Address</label>
                            <input
                                id="billingAddress"
                                type="text"
                                placeholder="Enter Address"
                                className="form-input"
                                value={addressModal.draft.address}
                                onChange={(event) => updateAddressDraft('address', event.target.value)}
                            />
                        </div>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                            <div>
                                <label htmlFor="billingCity">City</label>
                                <input id="billingCity" type="text" placeholder="Enter City" className="form-input" value={addressModal.draft.city} onChange={(event) => updateAddressDraft('city', event.target.value)} />
                            </div>
                            <div>
                                <label htmlFor="billingState">State</label>
                                <select id="billingState" className="form-select text-white-dark" value={addressModal.draft.state} onChange={(event) => updateAddressDraft('state', event.target.value)}>
                                    <option value="">Choose...</option>
                                    {addressModal.draft.state && !BILLING_STATES.includes(addressModal.draft.state) ? <option value={addressModal.draft.state}>{addressModal.draft.state}</option> : null}
                                    {BILLING_STATES.map((state) => (
                                        <option key={state} value={state}>
                                            {state}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label htmlFor="billingZip">Zip</label>
                                <input id="billingZip" type="text" placeholder="Enter Zip" className="form-input" value={addressModal.draft.zip} onChange={(event) => updateAddressDraft('zip', event.target.value)} />
                            </div>
                        </div>
                    </SettingsModal>
                    <SettingsModal open={paymentModal.open} title={paymentModal.editingId ? 'Edit Payment Method' : 'Add Payment Method'} onClose={closePaymentModal} onSubmit={savePayment}>
                        <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                                <label htmlFor="payBrand">Card Brand</label>
                                <select id="payBrand" className="form-select text-white-dark" value={paymentModal.draft.brand} onChange={(event) => updatePaymentDraft('brand', event.target.value)}>
                                    <option value="">Choose...</option>
                                    {CARD_BRANDS.map((brand) => (
                                        <option key={brand} value={brand}>
                                            {brand}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label htmlFor="payNumber">Card Number</label>
                                <input
                                    id="payNumber"
                                    type="text"
                                    inputMode="numeric"
                                    autoComplete="off"
                                    placeholder="Card Number"
                                    className="form-input"
                                    value={paymentModal.draft.number}
                                    onChange={(event) => updatePaymentDraft('number', event.target.value)}
                                />
                            </div>
                        </div>
                        <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                                <label htmlFor="payHolder">Holder Name</label>
                                <input
                                    id="payHolder"
                                    type="text"
                                    autoComplete="off"
                                    placeholder="Holder Name"
                                    className="form-input"
                                    value={paymentModal.draft.holder}
                                    onChange={(event) => updatePaymentDraft('holder', event.target.value)}
                                />
                            </div>
                            <div>
                                <label htmlFor="payCvv">CVV/CVV2</label>
                                <input
                                    id="payCvv"
                                    type="text"
                                    inputMode="numeric"
                                    autoComplete="off"
                                    placeholder="CVV"
                                    className="form-input"
                                    value={paymentModal.draft.cvv}
                                    onChange={(event) => updatePaymentDraft('cvv', event.target.value)}
                                />
                            </div>
                        </div>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                                <label htmlFor="payExp">Card Expiry</label>
                                <input
                                    id="payExp"
                                    type="text"
                                    autoComplete="off"
                                    placeholder="Card Expiry"
                                    className="form-input"
                                    value={paymentModal.draft.expiry}
                                    onChange={(event) => updatePaymentDraft('expiry', event.target.value)}
                                />
                            </div>
                        </div>
                    </SettingsModal>
                </div>
            ) : (
                ''
            )}
            {tabs === 'preferences' ? (
                <div className="panel">
                    <section>
                        <h6 className="text-xs font-bold uppercase tracking-wide text-white-dark">{t('color_scheme')}</h6>
                        <div className="mt-4 flex flex-wrap gap-3">
                            {COLOR_SCHEMES.map((scheme) => {
                                const selected = liveTheme === scheme.value;
                                return (
                                    <button
                                        key={scheme.value}
                                        type="button"
                                        className="flex w-[148px] flex-col items-center gap-2 rounded-md p-2 text-center"
                                        aria-pressed={selected}
                                        onClick={() => void chooseTheme(scheme.value)}
                                    >
                                        <span className={`h-4 w-4 rounded-full border ${selected ? 'border-primary bg-primary shadow-[inset_0_0_0_3px_white]' : 'border-[#e0e6ed] dark:border-[#253b5c]'}`} />
                                        <span className={`overflow-hidden rounded-md border-2 ${selected ? 'border-primary' : 'border-transparent'}`}>
                                            <ThemeThumb variant={scheme.value} />
                                        </span>
                                        <span>
                                            <span className="flex items-center justify-center gap-1 font-semibold text-black dark:text-white-light">
                                                {t(scheme.labelKey)}
                                                {scheme.badgeKey ? <span className="rounded bg-primary px-1.5 py-0.5 text-[10px] font-bold uppercase leading-none text-white">{t(scheme.badgeKey)}</span> : null}
                                            </span>
                                            <span className="block text-xs text-white-dark">{t(scheme.captionKey)}</span>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                        <p className="mt-3 text-xs text-white-dark">{t('theme_signed_out_note')}</p>
                    </section>
                    <section className="mt-2 border-t border-[#ebedf2] pt-5 dark:border-[#1b2e4b]">
                        <h6 className="text-xs font-bold uppercase tracking-wide text-white-dark">{t('layout_and_display')}</h6>
                        <SettingRow
                            title={t('navigation_position')}
                            description={t('navigation_position_description')}
                            alignControlsEnd
                            verticalPadding={liveMenu === 'auto-close' ? 'balanced-controls' : 'default'}
                        >
                            <div className={`flex w-full flex-col items-stretch sm:items-end ${liveMenu === 'auto-close' ? 'gap-3' : ''}`}>
                                <ChoiceGroup
                                    alignEnd
                                    label={t('navigation_position')}
                                    value={liveMenu}
                                    options={labeledOptions(NAVIGATION_OPTIONS, NAV_LABEL_KEYS, t)}
                                    onChange={(value) => void chooseNavigation(value)}
                                />
                                {liveMenu === 'auto-close' ? (
                                    <div className="flex w-full flex-col items-stretch sm:items-end">
                                        <span id="sidebar-idle-stepper-hint" className="sr-only">
                                            {t('sidebar_idle_seconds_description')}
                                        </span>
                                        <SidebarIdleSecondsStepper
                                            ariaLabel={t('sidebar_idle_seconds')}
                                            ariaDescribedBy="sidebar-idle-stepper-hint"
                                            savingLabel={t('saving')}
                                            savedLabel={t('auto_saved')}
                                            decrementLabel={t('sidebar_idle_decrease')}
                                            incrementLabel={t('sidebar_idle_increase')}
                                            inputValue={sidebarIdleSecondsInput}
                                            committedSeconds={liveSidebarIdleSeconds}
                                            saveStatus={idleSaveStatus}
                                            error={sidebarIdleSecondsError}
                                            onInputChange={setSidebarIdleSecondsInput}
                                            onCommitInput={commitSidebarIdleSeconds}
                                            onStep={applySidebarIdleSecondsLive}
                                        />
                                    </div>
                                ) : null}
                            </div>
                        </SettingRow>
                        <SettingRow title={t('layout_style')} description={t('layout_style_description')}>
                            <ChoiceGroup label={t('layout_style')} value={liveLayout} options={labeledOptions(LAYOUT_STYLE_OPTIONS, LAYOUT_LABEL_KEYS, t)} onChange={(value) => void chooseLayoutStyle(value)} />
                        </SettingRow>
                        <SettingRow title={t('direction')} description={t('direction_description')}>
                            <ChoiceGroup label={t('direction')} value={liveDirection} options={labeledOptions(DIRECTION_OPTIONS, DIRECTION_LABEL_KEYS, t)} onChange={(value) => void chooseDirection(value)} />
                        </SettingRow>
                        <SettingRow title={t('navbar_type')} description={t('navbar_type_description')}>
                            <ChoiceGroup label={t('navbar_type')} value={liveNavbar} options={labeledOptions(NAVBAR_OPTIONS, NAVBAR_LABEL_KEYS, t)} onChange={(value) => void chooseNavbar(value)} />
                        </SettingRow>
                        <SettingRow title={t('router_transition')} description={t('router_transition_description')}>
                            <select id="router-transition" className="form-select w-full sm:w-52" aria-label={t('router_transition')} value={liveTransition} onChange={(event) => void chooseTransition(event.target.value as RouterTransition)}>
                                {labeledOptions(ROUTER_TRANSITION_OPTIONS, TRANSITION_LABEL_KEYS, t).map((option) => (
                                    <option key={option.value || 'none'} value={option.value}>
                                        {option.label}
                                    </option>
                                ))}
                            </select>
                        </SettingRow>
                    </section>
                    <section className="mt-2 border-t border-[#ebedf2] pt-5 dark:border-[#1b2e4b]">
                        <h6 className="text-xs font-bold uppercase tracking-wide text-white-dark">{t('interface')}</h6>
                        <SettingRow title={t('language')} description={t('language_description')}>
                            <select id="language" className="form-select w-full sm:w-52" aria-label={t('language')} value={preferences.language} onChange={(event) => void chooseLanguage(event.target.value as PreferenceSettings['language'])}>
                                {PROFILE_LANGUAGES.map((language) => (
                                    <option key={language} value={language}>
                                        {languageLabel(language)}
                                    </option>
                                ))}
                            </select>
                        </SettingRow>
                        <PreferenceRow
                            id="hide-left-nav"
                            label={t('hide_left_navigation')}
                            description={
                                <>
                                    {t('hide_left_navigation_before')} <span className="text-primary">{t('hide_left_navigation_hidden')}</span> {t('hide_left_navigation_after')}
                                </>
                            }
                            checked={preferences.hideLeftNav}
                            onChange={(value) => void chooseHideLeftNav(value)}
                        />
                    </section>
                    <section className="mt-2 border-t border-[#ebedf2] pt-5 dark:border-[#1b2e4b]">
                        <h6 className="text-xs font-bold uppercase tracking-wide text-white-dark">{t('notifications')}</h6>
                        <PushNotificationControl />
                        <PreferenceRow id="email-notifications" label={t('email_notifications')} description={t('email_notifications_description')} checked={preferences.emailNotifications} onChange={(value) => void togglePreference('emailNotifications', value)} />
                        <PreferenceRow id="settlement-alerts" label={t('settlement_alerts')} description={t('settlement_alerts_description')} checked={preferences.settlementAlerts} onChange={(value) => void togglePreference('settlementAlerts', value)} />
                        <PreferenceRow id="compliance-reminders" label={t('compliance_reminders')} description={t('compliance_reminders_description')} checked={preferences.complianceReminders} onChange={(value) => void togglePreference('complianceReminders', value)} />
                        <PreferenceRow id="maintenance-reminders" label={t('maintenance_reminders')} description={t('maintenance_reminders_description')} checked={preferences.maintenanceReminders} onChange={(value) => void togglePreference('maintenanceReminders', value)} />
                    </section>
                    <section className="mt-2 border-t border-[#ebedf2] pt-5 dark:border-[#1b2e4b]">
                        <h6 className="text-xs font-bold uppercase tracking-wide text-white-dark">{t('account_data')}</h6>
                        <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                                <p className="font-semibold text-black dark:text-white-light">{t('activity_data')}</p>
                                <p className="text-white-dark">
                                    {t('activity_data_before')} <span className="text-primary">{t('activity_data_highlight')}</span> {t('activity_data_after')}
                                </p>
                            </div>
                            <button type="button" className="btn btn-primary w-full sm:w-auto" onClick={downloadData}>
                                {t('download_data')}
                            </button>
                        </div>
                    </section>
                    {preferenceSaved ? (
                        <p role="status" className="text-sm text-success">
                            {t('preferences_saved_ok')}
                        </p>
                    ) : null}
                    {preferenceError ? <p className="text-sm text-danger">{translateKnown(t, preferenceError)}</p> : null}
                </div>
            ) : (
                ''
            )}
            {showCompanySettings && tabs === 'company' && tenantId ? <CompanyTabPanel tenantId={tenantId} role={account.role} preload={companyPreload} /> : null}
            {tabs === 'audit-log' && tenantId ? <AuditLogPanel tenantId={tenantId} companyName={tenantName || profile.companyName || 'Your company'} timeZone={tenantTimeZone} /> : null}
        </div>
    );
};

export default ComponentsUsersAccountSettingsTabs;
