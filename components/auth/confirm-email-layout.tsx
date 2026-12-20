'use client';

import ConfirmEmailScreen from '@/components/auth/confirm-email-screen';
import TevuBrandShell from '@/components/onboarding/tevu-brand-shell';

type ConfirmEmailLayoutProps = {
    email: string;
};

const ConfirmEmailLayout = ({ email }: ConfirmEmailLayoutProps) => {
    const displayEmail = email.trim();

    return (
        <TevuBrandShell compactHeader headerRight={displayEmail ? <span className="text-sm font-semibold text-white">{displayEmail}</span> : undefined}>
            <ConfirmEmailScreen initialEmail={email} />
        </TevuBrandShell>
    );
};

export default ConfirmEmailLayout;