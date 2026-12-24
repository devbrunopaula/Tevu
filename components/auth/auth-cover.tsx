'use client';

import { TevuLockup, TevuLockupOnDark } from '@/components/brand/tevu-mark';
import { TevuTMarkAdaptive } from '@/components/brand/tevu-t-mark';
import { useTranslation } from '@/components/i18n/use-translation';
import LanguageDropdown from '@/components/language-dropdown';
import { SIGN_IN_PANEL_LOGO_CLASS } from '@/lib/auth/passkey-styles';
import { AppVersionLabel } from '@/components/brand/app-version-label';
import { AuthCoverBackdrop } from '@/components/auth/auth-cover-backdrop';
import Link from 'next/link';
import React, { ReactNode, useEffect } from 'react';

type AuthCoverProps = {
    titleKey: string;
    subtitleKey: string;
    illustration: string;
    illustrationAlt: string;
    children: ReactNode;
    footer: ReactNode;
    /**
     * `panel` keeps the large mark on desktop and iPad landscape.
     * iPad portrait and phone stay clear. `none` removes it on every viewport.
     * `default` keeps the previous mark.
     */
    watermark?: 'default' | 'panel' | 'none';
    /** `sign-in` and `sign-up` lock to one viewport height with compact spacing (no scroll on tablet). */
    variant?: 'default' | 'sign-in' | 'sign-up';
    /** Optional i18n key for the copyright line after “© {year} Tevu.” */
    copyrightKey?: string;
};

function TevuWatermark({ className, opacityClassName }: { className: string; opacityClassName: string }) {
    return (
        <TevuTMarkAdaptive
            aria-hidden
            className={`pointer-events-none h-auto w-full max-w-full select-none ${opacityClassName} ${className}`}
        />
    );
}

export function AuthFooterLink({ prefixKey, linkKey, href }: { prefixKey?: string; linkKey: string; href: string }) {
    const { t } = useTranslation();
    return (
        <>
            {prefixKey ? (
                <>
                    {t(prefixKey)}
                    &nbsp;
                </>
            ) : null}
            <Link href={href} className="uppercase text-primary underline transition hover:text-black dark:hover:text-white">
                {t(linkKey)}
            </Link>
        </>
    );
}

const AuthCover = ({ titleKey, subtitleKey, illustration, illustrationAlt, children, footer, watermark = 'default', variant = 'default', copyrightKey = 'all_rights_reserved' }: AuthCoverProps) => {
    const { t } = useTranslation();
    const year = new Date().getFullYear();
    const isSignIn = variant === 'sign-in';
    const isSignUp = variant === 'sign-up';
    const compactViewport = isSignIn || isSignUp;
    const showPanelWatermark = watermark !== 'none';
    const showCompactWatermark = watermark === 'default';
    const watermarkOpacity = watermark === 'panel' ? 'opacity-[0.136] xl:opacity-[0.0952]' : 'opacity-20';

    useEffect(() => {
        if (!compactViewport) return;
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
    }, [compactViewport]);

    const rootClass = compactViewport
        ? 'relative box-border h-dvh max-h-dvh w-full max-w-full overflow-x-clip overflow-y-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]'
        : 'relative min-h-dvh w-full max-w-full overflow-x-clip pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]';

    const outerFlexClass = compactViewport
        ? isSignIn
            ? 'h-full max-h-full px-4 py-3 sm:px-6 sm:py-6 md:px-10 md:py-8 lg:px-6 lg:py-4'
            : 'h-full max-h-full px-4 py-2 sm:px-6 sm:py-3 md:px-8 md:py-3 lg:px-6 lg:py-2'
        : 'min-h-dvh px-6 py-10 sm:px-16 lg:py-4 xl:py-10';

    const cardClass = compactViewport
        ? isSignIn
            ? 'h-full max-h-full lg:h-auto lg:max-h-[calc(100dvh-2rem)] lg:items-stretch xl:max-h-[calc(100dvh-2rem)] xl:min-h-0'
            : 'h-full max-h-full lg:max-h-[calc(100dvh-1rem)] lg:items-stretch xl:max-h-[calc(100dvh-2rem)]'
        : 'lg:h-[calc(100dvh-2rem)] lg:max-h-[calc(100dvh-2rem)] xl:h-auto xl:max-h-none xl:min-h-[758px]';

    return (
        <div className={rootClass}>
            <AuthCoverBackdrop />
            <div className={`relative flex w-full max-w-full items-center justify-center ${outerFlexClass}`}>
                <div
                    className={`relative flex w-full min-w-0 max-w-[1502px] flex-col justify-between overflow-hidden rounded-md bg-white/60 backdrop-blur-lg dark:bg-black/50 lg:min-h-0 lg:flex-row lg:gap-0 ${cardClass}`}
                >
                    <div className="relative hidden h-auto w-full min-w-0 items-center justify-center self-stretch overflow-hidden bg-[linear-gradient(225deg,rgba(239,18,98,1)_0%,rgba(67,97,238,1)_100%)] p-5 lg:-ms-28 lg:inline-flex lg:max-w-[835px] lg:self-stretch ltr:lg:skew-x-[14deg] rtl:lg:skew-x-[-14deg]">
                        <div className="pointer-events-none absolute inset-0 ltr:lg:-skew-x-[14deg] rtl:lg:skew-x-[14deg]">
                            {showPanelWatermark ? (
                                <TevuWatermark opacityClassName={watermarkOpacity} className="absolute left-1/2 top-1/2 w-[min(78%,32rem)] -translate-x-1/2 -translate-y-1/2" />
                            ) : null}
                        </div>
                        <div className="absolute inset-y-0 w-8 from-primary/10 via-transparent to-transparent ltr:-right-10 ltr:bg-gradient-to-r rtl:-left-10 rtl:bg-gradient-to-l lg:w-16 ltr:lg:-right-20 rtl:lg:-left-20"></div>
                        <div
                            className={`relative z-10 w-full min-w-0 ltr:lg:-skew-x-[14deg] rtl:lg:skew-x-[14deg] ${
                                isSignIn
                                    ? 'flex h-full min-h-0 flex-col items-center justify-center px-8 ltr:lg:translate-x-4 rtl:lg:-translate-x-4 xl:px-10'
                                    : isSignUp
                                      ? 'flex h-full min-h-0 flex-col items-center justify-center px-6 ltr:lg:translate-x-8 rtl:lg:-translate-x-8'
                                      : ''
                            }`}
                        >
                            {isSignIn ? (
                                <Link
                                    href="/"
                                    className="block w-max max-w-full shrink-0 self-center pt-2 pb-6 ltr:lg:ms-[20px] ltr:lg:me-4 rtl:lg:ms-4 ltr:xl:ms-0 xl:pb-8"
                                >
                                    <TevuLockupOnDark className={SIGN_IN_PANEL_LOGO_CLASS} />
                                </Link>
                            ) : isSignUp ? (
                                <Link href="/" className="block w-max max-w-[min(100%,32rem)] shrink-0">
                                    <TevuLockupOnDark className={`${SIGN_IN_PANEL_LOGO_CLASS} !h-[5.5rem] lg:!max-h-[22dvh] xl:!h-[7rem] xl:!max-h-none`} />
                                </Link>
                            ) : (
                                <Link href="/" className="ms-10 block w-max max-w-[calc(100%-2.5rem)] lg:ms-[9.5rem]">
                                    <TevuLockupOnDark className="h-32 max-w-full" />
                                </Link>
                            )}
                            <div
                                className={`${isSignUp ? 'hidden' : isSignIn ? 'mt-6 xl:mt-8' : 'mt-24'} hidden w-full min-w-0 max-w-[430px] lg:block`}
                            >
                                <img
                                    src={illustration}
                                    alt={illustrationAlt}
                                    className={`h-auto w-full max-w-full ${isSignIn ? 'max-h-[min(42dvh,26rem)] object-contain' : isSignUp ? '' : ''}`}
                                />
                            </div>
                        </div>
                    </div>
                    <div
                        className={`relative flex w-full min-w-0 flex-col items-center justify-center overflow-hidden lg:max-w-[667px] ${
                            isSignIn
                                ? 'gap-3 px-4 pb-28 pt-3 sm:px-6 sm:pb-32'
                                : isSignUp
                                  ? 'gap-1.5 px-4 pb-[4.75rem] pt-1 sm:gap-2 sm:px-6 sm:pb-20 md:pb-[4.5rem] lg:gap-2 lg:pb-12 lg:pt-2'
                                  : 'gap-6 px-4 pb-16 pt-6 sm:px-6'
                        }`}
                    >
                        {showCompactWatermark ? <TevuWatermark opacityClassName={watermarkOpacity} className="absolute left-0 top-1/2 w-[min(70vw,18rem)] -translate-y-1/2 lg:hidden" /> : null}
                        <LanguageDropdown className="absolute end-4 top-4 z-50 sm:end-6 sm:top-6" variant={compactViewport ? 'sign-in' : 'default'} />
                        <Link
                            href="/"
                            className={`mx-auto block w-max shrink-0 lg:hidden ${isSignIn ? 'mt-4 mb-8 pt-4 pb-6 sm:mt-5 sm:mb-10 sm:pt-5 sm:pb-8 md:mt-[55px]' : compactViewport ? 'mt-0 sm:mt-1' : 'mt-12 sm:mt-14'}`}
                        >
                            <TevuLockup
                                className={`max-w-full translate-x-[1.49px] md:max-w-none md:translate-x-[2.99px] ${isSignIn ? 'h-16 sm:h-20 md:h-24' : compactViewport ? 'h-14 md:h-[4rem]' : 'h-16 md:h-32'}`}
                            />
                        </Link>
                        <div className={`relative z-10 w-full max-w-[440px] ${isSignIn ? 'lg:mt-4' : compactViewport ? 'lg:mt-0 xl:mt-2' : 'lg:mt-16'}`}>
                            <div className={isSignIn ? 'mb-5' : compactViewport ? (isSignUp ? 'mb-2 md:mb-2.5' : 'mb-3 md:mb-4') : 'mb-10'}>
                                <h1
                                    className={`font-extrabold uppercase !leading-snug text-primary ${
                                        isSignUp
                                            ? 'text-xl md:text-2xl xl:text-3xl'
                                            : isSignIn
                                              ? 'text-3xl md:text-4xl'
                                              : 'text-3xl md:text-4xl'
                                    }`}
                                >
                                    {t(titleKey)}
                                </h1>
                                <p className={`font-bold leading-normal text-white-dark ${isSignUp ? 'text-sm md:text-[0.9375rem]' : 'text-base'}`}>{t(subtitleKey)}</p>
                            </div>
                            {children}
                            <div className={`${isSignIn ? 'mt-4' : compactViewport ? (isSignUp ? 'mt-2 md:mt-2.5' : 'mt-3 md:mt-4') : 'mt-8'} text-center dark:text-white`}>{footer}</div>
                        </div>
                        <p className={`absolute z-10 w-full text-center dark:text-white ${isSignIn ? 'bottom-8' : 'bottom-6'}`}>
                            © {year} Tevu. {t(copyrightKey)}
                        </p>
                    </div>
                </div>
            </div>
            {isSignIn ? (
                <AppVersionLabel className="pointer-events-none absolute inset-x-0 bottom-2 z-20 px-4 pb-[env(safe-area-inset-bottom)] text-[#0e1726]/70 dark:text-white" />
            ) : null}
        </div>
    );
};

export default AuthCover;