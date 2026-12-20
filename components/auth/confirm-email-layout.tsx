'use client';

import ConfirmEmailScreen from '@/components/auth/confirm-email-screen';
import TevuBrandShell from '@/components/onboarding/tevu-brand-shell';

type ConfirmEmailLayoutProps = {
    email: string;
    confirmed?: boolean;
};

const ConfirmEmailLayout = ({ email, confirmed = false }: ConfirmEmailLayoutProps) => {
    const displayEmail = email.trim();

    return (
        <TevuBrandShell
            compactHeader
            headerRight={displayEmail ? <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">{displayEmail}</span> : undefined}
        >
            <ConfirmEmailScreen initialEmail={email} initialConfirmed={confirmed} />
        </TevuBrandShell>
    );
};

export default ConfirmEmailLayout;