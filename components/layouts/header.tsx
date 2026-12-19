'use client';
import AccountAvatar from '@/components/account/account-avatar';
import SignOutButton from '@/components/auth/sign-out-button';
import { TevuIcon, TevuWordmark } from '@/components/brand/tevu-mark';
import Dropdown from '@/components/dropdown';
import IconArrowLeft from '@/components/icon/icon-arrow-left';
import IconBellBing from '@/components/icon/icon-bell-bing';
import IconCalendar from '@/components/icon/icon-calendar';
import IconChatNotification from '@/components/icon/icon-chat-notification';
import IconEdit from '@/components/icon/icon-edit';
import IconInfoCircle from '@/components/icon/icon-info-circle';
import IconLaptop from '@/components/icon/icon-laptop';
import IconLockDots from '@/components/icon/icon-lock-dots';
import IconLogin from '@/components/icon/icon-login';
import IconMail from '@/components/icon/icon-mail';
import IconMailDot from '@/components/icon/icon-mail-dot';
import IconMenu from '@/components/icon/icon-menu';
import IconMoon from '@/components/icon/icon-moon';
import IconSearch from '@/components/icon/icon-search';
import IconSun from '@/components/icon/icon-sun';
import IconUser from '@/components/icon/icon-user';
import IconXCircle from '@/components/icon/icon-x-circle';
import { useTranslation } from '@/components/i18n/use-translation';
import { navItems } from '@/components/layouts/nav-items';
import { TrialStatusBanner } from '@/components/layouts/trial-status-banner';
import { activeNavHref, canAccessPath, type AccountSummary } from '@/lib/auth/access';
import type { TrialBannerModel } from '@/lib/billing/trial-banner';
import { saveHideLeftNav } from '@/lib/account/client-settings';
import { initialsFromName } from '@/lib/account/settings';
import { isProfileLanguage } from '@/lib/account/settings';
import { saveAccountPreferences } from '@/lib/account/client-settings';
import { saveProfileTheme } from '@/lib/theme/profile-theme';
import type { ThemePreference } from '@/lib/theme/preference';
import { IRootState } from '@/store';
import { setHideLeftNav, toggleSidebar, toggleTheme } from '@/store/themeConfigSlice';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

const iconButtonClass = 'inline-flex shrink-0 items-center justify-center rounded-full bg-white-light/40 p-2 hover:bg-white-light/90 hover:text-primary dark:bg-dark/40 dark:hover:bg-dark/60';

/**
 * Vristo demo copy. These four messages and three notifications are the template's
 * sample list, not the signed-in user's mail or alerts.
 */
const SAMPLE_MESSAGES = [
    { id: 1, tone: 'success', title: 'Congratulations!', message: 'Your OS has been updated.', time: '1hr' },
    { id: 2, tone: 'info', title: 'Did you know?', message: 'You can switch between artboards.', time: '2hr' },
    { id: 3, tone: 'danger', title: 'Something went wrong!', message: 'Send Reposrt', time: '2days' },
    { id: 4, tone: 'warning', title: 'Warning', message: 'Your password strength is low.', time: '5days' },
] as const;

const SAMPLE_NOTIFICATIONS = [
    { id: 1, name: 'John Doe', message: 'invite you to Prototyping', time: '45 min ago' },
    { id: 2, name: 'Adam Nolan', message: 'mentioned you to UX Basics', time: '9h Ago' },
    { id: 3, name: 'Anna Morgan', message: 'Upload a file', time: '9h Ago' },
] as const;

const TONE_CLASS: Record<(typeof SAMPLE_MESSAGES)[number]['tone'], string> = {
    success: 'bg-success-light text-success dark:bg-success dark:text-success-light',
    info: 'bg-info-light text-info dark:bg-info dark:text-info-light',
    danger: 'bg-danger-light text-danger dark:bg-danger dark:text-danger-light',
    warning: 'bg-warning-light text-warning dark:bg-warning dark:text-warning-light',
};

const Header = ({ account, trial = null }: { account: AccountSummary | null; trial?: TrialBannerModel | null }) => {
    const pathname = usePathname();
    const dispatch = useDispatch();
    const router = useRouter();
    const { t, locale, setLocale: persistLocale } = useTranslation();
    const [search, setSearch] = useState(false);
    const [messages, setMessages] = useState(() => SAMPLE_MESSAGES.map((item) => ({ ...item })));
    const [notifications, setNotifications] = useState(() => SAMPLE_NOTIFICATIONS.map((item) => ({ ...item })));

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
                <div className="relative flex w-full min-w-0 max-w-full items-center bg-white px-5 py-2.5 dark:bg-black">
                    <div className="horizontal-logo flex items-center justify-between ltr:mr-2 rtl:ml-2 lg:hidden">
                        <Link href="/" className="main-logo flex shrink-0 items-center">
                            <TevuIcon className="inline w-8 flex-none ltr:-ml-1 rtl:-mr-1" />
                            <span className="hidden align-middle transition-all duration-300 ltr:ml-1.5 rtl:mr-1.5 md:inline">
                                <TevuWordmark className="h-9" />
                            </span>
                        </Link>
                        <button
                            type="button"
                            className={`collapse-icon flex flex-none rounded-full bg-white-light/40 p-2 hover:bg-white-light/90 hover:text-primary ltr:ml-2 rtl:mr-2 dark:bg-dark/40 dark:text-[#d0d2d6] dark:hover:bg-dark/60 dark:hover:text-primary ${themeConfig.hideLeftNav ? '' : 'lg:hidden'}`}
                            onClick={() => {
                                if (window.innerWidth >= 1024) {
                                    const next = !themeConfig.hideLeftNav;
                                    dispatch(setHideLeftNav(next));
                                    void saveHideLeftNav(next);
                                    return;
                                }
                                dispatch(toggleSidebar());
                            }}
                            aria-label={themeConfig.hideLeftNav ? 'Show navigation' : 'Open menu'}
                        >
                            <IconMenu className="h-5 w-5" />
                        </button>
                    </div>

                    <div className="hidden ltr:mr-2 rtl:ml-2 sm:block">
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

                    <div className="flex min-w-0 flex-1 items-center space-x-1.5 dark:text-[#d0d2d6] ltr:ml-auto rtl:mr-auto sm:ltr:ml-0 sm:rtl:mr-0 lg:space-x-2 rtl:space-x-reverse">
                        <div className="flex min-w-0 items-center gap-4 ltr:mr-auto rtl:ml-auto">
                            <div className="min-w-0">
                                <form
                                    className={`${search ? '!block' : ''} absolute inset-x-0 top-1/2 z-10 mx-4 hidden -translate-y-1/2 sm:relative sm:top-0 sm:mx-0 sm:block sm:w-56 sm:translate-y-0`}
                                    onSubmit={onSearch}
                                >
                                    <div className="relative">
                                        <input
                                            type="text"
                                            className="peer form-input w-full bg-gray-100 placeholder:tracking-widest ltr:pl-9 ltr:pr-9 rtl:pl-9 rtl:pr-9 sm:bg-transparent ltr:sm:pr-4 rtl:sm:pl-4"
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
                            <TrialStatusBanner trial={trial} placement="pill" />
                        </div>
                        <div>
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
                        <div className="dropdown shrink-0">
                            <Dropdown
                                offset={[0, 8]}
                                placement={`${isRtl ? 'bottom-start' : 'bottom-end'}`}
                                btnClassName={iconButtonClass}
                                button={
                                    <>
                                        <IconMailDot />
                                        <span className="sr-only">{t('messages')}</span>
                                    </>
                                }
                            >
                                <ul className="w-[300px] !py-0 text-xs text-dark dark:text-white-dark sm:w-[375px]">
                                    <li className="mb-5" onClick={(event) => event.stopPropagation()}>
                                        <div className="relative !h-[68px] w-full overflow-hidden rounded-t-md bg-gradient-to-r from-primary to-secondary p-5 text-white">
                                            <div className="relative z-10 flex items-center justify-between">
                                                <h4 className="text-lg font-semibold">{t('messages')}</h4>
                                                <span className="rounded bg-white/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide">{t('sample')}</span>
                                            </div>
                                        </div>
                                        <p className="px-5 pt-3 text-xs font-normal text-white-dark">{t('sample_notice')}</p>
                                    </li>
                                    {messages.length > 0 ? (
                                        <li onClick={(event) => event.stopPropagation()}>
                                            {messages.map((message) => (
                                                <div key={message.id} className="flex items-center px-5 py-3">
                                                    <span className={`grid h-9 w-9 shrink-0 place-content-center rounded-full ${TONE_CLASS[message.tone]}`}>
                                                        <IconInfoCircle className="h-5 w-5" />
                                                    </span>
                                                    <span className="px-3 dark:text-gray-500">
                                                        <div className="text-sm font-semibold dark:text-white-light/90">{message.title}</div>
                                                        <div>{message.message}</div>
                                                    </span>
                                                    <span className="whitespace-pre rounded bg-white-dark/20 px-1 font-semibold text-dark/60 ltr:ml-auto ltr:mr-2 rtl:ml-2 rtl:mr-auto dark:text-white-dark">
                                                        {message.time}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        className="text-neutral-300 hover:text-danger"
                                                        aria-label={t('dismiss_message')}
                                                        onClick={() => setMessages((current) => current.filter((item) => item.id !== message.id))}
                                                    >
                                                        <IconXCircle />
                                                    </button>
                                                </div>
                                            ))}
                                        </li>
                                    ) : (
                                        <li className="mb-5" onClick={(event) => event.stopPropagation()}>
                                            <div className="grid min-h-[200px] place-content-center text-lg">
                                                <div className="mx-auto mb-4 rounded-full text-primary ring-4 ring-primary/30">
                                                    <IconInfoCircle fill={true} className="h-10 w-10" />
                                                </div>
                                                {t('no_notifications')}
                                            </div>
                                        </li>
                                    )}
                                    <li className="mt-5 border-t border-white-light text-center dark:border-white/10" onClick={(event) => event.stopPropagation()}>
                                        <button type="button" className="group !h-[48px] justify-center p-4 font-semibold text-primary dark:text-gray-400">
                                            <span className="uppercase group-hover:underline ltr:mr-1 rtl:ml-1">{t('view_all_activities')}</span>
                                            <IconArrowLeft className="transition duration-300 group-hover:translate-x-1 ltr:ml-1 rtl:mr-1" />
                                        </button>
                                    </li>
                                </ul>
                            </Dropdown>
                        </div>
                        <div className="dropdown shrink-0">
                            <Dropdown
                                offset={[0, 8]}
                                placement={`${isRtl ? 'bottom-start' : 'bottom-end'}`}
                                btnClassName={`relative ${iconButtonClass}`}
                                button={
                                    <span>
                                        <IconBellBing />
                                        <span className="sr-only">{t('notifications')}</span>
                                        <span className="absolute top-0 flex h-3 w-3 ltr:right-0 rtl:left-0">
                                            <span className="absolute -top-[3px] inline-flex h-full w-full animate-ping rounded-full bg-success/50 opacity-75 ltr:-left-[3px] rtl:-right-[3px]"></span>
                                            <span className="relative inline-flex h-[6px] w-[6px] rounded-full bg-success"></span>
                                        </span>
                                    </span>
                                }
                            >
                                <ul className="w-[300px] divide-y !py-0 text-dark dark:divide-white/10 dark:text-white-dark sm:w-[350px]">
                                    <li onClick={(event) => event.stopPropagation()}>
                                        <div className="flex items-center justify-between px-4 py-2 font-semibold">
                                            <h4 className="text-lg">{t('notifications')}</h4>
                                            <span className="flex items-center gap-2">
                                                <span className="rounded bg-white/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white-dark">{t('sample')}</span>
                                                {notifications.length ? <span className="badge bg-primary/80">{notifications.length}New</span> : null}
                                            </span>
                                        </div>
                                        <p className="px-4 pb-2 text-xs font-normal text-white-dark">{t('sample_notice')}</p>
                                    </li>
                                    {notifications.length > 0 ? (
                                        <>
                                            {notifications.map((notification) => (
                                                <li key={notification.id} className="dark:text-white-light/90" onClick={(event) => event.stopPropagation()}>
                                                    <div className="group flex items-center px-4 py-2">
                                                        <span className="grid h-12 w-12 shrink-0 place-content-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                                                            {initialsFromName(notification.name)}
                                                        </span>
                                                        <div className="flex flex-auto ltr:pl-3 rtl:pr-3">
                                                            <div className="ltr:pr-3 rtl:pl-3">
                                                                <h6>
                                                                    <strong className="text-sm ltr:mr-1 rtl:ml-1">{notification.name}</strong>
                                                                    {notification.message}
                                                                </h6>
                                                                <span className="block text-xs font-normal dark:text-gray-500">{notification.time}</span>
                                                            </div>
                                                            <button
                                                                type="button"
                                                                className="text-neutral-300 opacity-0 hover:text-danger group-hover:opacity-100 ltr:ml-auto rtl:mr-auto"
                                                                aria-label={t('dismiss_message')}
                                                                onClick={() => setNotifications((current) => current.filter((item) => item.id !== notification.id))}
                                                            >
                                                                <IconXCircle />
                                                            </button>
                                                        </div>
                                                    </div>
                                                </li>
                                            ))}
                                            <li onClick={(event) => event.stopPropagation()}>
                                                <div className="p-4">
                                                    <button type="button" className="btn btn-primary btn-sm block w-full" onClick={() => setNotifications([])}>
                                                        {t('read_all_notifications')}
                                                    </button>
                                                </div>
                                            </li>
                                        </>
                                    ) : (
                                        <li onClick={(event) => event.stopPropagation()}>
                                            <div className="grid min-h-[200px] place-content-center text-lg">
                                                <div className="mx-auto mb-4 rounded-full ring-4 ring-primary/30">
                                                    <IconInfoCircle fill={true} className="h-10 w-10 text-primary" />
                                                </div>
                                                {t('no_notifications')}
                                            </div>
                                        </li>
                                    )}
                                </ul>
                            </Dropdown>
                        </div>
                        <div className="dropdown flex shrink-0">
                            <Dropdown
                                offset={[0, 8]}
                                placement={`${isRtl ? 'bottom-start' : 'bottom-end'}`}
                                btnClassName="group relative block"
                                button={
                                    <>
                                        <AccountAvatar name={account?.name ?? ''} src={account?.avatarUrl} className="h-9 w-9 rounded-full text-sm saturate-50 group-hover:saturate-100" />
                                        <span className="sr-only">{account?.name ?? t('account')}</span>
                                    </>
                                }
                            >
                                <ul className="w-[230px] !py-0 font-semibold text-dark dark:text-white-dark dark:text-white-light/90">
                                    <li>
                                        <div className="flex items-center px-4 py-4">
                                            <AccountAvatar name={account?.name ?? ''} src={account?.avatarUrl} className="h-10 w-10 shrink-0 rounded-md text-sm" />
                                            <div className="min-w-0 ltr:pl-4 rtl:pr-4">
                                                <h4 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base">
                                                    <span className="truncate">{account?.name ?? t('account')}</span>
                                                    {account ? <span className="rounded bg-success-light px-1 text-xs font-semibold text-success">{account.roleLabel}</span> : null}
                                                </h4>
                                                <p className="truncate text-xs font-normal text-black/60 dark:text-dark-light/60">{account?.email ?? t('not_signed_in')}</p>
                                            </div>
                                        </div>
                                    </li>
                                    <li>
                                        <Link href="/users/profile" className="dark:hover:text-white" data-topbar-item="profile">
                                            <IconUser className="h-4.5 w-4.5 shrink-0 ltr:mr-2 rtl:ml-2" />
                                            {t('profile')}
                                        </Link>
                                    </li>
                                    <li>
                                        <button type="button" className="dark:hover:text-white" data-topbar-item="inbox">
                                            <IconMail className="h-4.5 w-4.5 shrink-0 ltr:mr-2 rtl:ml-2" />
                                            {t('inbox')}
                                        </button>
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

                <TrialStatusBanner trial={trial} placement="bar" />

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
