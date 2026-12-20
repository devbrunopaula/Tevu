'use client';

import { AuthCoverBackdrop } from '@/components/auth/auth-cover-backdrop';
import { TevuLockup } from '@/components/brand/tevu-mark';
import { useTranslation } from '@/components/i18n/use-translation';
import LanguageDropdown from '@/components/language-dropdown';
import React, { ReactNode, useEffect } from 'react';

type TevuBrandShellProps = {
    children: ReactNode;
    showLanguage?: boolean;
    headerRight?: ReactNode;
    compactHeader?: boolean;
};

/**
 * Sign In cover canvas with a centered white card — confirm-email and onboarding steps.
 */
const TevuBrandShell = ({ children, showLanguage = true, headerRight, compactHeader = false }: TevuBrandShellProps) => {
    const { t } = useTranslation();
    const year = new Date().getFullYear();

    useEffect(() => {
        const html = document.documentElement;
        const body = document.body;
        const prevHtmlOverflow = html.style.overflow;
        const prevBodyOverflow = body.style.overflow;
        const prevHtmlOverscroll = html.style.overscrollBehavior;
        const prevBodyOverscroll = body.style.overscrollBehavior;
        html.style.overflow = 'hidden';
        body.style.overflow = 'hidden';
        html.style.overscrollBehavior = 'none';
        body.style.overscrollBehavior = 'none';
        return () => {
            html.style.overflow = prevHtmlOverflow;
            body.style.overflow = prevBodyOverflow;
            html.style.overscrollBehavior = prevHtmlOverscroll;
            body.style.overscrollBehavior = prevBodyOverscroll;
        };
    }, []);

    return (
        <div className="relative flex h-dvh max-h-dvh w-full max-w-full flex-col overflow-x-clip overflow-y-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
            <AuthCoverBackdrop />
            <header className={`relative z-10 flex shrink-0 items-center justify-between px-4 sm:px-8 ${compactHeader ? 'py-2 md:py-3' : 'py-4'}`}>
                <a href="/" className="block">
                    <TevuLockup className="h-9 max-w-[9.5rem] md:h-10 md:max-w-[10rem]" />
                </a>
                <div className="flex items-center gap-3">
                    {headerRight}
                    {showLanguage ? <LanguageDropdown className="static" variant="sign-in" /> : null}
                </div>
            </header>
            <main className="relative z-10 flex min-h-0 flex-1 flex-col overflow-x-clip overflow-y-auto px-4 pb-4 pt-2 sm:px-4 sm:pt-4">
                <div className="my-auto flex w-full flex-col items-center justify-center py-2 sm:py-4">{children}</div>
            </main>
            <footer className="relative z-10 shrink-0 pb-6 text-center text-sm text-slate-600 sm:pb-8 dark:text-slate-400">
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