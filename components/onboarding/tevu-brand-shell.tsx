'use client';

import { TevuLockupOnDark } from '@/components/brand/tevu-mark';
import { useTranslation } from '@/components/i18n/use-translation';
import LanguageDropdown from '@/components/language-dropdown';
import React, { ReactNode, useEffect } from 'react';

export const TEVU_BRAND_BLUE = '#3B82F6';

type TevuBrandShellProps = {
    children: ReactNode;
    showLanguage?: boolean;
    headerRight?: ReactNode;
    compactHeader?: boolean;
    /** Lock shell to one viewport height (signup) — no vertical scroll on tablet. */
    fitViewport?: boolean;
};

/**
 * Solid Tevu blue canvas with a centered white card — used by auth and onboarding.
 */
const TevuBrandShell = ({ children, showLanguage = true, headerRight, compactHeader = false, fitViewport = false }: TevuBrandShellProps) => {
    const { t } = useTranslation();
    const year = new Date().getFullYear();

    useEffect(() => {
        const html = document.documentElement;
        const body = document.body;
        const prevHtmlBg = html.style.backgroundColor;
        const prevBodyBg = body.style.backgroundColor;
        html.style.backgroundColor = TEVU_BRAND_BLUE;
        body.style.backgroundColor = TEVU_BRAND_BLUE;
        return () => {
            html.style.backgroundColor = prevHtmlBg;
            body.style.backgroundColor = prevBodyBg;
        };
    }, []);

    const shellClass = fitViewport
        ? 'relative box-border flex h-dvh max-h-dvh w-full max-w-full flex-col overflow-x-clip overflow-y-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]'
        : 'relative min-h-screen min-h-dvh w-full max-w-full overflow-x-clip pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]';

    return (
        <div className={shellClass}>
            <div className="pointer-events-none fixed inset-0 -z-10 h-[100lvh] w-full" style={{ backgroundColor: TEVU_BRAND_BLUE }} aria-hidden />
            <header className={`flex shrink-0 items-center justify-between px-4 sm:px-8 ${compactHeader || fitViewport ? 'py-2 md:py-3' : 'py-4'}`}>
                <a href="/" className="block">
                    <TevuLockupOnDark className="h-9 max-w-[9.5rem] md:h-10 md:max-w-[10rem]" />
                </a>
                <div className="flex items-center gap-3">
                    {headerRight}
                    {showLanguage ? <LanguageDropdown className="static" variant="sign-in" /> : null}
                </div>
            </header>
            <main
                className={
                    fitViewport
                        ? 'flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden px-4 py-1 md:px-6 md:py-2'
                        : 'flex flex-col items-center px-4 pb-10 pt-2 sm:px-4 sm:pt-4'
                }
            >
                {children}
            </main>
            <footer className={`shrink-0 text-center text-sm text-white/90 ${fitViewport ? 'pb-3 pt-1 md:pb-4' : 'pb-8'}`}>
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