'use client';

import { TevuLockup } from '@/components/brand/tevu-mark';
import { useTranslation } from '@/components/i18n/use-translation';
import LanguageDropdown from '@/components/language-dropdown';
import React, { ReactNode } from 'react';

export const TEVU_BRAND_BLUE = '#3B82F6';

type TevuBrandShellProps = {
    children: ReactNode;
    showLanguage?: boolean;
    headerRight?: ReactNode;
    compactHeader?: boolean;
};

/**
 * Solid Tevu blue canvas with a centered white card — used by auth and onboarding.
 */
const TevuBrandShell = ({ children, showLanguage = true, headerRight, compactHeader = false }: TevuBrandShellProps) => {
    const { t } = useTranslation();
    const year = new Date().getFullYear();

    return (
        <div className="relative min-h-dvh" style={{ backgroundColor: TEVU_BRAND_BLUE }}>
            <header className={`flex items-center justify-between px-4 sm:px-8 ${compactHeader ? 'py-3' : 'py-4'}`}>
                <a href="/" className="block">
                    <TevuLockup className="h-10 max-w-[10rem] brightness-0 invert" />
                </a>
                <div className="flex items-center gap-3">
                    {headerRight}
                    {showLanguage ? <LanguageDropdown className="static" variant="sign-in" /> : null}
                </div>
            </header>
            <main className="flex flex-col items-center px-4 pb-10 pt-2 sm:px-4 sm:pt-4">{children}</main>
            <footer className="pb-8 text-center text-sm text-white/90">
                © {year} Tevu. {t('auth_independent_footer')}
            </footer>
        </div>
    );
};

export function TevuBrandCard({ children, className = '' }: { children: ReactNode; className?: string }) {
    return (
        <div
            className={`w-full max-w-[720px] rounded-xl border border-[#e0e6ed] bg-white p-6 shadow-[0_8px_40px_rgba(0,0,0,0.08)] sm:p-8 dark:border-[#1b2e4b] dark:bg-[#0e1726] ${className}`}
        >
            {children}
        </div>
    );
}

export default TevuBrandShell;