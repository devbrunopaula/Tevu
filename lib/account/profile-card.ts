import { formatProfilePhone } from '@/lib/account/settings';

export const PROFILE_ROUTE = '/users/profile';

export const PROFILE_TABS = ['home', 'payment-details', 'preferences', 'danger-zone'] as const;

export type ProfileTab = (typeof PROFILE_TABS)[number];

export type ProfileCardInput = {
    fullName: string;
    displayName: string;
    phone: string;
    address: string;
    city: string;
    zipCode: string;
    country: string;
    companyName: string;
    unitNumber: string;
    trailerNumber: string;
    email: string;
    avatarUrl: string | null;
};

export type ProfileCardModel = ProfileCardInput;

export function profileTabFromQuery(value: string | string[] | undefined): ProfileTab | null {
    const raw = Array.isArray(value) ? value[0] : value;
    return raw && (PROFILE_TABS as readonly string[]).includes(raw) ? (raw as ProfileTab) : null;
}

export function wantsGeneralEdit(value: string | string[] | undefined): boolean {
    const raw = Array.isArray(value) ? value[0] : value;
    return raw === 'general';
}

export function profileCardModel(profile: ProfileCardInput): ProfileCardModel {
    const fullName = profile.fullName.trim();
    const displayName = profile.displayName.trim() || fullName;
    return {
        fullName,
        displayName,
        phone: formatProfilePhone(profile.phone),
        address: profile.address.trim(),
        city: profile.city.trim(),
        zipCode: profile.zipCode.trim(),
        country: profile.country.trim(),
        companyName: profile.companyName.trim(),
        unitNumber: profile.unitNumber.trim(),
        trailerNumber: profile.trailerNumber.trim(),
        email: profile.email.trim(),
        avatarUrl: profile.avatarUrl,
    };
}

export function goToSavedProfile(router: { push: (path: string) => void; refresh: () => void }) {
    router.push(PROFILE_ROUTE);
    router.refresh();
}
