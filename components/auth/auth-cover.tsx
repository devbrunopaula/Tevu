'use client';

import { TevuLockup, TevuLockupOnDark } from '@/components/brand/tevu-mark';
import { useTranslation } from '@/components/i18n/use-translation';
import LanguageDropdown from '@/components/language-dropdown';
import Link from 'next/link';
import React, { ReactNode } from 'react';

type AuthCoverProps = {
    titleKey: string;
    subtitleKey: string;
    illustration: string;
    illustrationAlt: string;
    children: ReactNode;
    footer: ReactNode;
    /**
     * `panel` keeps the large mark on desktop, iPad landscape, and iPad portrait.
     * Phone widths stay clear. `none` removes it on every viewport.
     * `default` keeps the previous mark.
     */
    watermark?: 'default' | 'panel' | 'none';
};

const watermarkSrc = '/brand/tevu-logo/tevu-app-icon-dark-1024-transparent.png';

function TevuWatermark({ className, opacityClassName }: { className: string; opacityClassName: string }) {
    return <img src={watermarkSrc} alt="" aria-hidden="true" className={`pointer-events-none select-none ${opacityClassName} ${className}`} />;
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

const AuthCover = ({ titleKey, subtitleKey, illustration, illustrationAlt, children, footer, watermark = 'default' }: AuthCoverProps) => {
    const { t } = useTranslation();
    const year = new Date().getFullYear();
    const showPanelWatermark = watermark !== 'none';
    const showCompactWatermark = watermark === 'default';
    const watermarkOpacity = watermark === 'panel' ? 'opacity-[0.136] xl:opacity-[0.0952]' : 'opacity-20';

    return (
        <div className="relative min-h-dvh w-full max-w-full overflow-x-clip">
            <div className="absolute inset-0">
                <img src="/assets/images/auth/bg-gradient.png" alt="" className="h-full w-full object-cover" />
            </div>
            <div className="relative flex min-h-dvh w-full max-w-full items-center justify-center bg-[url(/assets/images/auth/map.png)] bg-cover bg-center bg-no-repeat px-6 py-10 dark:bg-[#060818] sm:px-16 lg:py-4 xl:py-10">
                <div className="pointer-events-none absolute inset-0 overflow-hidden">
                    <img src="/assets/images/auth/coming-soon-object1.png" alt="" className="absolute left-0 top-1/2 h-full max-h-[893px] w-auto max-w-[40vw] -translate-y-1/2" />
                    <img src="/assets/images/auth/coming-soon-object2.png" alt="" className="absolute left-24 top-0 h-40 w-auto max-w-[30vw] md:left-[30%]" />
                    <img src="/assets/images/auth/coming-soon-object3.png" alt="" className="absolute right-0 top-0 h-[300px] w-auto max-w-[45vw]" />
                    <img src="/assets/images/auth/polygon-object.svg" alt="" className="absolute bottom-0 end-[28%] max-w-[40vw]" />
                </div>
                <div className="relative flex w-full min-w-0 max-w-[1502px] flex-col justify-between overflow-hidden rounded-md bg-white/60 backdrop-blur-lg dark:bg-black/50 lg:h-[calc(100dvh-2rem)] lg:max-h-[calc(100dvh-2rem)] lg:min-h-0 lg:flex-row lg:gap-10 xl:h-auto xl:max-h-none xl:min-h-[758px] xl:gap-0">
                    <div className="relative hidden w-full min-w-0 items-center justify-center overflow-hidden bg-[linear-gradient(225deg,rgba(239,18,98,1)_0%,rgba(67,97,238,1)_100%)] p-5 lg:inline-flex lg:max-w-[835px] xl:-ms-28 ltr:xl:skew-x-[14deg] rtl:xl:skew-x-[-14deg]">
                        <div className="pointer-events-none absolute inset-0 ltr:xl:-skew-x-[14deg] rtl:xl:skew-x-[14deg]">
                            {showPanelWatermark ? (
                                <TevuWatermark opacityClassName={watermarkOpacity} className="absolute left-1/2 top-1/2 w-[min(78%,32rem)] -translate-x-1/2 -translate-y-1/2" />
                            ) : null}
                        </div>
                        <div className="absolute inset-y-0 w-8 from-primary/10 via-transparent to-transparent ltr:-right-10 ltr:bg-gradient-to-r rtl:-left-10 rtl:bg-gradient-to-l xl:w-16 ltr:xl:-right-20 rtl:xl:-left-20"></div>
                        <div className="relative z-10 w-full min-w-0 ltr:xl:-skew-x-[14deg] rtl:xl:skew-x-[14deg]">
                            <Link href="/" className="ms-10 block w-max max-w-[calc(100%-2.5rem)] xl:ms-[9.5rem]">
                                <TevuLockupOnDark className="h-32 max-w-full" />
                            </Link>
                            <div className="mt-24 hidden w-full min-w-0 max-w-[430px] lg:block">
                                <img src={illustration} alt={illustrationAlt} className="h-auto w-full max-w-full" />
                            </div>
                        </div>
                    </div>
                    <div className="relative flex w-full min-w-0 flex-col items-center justify-center gap-6 overflow-hidden px-4 pb-16 pt-6 sm:px-6 lg:max-w-[667px]">
                        {watermark === 'panel' ? (
                            <TevuWatermark
                                opacityClassName="opacity-[0.136]"
                                className="absolute left-1/2 top-1/2 z-0 hidden w-[min(62%,22rem)] -translate-x-1/2 -translate-y-1/2 md:block lg:hidden"
                            />
                        ) : null}
                        {showCompactWatermark ? <TevuWatermark opacityClassName={watermarkOpacity} className="absolute left-0 top-1/2 w-[min(70vw,18rem)] -translate-y-1/2 lg:hidden" /> : null}
                        <div className="relative z-50 flex w-full max-w-[440px] items-center gap-2 lg:absolute lg:end-6 lg:top-6 lg:max-w-full">
                            <Link href="/" className="block w-max max-w-[calc(100%-4.5rem)] lg:hidden">
                                <TevuLockup className="h-16 max-w-full md:h-32 md:max-w-none md:-ml-[12.8px]" />
                            </Link>
                            <LanguageDropdown className="ms-auto w-max shrink-0" />
                        </div>
                        <div className="relative z-10 w-full max-w-[440px] lg:mt-16">
                            <div className="mb-10">
                                <h1 className="text-3xl font-extrabold uppercase !leading-snug text-primary md:text-4xl">{t(titleKey)}</h1>
                                <p className="text-base font-bold leading-normal text-white-dark">{t(subtitleKey)}</p>
                            </div>
                            {children}
                            <div className="mt-8 text-center dark:text-white">{footer}</div>
                        </div>
                        <p className="absolute bottom-6 z-10 w-full text-center dark:text-white">
                            © {year} Tevu. {t('all_rights_reserved')}
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AuthCover;
