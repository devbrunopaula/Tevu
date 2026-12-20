'use client';

import { TevuLockup } from '@/components/brand/tevu-mark';
import ConfirmEmailScreen from '@/components/auth/confirm-email-screen';
import { useTranslation } from '@/components/i18n/use-translation';

type ConfirmEmailLayoutProps = {
    email: string;
};

const ConfirmEmailLayout = ({ email }: ConfirmEmailLayoutProps) => {
    const { t } = useTranslation();
    const year = new Date().getFullYear();
    const displayEmail = email.trim();

    return (
        <div className="relative min-h-dvh bg-[#f5f7fb] dark:bg-[#060818]">
            <header className="flex items-center justify-between border-b border-[#e0e6ed] bg-white px-4 py-4 sm:px-8 dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                <a href="/" className="block">
                    <TevuLockup className="h-10 max-w-[10rem]" />
                </a>
                {displayEmail ? <span className="text-sm font-semibold text-white-dark">{displayEmail}</span> : null}
            </header>
            <main className="flex flex-1 flex-col items-center px-4 py-10 sm:py-16">
                <ConfirmEmailScreen initialEmail={email} />
            </main>
            <footer className="pb-8 text-center text-sm text-white-dark">
                © {year} Tevu. {t('auth_independent_footer')}
            </footer>
        </div>
    );
};

export default ConfirmEmailLayout;