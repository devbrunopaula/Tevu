'use client';
import AccountAvatar from '@/components/account/account-avatar';
import { SetupAccountIndicator } from '@/components/account/setup-account-indicator';
import SignOutButton from '@/components/auth/sign-out-button';
import { TevuHorizontalLockup, TevuIcon } from '@/components/brand/tevu-mark';
import Dropdown from '@/components/dropdown';
import IconCalendar from '@/components/icon/icon-calendar';
import IconChatNotification from '@/components/icon/icon-chat-notification';
import IconEdit from '@/components/icon/icon-edit';
import IconLaptop from '@/components/icon/icon-laptop';
import IconLockDots from '@/components/icon/icon-lock-dots';
import IconLogin from '@/components/icon/icon-login';
import IconMail from '@/components/icon/icon-mail';
import IconMenu from '@/components/icon/icon-menu';
import IconMoon from '@/components/icon/icon-moon';
import IconSearch from '@/components/icon/icon-search';
import IconSun from '@/components/icon/icon-sun';
import IconSettings from '@/components/icon/icon-settings';
import IconXCircle from '@/components/icon/icon-x-circle';
import { useTranslation } from '@/components/i18n/use-translation';
import { navItems } from '@/components/layouts/nav-items';
import HeaderQuickAdd from '@/components/layouts/header-quick-add';
import TopbarNotices from '@/components/layouts/topbar-notices';
import { TrialStatusBanner } from '@/components/layouts/trial-status-banner';
import { PastDueBanner } from '@/components/billing/past-due-banner';
import { useSyncedAvatarUrl } from '@/lib/account/use-avatar-sync';
import { activeNavHref, canAccessPath, type AccountSummary } from '@/lib/auth/access';
import { isCoreSignedInRoute } from '@/lib/navigation/core-routes';
import type { TrialBannerModel } from '@/lib/billing/trial-banner';
import { isProfileLanguage } from '@/lib/account/settings';
import { saveAccountPreferences } from '@/lib/account/client-settings';
import { toast } from '@/lib/ui/toast';
import { saveProfileTheme } from '@/lib/theme/profile-theme';
import type { ThemePreference } from '@/lib/theme/preference';
import { IRootState } from '@/store';
import { toggleSidebar, toggleTheme } from '@/store/themeConfigSlice';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

const iconButtonClass = 'inline-flex shrink-0 items-center justify-center rounded-full bg-white-light/40 p-2 hover:bg-white-light/90 hover:text-primary dark:bg-dark/40 dark:hover:bg-dark/60';

const Header = ({ account, trial = null, pastDue = false, userId = null }: { account: AccountSummary | null; trial?: TrialBannerModel | null; pastDue?: boolean; userId?: string | null }) => {
    const pathname = usePathname();
    const dispatch = useDispatch();
    const router = useRouter();
    const { t, locale, setLocale: persistLocale } = useTranslation();
    const [search, setSearch] = useState(false);
    const avatarUrl = useSyncedAvatarUrl(account?.avatarUrl);

    useEffect(() => {
        const selector = document.querySelector('ul.horizontal-menu a[href="' + activeNavHref(window.location.pathname) + '"]');
        if (!selector) {
            return;
        }
        document.querySelectorAll('ul.horizontal-menu a.active').forEach((element) => element.classList.remove('active'));
        selector.classList.add('active');
    }, [pathname]);

    const isRtl = useSelector((state: IRootState) => state.themeConfig.rtlClass) === 'rtl';
    const themeConfig = useSelector((state: IRootState) => state.themeConfig);

    const setLocale = (flag: string) => {
        if (!isProfileLanguage(flag)) {
            persistLocale(flag);
            return;
        }
        const previous = isProfileLanguage(locale) ? locale : 'en';
        persistLocale(flag);
        void saveAccountPreferences({ language: flag }).then((result) => {
            if (!result.ok) {
                persistLocale(previous);
                toast.error(result.error ?? 'Could not save language preference.');
                return;
            }
            router.refresh();
        });
    };

    const onSearch = (event: FormEvent) => {
        event.preventDefault();
        setSearch(false);
    };

    const visibleNav = navItems.filter((item) => account && canAccessPath(account.role, item.href));

    const chooseTheme = (theme: ThemePreference) => {
        const previous = themeConfig.theme;
        dispatch(toggleTheme(theme));
        void saveProfileTheme(theme).then((result) => {
            if (!result.ok) {
                dispatch(toggleTheme(previous));
                return;
            }
            router.refresh();
        });
    };

    return (
        <header className={`z-40 min-w-0 max-w-full ${themeConfig.semidark && themeConfig.menu === 'horizontal' ? 'dark' : ''}`}>
            <div className="shadow-sm">
                <div className="relative flex w-full min-w-0 max-w-full items-center justify-between bg-white px-5 py-2.5 dark:bg-black">
                    <div className="horizontal-logo flex shrink-0 items-center justify-between ltr:mr-2 rtl:ml-2 lg:hidden">
                        <Link href="/" className="main-logo flex shrink-0 items-center">
                            <TevuIcon className="h-8 w-8 flex-none md:hidden ltr:-ml-1 rtl:-mr-1" />
                            <span className="hidden shrink-0 md:inline-flex">
                                <TevuHorizontalLockup className="h-9 w-auto flex-none transition-all duration-300" />
                            </span>
                        </Link>
                        <button
                            type="button"
                            className={`collapse-icon flex flex-none shrink-0 rounded-full bg-white-light/40 p-2 hover:bg-white-light/90 hover:text-primary ltr:ml-2 rtl:mr-2 dark:bg-dark/40 dark:text-[#d0d2d6] dark:hover:bg-dark/60 dark:hover:text-primary ${themeConfig.hideLeftNav ? '' : 'lg:hidden'}`}
                            onClick={() => {
                                dispatch(toggleSidebar());
                            }}
                            aria-label={themeConfig.hideLeftNav ? 'Show navigation' : 'Open menu'}
                        >
                            <IconMenu className="h-5 w-5" />
                        </button>
                    </div>

                    <div className="hidden shrink-0 sm:block ltr:mr-2 rtl:ml-2">
                        <ul className="flex items-center space-x-2 rtl:space-x-reverse dark:text-[#d0d2d6]">
                            <li>
                                <button type="button" className={iconButtonClass} aria-label={t('calendar')} data-topbar-item="calendar">
                                    <IconCalendar />
                                </button>
                            </li>
                            <li>
                                <button type="button" className={iconButtonClass} aria-label={t('todo_list')} data-topbar-item="todo">
                                    <IconEdit />
                                </button>
                            </li>
                            <li>
                                <button type="button" className={iconButtonClass} aria-label={t('chat')} data-topbar-item="chat">
                                    <IconChatNotification />
                                </button>
                            </li>
                        </ul>
                    </div>

                    <div className="flex min-w-0 flex-none items-center justify-end gap-1.5 dark:text-[#d0d2d6] ltr:ml-auto rtl:mr-auto sm:flex-1 sm:justify-start sm:gap-2 sm:ltr:ml-0 sm:rtl:mr-0">
                        <div className="flex w-auto min-w-0 items-center ltr:mr-auto rtl:ml-auto md:max-w-56">
                            <div className="min-w-0 md:w-full md:max-w-56">
                                <form
                                    className={`${search ? '!block' : ''} absolute inset-x-0 top-1/2 z-30 mx-4 hidden -translate-y-1/2 sm:relative sm:top-0 sm:z-auto sm:mx-0 sm:block sm:w-56 sm:min-w-0 sm:translate-y-0 md:w-full`}
                                    onSubmit={onSearch}
                                >
                                    <div className="relative">
                                        <input
                                            type="text"
                                            className="peer form-input w-full bg-gray-100 placeholder:tracking-widest ltr:pl-9 ltr:pr-9 rtl:pl-9 rtl:pr-9 dark:bg-[#121e32] sm:bg-transparent dark:sm:bg-transparent ltr:sm:pr-4 rtl:sm:pl-4"
                                            placeholder={`${t('search')}...`}
                                            aria-label={t('search')}
                                            data-topbar-item="search"
                                        />
                                        <button
                                            type="button"
                                            className="absolute inset-0 flex h-9 w-9 items-center justify-center appearance-none peer-focus:text-primary ltr:right-auto rtl:left-auto"
                                        >
                                            <IconSearch />
                                        </button>
                                        <button type="button" className="absolute top-1/2 block -translate-y-1/2 hover:opacity-80 ltr:right-2 rtl:left-2 sm:hidden" onClick={() => setSearch(false)}>
                                            <IconXCircle />
                                        </button>
                                    </div>
                                </form>
                                <button
                                    type="button"
                                    onClick={() => setSearch(!search)}
                                    className="search_btn inline-flex shrink-0 items-center justify-center rounded-full bg-white-light/40 p-2 hover:bg-white-light/90 dark:bg-dark/40 dark:hover:bg-dark/60 sm:hidden"
                                    aria-label={t('search')}
                                    data-topbar-item="search-toggle"
                                >
                                    <IconSearch className="mx-auto h-4.5 w-4.5 dark:text-[#d0d2d6]" />
                                </button>
                            </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                            <HeaderQuickAdd />
                            <div className="shrink-0">
                                {themeConfig.theme === 'light' ? (
                                    <button className={iconButtonClass} onClick={() => chooseTheme('dark')} aria-label="Use dark mode" data-topbar-item="theme">
                                        <IconSun />
                                    </button>
                                ) : null}
                                {themeConfig.theme === 'dark' && (
                                    <button className={iconButtonClass} onClick={() => chooseTheme('system')} aria-label="Use system theme" data-topbar-item="theme">
                                        <IconMoon />
                                    </button>
                                )}
                                {themeConfig.theme === 'system' && (
                                    <button className={iconButtonClass} onClick={() => chooseTheme('light')} aria-label="Use light mode" data-topbar-item="theme">
                                        <IconLaptop />
                                    </button>
                                )}
                            </div>
                            <div className="dropdown shrink-0">
                                <Dropdown
                                    offset={[0, 8]}
                                    placement={`${isRtl ? 'bottom-start' : 'bottom-end'}`}
                                    btnClassName={iconButtonClass}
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
                                                        className={`flex w-full rounded-lg hover:text-primary ${locale === item.code ? 'bg-primary/10 text-primary' : ''}`}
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
                            <TopbarNotices role={account?.role ?? null} />
                            <div className="dropdown flex shrink-0">
                                <Dropdown
                                    offset={[0, 8]}
                                    placement={`${isRtl ? 'bottom-start' : 'bottom-end'}`}
                                    btnClassName="group relative block"
                                    button={
                                        <span className="relative inline-flex">
                                            <AccountAvatar name={account?.name ?? ''} src={avatarUrl} userId={userId} className="h-9 w-9 rounded-full text-sm saturate-50 group-hover:saturate-100" />
                                            <SetupAccountIndicator />
                                            <span className="sr-only">{account?.name ?? t('account')}</span>
                                        </span>
                                    }
                                >
                                    <ul className="w-[230px] !py-0 font-semibold text-dark dark:text-white-dark dark:text-white-light/90">
                                        <li>
                                            <div className="flex items-center px-4 py-4">
                                                <AccountAvatar name={account?.name ?? ''} src={avatarUrl} userId={userId} className="h-10 w-10 shrink-0 rounded-md text-sm" />
                                                <div className="min-w-0 ltr:pl-4 rtl:pr-4">
                                                    <h4 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base">
                                                        <span className="truncate">{account?.name ?? t('account')}</span>
                                                        {account ? (
                                                            <span className="rounded bg-success-light px-1 text-xs font-semibold text-success dark:bg-success-dark-light dark:text-success">
                                                                {account.roleLabel}
                                                            </span>
                                                        ) : null}
                                                    </h4>
                                                    <p className="truncate text-xs font-normal text-black/60 dark:text-dark-light/60">{account?.email ?? t('not_signed_in')}</p>
                                                </div>
                                            </div>
                                        </li>
                                        <li>
                                            <Link href="/apps/mailbox" className="dark:hover:text-white" data-topbar-item="inbox">
                                                <IconMail className="h-4.5 w-4.5 shrink-0 ltr:mr-2 rtl:ml-2" />
                                                {t('inbox')}
                                            </Link>
                                        </li>
                                        <li>
                                            <Link href="/users/profile" className="dark:hover:text-white" data-topbar-item="settings">
                                                <IconSettings className="h-4.5 w-4.5 shrink-0 ltr:mr-2 rtl:ml-2" />
                                                {t('settings')}
                                            </Link>
                                        </li>
                                        <li>
                                            <button type="button" className="dark:hover:text-white" data-topbar-item="lock-screen">
                                                <IconLockDots className="h-4.5 w-4.5 shrink-0 ltr:mr-2 rtl:ml-2" />
                                                {t('lock_screen')}
                                            </button>
                                        </li>
                                        <li className="border-t border-white-light dark:border-white-light/10">
                                            {account ? (
                                                <SignOutButton className="!py-3 text-danger" iconClassName="h-4.5 w-4.5 shrink-0 rotate-90 ltr:mr-2 rtl:ml-2" />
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
                </div>

                <TrialStatusBanner trial={trial} />
                {pastDue ? (
                    <div className="px-3 pt-3 sm:px-4">
                        <PastDueBanner compact />
                    </div>
                ) : null}

                <ul className="horizontal-menu hidden border-t border-[#ebedf2] bg-white px-6 py-1.5 font-semibold text-black rtl:space-x-reverse dark:border-[#191e3a] dark:bg-black dark:text-white-dark lg:space-x-1.5 xl:space-x-8">
                    {visibleNav.map((item) => (
                        <li key={item.href} className="menu nav-item relative">
                            <Link href={item.href} className="nav-link" prefetch={isCoreSignedInRoute(item.href) ? true : undefined}>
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
