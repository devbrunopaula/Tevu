'use client';

import { ActiveSessionCard } from '@/components/users/account-settings/active-session-card';
import { ChangePasswordCard } from '@/components/users/account-settings/change-password-card';
import { PasskeySettings } from '@/components/users/account-settings/passkey-settings';
import { TwoFactorCard } from '@/components/users/account-settings/two-factor-card';

export function SecurityTabPanel({ email }: { email: string }) {
    return (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <ChangePasswordCard email={email} />
            <PasskeySettings variant="card" />
            <ActiveSessionCard />
            <TwoFactorCard />
        </div>
    );
}