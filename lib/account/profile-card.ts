import { formatProfilePhone } from '@/lib/account/settings';

export const PROFILE_ROUTE = '/users/profile';

export type ProfileCardInput = {
    fullName: string;
    phone: string;
    address: string;
    location: string;
    country: string;
    email: string;
    avatarUrl: string | null;
};

export type ProfileCardModel = ProfileCardInput;

export function profileCardModel(profile: ProfileCardInput): ProfileCardModel {
    return {
        fullName: profile.fullName.trim(),
        phone: formatProfilePhone(profile.phone),
        address: profile.address.trim(),
        location: profile.location.trim(),
        country: profile.country.trim(),
        email: profile.email.trim(),
        avatarUrl: profile.avatarUrl,
    };
}

export function goToSavedProfile(router: { push: (path: string) => void; refresh: () => void }) {
    router.push(PROFILE_ROUTE);
    router.refresh();
}
