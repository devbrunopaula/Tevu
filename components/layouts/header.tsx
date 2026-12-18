'use client';
import RoleBadge from '@/components/auth/role-badge';
import SignOutButton from '@/components/auth/sign-out-button';
import { TevuIcon, TevuWordmark } from '@/components/brand/tevu-mark';
import Dropdown from '@/components/dropdown';
import IconBell from '@/components/icon/icon-bell';
import IconInfoCircle from '@/components/icon/icon-info-circle';
import IconLaptop from '@/components/icon/icon-laptop';
import IconLogin from '@/components/icon/icon-login';
import IconMenu from '@/components/icon/icon-menu';
import IconMoon from '@/components/icon/icon-moon';
import IconSearch from '@/components/icon/icon-search';
import IconSettings from '@/components/icon/icon-settings';
import IconSun from '@/components/icon/icon-sun';
import IconUser from '@/components/icon/icon-user';
import IconXCircle from '@/components/icon/icon-x-circle';
import { navItems } from '@/components/layouts/nav-items';
import { canAccessPath, type AccountSummary } from '@/lib/auth/access';
import { useTranslation } from '@/components/i18n/use-translation';
import { IRootState } from '@/store';
import { toggleSidebar, toggleTheme } from '@/store/themeConfigSlice';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

const Header = ({ account }: { account: AccountSummary | null }) => {
    const pathname = usePathname();
    const dispatch = useDispatch();
    const router = useRouter();
    const { t, locale, setLocale: persistLocale } = useTranslation();
    const [search, setSearch] = useState(false);

    useEffect(() => {
        const selector = document.querySelector('ul.horizontal-menu a[href="' + window.location.pathname + '"]');
        if (!selector) {
            return;
        }
        document.querySelectorAll('ul.horizontal-menu a.active').forEach((element) => element.classList.remove('active'));
        selector.classList.add('active');
    }, [pathname]);

    const isRtl = useSelector((state: IRootState) => state.themeConfig.rtlClass) === 'rtl';
    const themeConfig = useSelector((state: IRootState) => state.themeConfig);

    const setLocale = (flag: string) => {
        persistLocale(flag);
        router.refresh();
    };

    const onSearch = (event: FormEvent) => {
        event.preventDefault();
        setSearch(false);
    };

    const visibleNav = navItems.filter((item) => account && canAccessPath(account.role, item.href));

    return (
        <header className={`z-40 ${themeConfig.semidark && themeConfig.menu === 'horizontal' ? 'dark' : ''}`}>
            <div className="shadow-sm">
                <div className="relative flex w-full min-w-0 items-center bg-white px-5 py-2.5 dark:bg-black">
                    <div className="horizontal-logo flex items-center justify-between ltr:mr-2 rtl:ml-2 lg:hidden">
                        <Link href="/" className="main-logo flex shrink-0 items-center">
                            <TevuIcon className="inline w-8 flex-none ltr:-ml-1 rtl:-mr-1" />
                            <span className="hidden align-middle transition-all duration-300 ltr:ml-1.5 rtl:mr-1.5 md:inline">
                                <TevuWordmark className="h-9" />
                            </span>
                        </Link>
                        <button
                            type="button"
                            className="collapse-icon flex flex-none rounded-full bg-white-light/40 p-2 hover:bg-white-light/90 hover:text-primary ltr:ml-2 rtl:mr-2 dark:bg-dark/40 dark:text-[#d0d2d6] dark:hover:bg-dark/60 dark:hover:text-primary lg:hidden"
                            onClick={() => dispatch(toggleSidebar())}
                            aria-label="Open menu"
                        >
                            <IconMenu className="h-5 w-5" />
                        </button>
                    </div>

                    <div className="flex min-w-0 items-center space-x-1.5 ltr:ml-auto rtl:mr-auto rtl:space-x-reverse dark:text-[#d0d2d6] sm:flex-1 ltr:sm:ml-0 sm:rtl:mr-0 lg:space-x-2">
                        <div className="min-w-0 sm:flex-1 sm:ltr:mr-auto sm:rtl:ml-auto">
                            <form
                                className={`${search && '!block'} absolute inset-x-0 top-1/2 z-10 mx-4 hidden -translate-y-1/2 sm:relative sm:top-0 sm:mx-0 sm:block sm:translate-y-0`}
                                onSubmit={onSearch}
                            >
                                <div className="relative">
                                    <input
                                        type="text"
                                        className="peer form-input w-full min-w-0 bg-gray-100 placeholder:tracking-widest ltr:pl-9 ltr:pr-9 rtl:pl-9 rtl:pr-9 sm:max-w-xs sm:bg-transparent ltr:sm:pr-4 rtl:sm:pl-4"
                                        placeholder={`${t('search')}...`}
                                        aria-label={t('search')}
                                    />
                                    <button type="button" className="absolute inset-0 h-9 w-9 appearance-none peer-focus:text-primary ltr:right-auto rtl:left-auto">
                                        <IconSearch className="mx-auto" />
                                    </button>
                                    <button type="button" className="absolute top-1/2 block -translate-y-1/2 hover:opacity-80 ltr:right-2 rtl:left-2 sm:hidden" onClick={() => setSearch(false)}>
                                        <IconXCircle />
                                    </button>
                                </div>
                            </form>
                            <button
                                type="button"
                                onClick={() => setSearch(!search)}
                                className="search_btn rounded-full bg-white-light/40 p-2 hover:bg-white-light/90 dark:bg-dark/40 dark:hover:bg-dark/60 sm:hidden"
                                aria-label={t('search')}
                            >
                                <IconSearch className="mx-auto h-4.5 w-4.5 dark:text-[#d0d2d6]" />
                            </button>
                        </div>
                        <div>
                            {themeConfig.theme === 'light' ? (
                                <button
                                    className="flex items-center rounded-full bg-white-light/40 p-2 hover:bg-white-light/90 hover:text-primary dark:bg-dark/40 dark:hover:bg-dark/60"
                                    onClick={() => dispatch(toggleTheme('dark'))}
                                    aria-label="Use dark mode"
                                >
                                    <IconSun />
                                </button>
                            ) : null}
                            {themeConfig.theme === 'dark' && (
                                <button
                                    className="flex items-center rounded-full bg-white-light/40 p-2 hover:bg-white-light/90 hover:text-primary dark:bg-dark/40 dark:hover:bg-dark/60"
                                    onClick={() => dispatch(toggleTheme('system'))}
                                    aria-label="Use system theme"
                                >
                                    <IconMoon />
                                </button>
                            )}
                            {themeConfig.theme === 'system' && (
                                <button
                                    className="flex items-center rounded-full bg-white-light/40 p-2 hover:bg-white-light/90 hover:text-primary dark:bg-dark/40 dark:hover:bg-dark/60"
                                    onClick={() => dispatch(toggleTheme('light'))}
                                    aria-label="Use light mode"
                                >
                                    <IconLaptop />
                                </button>
                            )}
                        </div>
                        <div className="dropdown shrink-0">
                            <Dropdown
                                offset={[0, 8]}
                                placement={`${isRtl ? 'bottom-start' : 'bottom-end'}`}
                                btnClassName="block p-2 rounded-full bg-white-light/40 dark:bg-dark/40 hover:text-primary hover:bg-white-light/90 dark:hover:bg-dark/60"
                                button={
                                    locale ? (
                                        <img className="h-5 w-5 rounded-full object-cover" src={`/assets/images/flags/${locale.toUpperCase()}.svg`} alt={locale} />
                                    ) : (
                                        <span className="text-xs font-bold">EN</span>
                                    )
                                }
                            >
                                <ul className="grid w-[280px] grid-cols-2 gap-2 !px-2 font-semibold text-dark dark:text-white-dark dark:text-white-light/90">
                                    {themeConfig.languageList.map((item: { code: string; name: string }) => {
                                        return (
                                            <li key={item.code}>
                                                <button
                                                    type="button"
                                                    className={`flex w-full hover:text-primary ${locale === item.code ? 'bg-primary/10 text-primary' : ''}`}
                                                    onClick={() => setLocale(item.code)}
                                                >
                                                    <img src={`/assets/images/flags/${item.code.toUpperCase()}.svg`} alt="" className="h-5 w-5 rounded-full object-cover" />
                                                    <span className="ltr:ml-3 rtl:mr-3">{item.name}</span>
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </Dropdown>
                        </div>
                        <div className="dropdown shrink-0">
                            <Dropdown
                                offset={[0, 8]}
                                placement={`${isRtl ? 'bottom-start' : 'bottom-end'}`}
                                btnClassName="relative block p-2 rounded-full bg-white-light/40 dark:bg-dark/40 hover:text-primary hover:bg-white-light/90 dark:hover:bg-dark/60"
                                button={<IconBell />}
                            >
                                <ul className="w-[300px] divide-y !py-0 text-dark dark:divide-white/10 dark:text-white-dark sm:w-[350px]">
                                    <li onClick={(event) => event.stopPropagation()}>
                                        <div className="flex items-center justify-between px-4 py-2 font-semibold">
                                            <h4 className="text-lg">{t('notifications')}</h4>
                                        </div>
                                    </li>
                                    <li onClick={(event) => event.stopPropagation()}>
                                        <button type="button" className="!grid min-h-[200px] place-content-center text-lg hover:!bg-transparent">
                                            <div className="mx-auto mb-4 rounded-full ring-4 ring-primary/30">
                                                <IconInfoCircle fill={true} className="h-10 w-10 text-primary" />
                                            </div>
                                            {t('no_notifications')}
                                        </button>
                                    </li>
                                </ul>
                            </Dropdown>
                        </div>
                        <div className="dropdown flex shrink-0">
                            <Dropdown
                                offset={[0, 8]}
                                placement={`${isRtl ? 'bottom-start' : 'bottom-end'}`}
                                btnClassName="relative group block"
                                button={
                                    <span className="flex items-center gap-2">
                                        {account ? <span className="hidden max-w-[9rem] truncate text-sm font-semibold sm:block">{account.name}</span> : null}
                                        <span className="grid h-9 w-9 place-content-center rounded-full bg-white-light text-primary dark:bg-dark/40">
                                            <IconUser className="h-5 w-5" />
                                        </span>
                                    </span>
                                }
                            >
                                <ul className="w-[260px] !py-0 font-semibold text-dark dark:text-white-dark dark:text-white-light/90">
                                    <li>
                                        <div className="flex items-center px-4 py-4">
                                            <span className="grid h-10 w-10 shrink-0 place-content-center rounded-md bg-primary/10 text-primary">
                                                <IconUser className="h-5 w-5" />
                                            </span>
                                            <div className="min-w-0 ltr:pl-4 rtl:pr-4">
                                                <h4 className="truncate text-base">{account?.name ?? t('account')}</h4>
                                                <p className="truncate text-xs font-normal text-black/60 dark:text-dark-light/60">{account?.email ?? t('not_signed_in')}</p>
                                                {account ? (
                                                    <div className="mt-2">
                                                        <RoleBadge label={account.roleLabel} />
                                                    </div>
                                                ) : null}
                                            </div>
                                        </div>
                                    </li>
                                    {account && canAccessPath(account.role, '/settings') ? (
                                        <li>
                                            <Link href="/settings" className="dark:hover:text-white">
                                                <IconSettings className="h-4.5 w-4.5 shrink-0 ltr:mr-2 rtl:ml-2" />
                                                {t('settings')}
                                            </Link>
                                        </li>
                                    ) : null}
                                    <li className="border-t border-white-light dark:border-white-light/10">
                                        {account ? (
                                            <SignOutButton className="!py-3 text-primary" />
                                        ) : (
                                            <Link href="/auth/login" className="!py-3 text-primary">
                                                <IconLogin className="h-4.5 w-4.5 shrink-0 ltr:mr-2 rtl:ml-2" />
                                                {t('sign_in')}
                                            </Link>
                                        )}
                                    </li>
                                </ul>
                            </Dropdown>
                        </div>
                    </div>
                </div>

                <ul className="horizontal-menu hidden border-t border-[#ebedf2] bg-white px-6 py-1.5 font-semibold text-black rtl:space-x-reverse dark:border-[#191e3a] dark:bg-black dark:text-white-dark lg:space-x-1.5 xl:space-x-8">
                    {visibleNav.map((item) => (
                        <li key={item.href} className="menu nav-item relative">
                            <Link href={item.href} className="nav-link">
                                <div className="flex items-center">
                                    <item.Icon className="h-5 w-5 shrink-0" />
                                    <span className="px-1">{t(item.key)}</span>
                                </div>
                            </Link>
                        </li>
                    ))}
                </ul>
            </div>
        </header>
    );
};

export default Header;
