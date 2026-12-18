import LanguageDropdown from '@/components/language-dropdown';
import Link from 'next/link';
import React, { ReactNode } from 'react';

type AuthCoverProps = {
    title: string;
    subtitle: string;
    illustration: string;
    illustrationAlt: string;
    children: ReactNode;
    footer: ReactNode;
};

const AuthCover = ({ title, subtitle, illustration, illustrationAlt, children, footer }: AuthCoverProps) => {
    return (
        <div>
            <div className="absolute inset-0">
                <img src="/assets/images/auth/bg-gradient.png" alt="" className="h-full w-full object-cover" />
            </div>
            <div className="relative flex min-h-screen items-center justify-center bg-[url(/assets/images/auth/map.png)] bg-cover bg-center bg-no-repeat px-6 py-10 dark:bg-[#060818] sm:px-16">
                <img src="/assets/images/auth/coming-soon-object1.png" alt="" className="absolute left-0 top-1/2 h-full max-h-[893px] -translate-y-1/2" />
                <img src="/assets/images/auth/coming-soon-object2.png" alt="" className="absolute left-24 top-0 h-40 md:left-[30%]" />
                <img src="/assets/images/auth/coming-soon-object3.png" alt="" className="absolute right-0 top-0 h-[300px]" />
                <img src="/assets/images/auth/polygon-object.svg" alt="" className="absolute bottom-0 end-[28%]" />
                <div className="relative flex w-full max-w-[1502px] flex-col justify-between overflow-hidden rounded-md bg-white/60 backdrop-blur-lg dark:bg-black/50 lg:min-h-[758px] lg:flex-row lg:gap-10 xl:gap-0">
                    <div className="relative hidden w-full items-center justify-center bg-[linear-gradient(225deg,rgba(239,18,98,1)_0%,rgba(67,97,238,1)_100%)] p-5 lg:inline-flex lg:max-w-[835px] xl:-ms-28 ltr:xl:skew-x-[14deg] rtl:xl:skew-x-[-14deg]">
                        <div className="absolute inset-y-0 w-8 from-primary/10 via-transparent to-transparent ltr:-right-10 ltr:bg-gradient-to-r rtl:-left-10 rtl:bg-gradient-to-l xl:w-16 ltr:xl:-right-20 rtl:xl:-left-20"></div>
                        <div className="ltr:xl:-skew-x-[14deg] rtl:xl:skew-x-[14deg]">
                            <Link href="/" className="ms-10 flex items-center gap-3 text-white">
                                <img src="/assets/images/logo.svg" alt="" className="h-12 w-12" />
                                <span className="text-4xl font-extrabold tracking-tight">Dashve</span>
                            </Link>
                            <p className="ms-10 mt-4 max-w-sm text-lg font-semibold leading-snug text-white">Dashve — built for Landstar BCOs</p>
                            <div className="mt-24 hidden w-full max-w-[430px] lg:block">
                                <img src={illustration} alt={illustrationAlt} className="w-full" />
                            </div>
                        </div>
                    </div>
                    <div className="relative flex w-full flex-col items-center justify-center gap-6 px-4 pb-16 pt-6 sm:px-6 lg:max-w-[667px]">
                        <div className="flex w-full max-w-[440px] items-center gap-2 lg:absolute lg:end-6 lg:top-6 lg:max-w-full">
                            <Link href="/" className="flex items-center gap-2 lg:hidden">
                                <img src="/assets/images/logo.svg" alt="" className="w-8" />
                                <span className="text-xl font-extrabold text-black dark:text-white">Dashve</span>
                            </Link>
                            <LanguageDropdown className="ms-auto w-max" />
                        </div>
                        <div className="w-full max-w-[440px] lg:mt-16">
                            <div className="mb-10">
                                <p className="mb-2 text-sm font-semibold text-primary lg:hidden">Dashve — built for Landstar BCOs</p>
                                <h1 className="text-3xl font-extrabold uppercase !leading-snug text-primary md:text-4xl">{title}</h1>
                                <p className="text-base font-bold leading-normal text-white-dark">{subtitle}</p>
                            </div>
                            {children}
                            <div className="mt-8 text-center dark:text-white">{footer}</div>
                        </div>
                        <p className="absolute bottom-6 w-full text-center dark:text-white">© {new Date().getFullYear()} Dashve. All rights reserved.</p>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AuthCover;
