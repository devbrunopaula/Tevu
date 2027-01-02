'use client';
import { AppVersionLabel } from '@/components/brand/app-version-label';
import { TevuHorizontalLockup, TevuIcon } from '@/components/brand/tevu-mark';
import { useTranslation } from '@/components/i18n/use-translation';
import IconCaretsDown from '@/components/icon/icon-carets-down';
import IconCaretDown from '@/components/icon/icon-caret-down';
import IconMinus from '@/components/icon/icon-minus';
import IconTruck from '@/components/icon/icon-truck';
import IconBarChart from '@/components/icon/icon-bar-chart';
import IconCashBanknotes from '@/components/icon/icon-cash-banknotes';
import IconDroplet from '@/components/icon/icon-droplet';
import IconMapPin from '@/components/icon/icon-map-pin';
import IconNotes from '@/components/icon/icon-notes';
import IconChatDots from '@/components/icon/icon-chat-dots';
import IconOpenBook from '@/components/icon/icon-open-book';
import IconServer from '@/components/icon/icon-server';
import IconSettings from '@/components/icon/icon-settings';
import IconUser from '@/components/icon/icon-user';
import IconWheel from '@/components/icon/icon-wheel';
import IconMenuChat from '@/components/icon/menu/icon-menu-chat';
import IconMenuContacts from '@/components/icon/menu/icon-menu-contacts';
import IconMenuDashboard from '@/components/icon/menu/icon-menu-dashboard';
import IconMenuMailbox from '@/components/icon/menu/icon-menu-mailbox';
import { canAccessPath, type AccountSummary } from '@/lib/auth/access';
import { shouldCloseMobileDrawer } from '@/lib/navigation/mobile-sidebar';
import { LOADS_SECTION_PATHS, LOADS_SIDEBAR_ITEMS, canSeeLoadsBilling, initialLoadsSidebarMenu, isLoadsAreaPath } from '@/lib/loads/navigation';
import { canUseDevToolsRole } from '@/lib/dev-tools/env';
import { SETTINGS_NAV_ITEMS } from '@/lib/settings/navigation';
import { FREIGHT_INTEL_SIDEBAR_ITEMS, isFreightIntelPath } from '@/lib/freight-intel/navigation';
import { IRootState } from '@/store';
import { resetToggleSidebar, toggleSidebar } from '@/store/themeConfigSlice';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSidebarIdleCollapse } from '@/hooks/use-sidebar-idle-collapse';
import { isCollapsibleVerticalShell } from '@/lib/navigation/sidebar-shell';
import {
    settingsChevronCollapsed,
    settingsNavParentActive,
    settingsSubmenuAnimateHeight,
    toggleSidebarMenuSection,
} from '@/lib/navigation/sidebar-menu-state';
import { scrollSidebarActiveLinkIntoView } from '@/lib/navigation/sidebar-nav-scroll';
import { readSidebarViewport, sidebarSupportsSlimStrip } from '@/lib/navigation/sidebar-viewport';
import { useEffect, useRef, useState, type ComponentType, type MouseEvent } from 'react';
import AnimateHeight from 'react-animate-height';
import { useDispatch, useSelector } from 'react-redux';

export function isSidebarLinkActive(pathname: string, href: string): boolean {
    if (href === '/') {
        return pathname === '/';
    }
    return pathname === href || pathname.startsWith(`${href}/`);
}

export function initialSidebarMenu(pathname: string): string {
    if (pathname === '/settings' || pathname.startsWith('/settings/')) {
        return 'settings';
    }
    if (pathname === '/fuel' || pathname.startsWith('/fuel/') || pathname === '/ifta' || pathname.startsWith('/ifta/')) {
        return 'fuel';
    }
    if (isFreightIntelPath(pathname)) {
        return 'freight-intel';
    }
    return initialLoadsSidebarMenu(pathname);
}

type SidebarIcon = ComponentType<{ className?: string }>;

const APP_LINKS: Array<{ href: string; labelKey: string; Icon: SidebarIcon }> = [
    { href: '/equipment', labelKey: 'equipment_maintenance', Icon: IconWheel },
    { href: '/settlements', labelKey: 'settlements', Icon: IconCashBanknotes },
    { href: '/reports', labelKey: 'reports', Icon: IconBarChart },
];

function isFuelAreaPath(pathname: string): boolean {
    return pathname === '/fuel' || pathname.startsWith('/fuel/') || pathname === '/ifta' || pathname.startsWith('/ifta/');
}

function SectionHeading({ label }: { label: string }) {
    return (
        <h2 className="-mx-4 mb-1 flex items-center bg-white-light/30 px-7 py-3 font-extrabold uppercase dark:bg-dark dark:bg-opacity-[0.08]">
            <IconMinus className="hidden h-5 w-4 flex-none" />
            <span>{label}</span>
        </h2>
    );
}

function SidebarLink({ href, label, Icon, active }: { href: string; label: string; Icon: SidebarIcon; active: boolean }) {
    return (
        <li className="menu nav-item">
            <Link href={href} prefetch className={active ? 'active group' : 'group'} title={label} data-sidebar-tooltip={label}>
                <div className="flex min-w-0 w-full items-center">
                    <Icon className="shrink-0 group-hover:!text-primary" />
                    <span className="sidebar-link-text min-w-0 flex-1 text-black ltr:pl-3 rtl:pr-3 dark:text-[#a0a8c0] dark:group-hover:text-white-dark">{label}</span>
                </div>
            </Link>
        </li>
    );
}

const Sidebar = ({ account, devToolsNavVisible = false }: { account: AccountSummary | null; devToolsNavVisible?: boolean }) => {
    const dispatch = useDispatch();
    const { t } = useTranslation();
    const pathname = usePathname();
    const [currentMenu, setCurrentMenu] = useState<string>(() => initialSidebarMenu(pathname));
    const [suppressHoverExpand, setSuppressHoverExpand] = useState(false);
    const themeConfig = useSelector((state: IRootState) => state.themeConfig);
    const semidark = useSelector((state: IRootState) => state.themeConfig.semidark);
    const navRef = useRef<HTMLElement | null>(null);
    const navScrollRef = useRef<HTMLDivElement | null>(null);
    const { expandFromStrip, collapseNow, autoCloseEnabled } = useSidebarIdleCollapse(navRef);
    const viewport = readSidebarViewport();
    const collapsibleShell = isCollapsibleVerticalShell(themeConfig.menu);
    const slimStripActive = collapsibleShell && sidebarSupportsSlimStrip(viewport);
    const slimStripCollapsed = slimStripActive && !themeConfig.sidebar;
    const sidebarOpenRef = useRef(themeConfig.sidebar);
    sidebarOpenRef.current = themeConfig.sidebar;
    const closeMobileDrawer = () => {
        if (shouldCloseMobileDrawer(window.innerWidth) && sidebarOpenRef.current) {
            sidebarOpenRef.current = false;
            dispatch(resetToggleSidebar());
        }
    };
    const onSidebarNavigate = (event: { target: EventTarget | null }) => {
        const target = event.target;
        if (!(target instanceof Element)) {
            return;
        }
        const anchor = target.closest('a');
        if (!anchor || anchor.getAttribute('target') === '_blank' || !anchor.getAttribute('href')) {
            return;
        }
        // Defer drawer close so Link navigation is not raced (touch / mid-click layout shift).
        requestAnimationFrame(() => {
            closeMobileDrawer();
        });
    };
    const onSidebarShellClick = (event: MouseEvent<HTMLElement>) => {
        const target = event.target;
        if (target instanceof Element && target.closest('[data-sidebar-strip-control]')) {
            onSidebarNavigate(event);
            return;
        }
        const vp = readSidebarViewport();
        if (sidebarSupportsSlimStrip(vp) && !themeConfig.sidebar) {
            expandFromStrip();
        }
        onSidebarNavigate(event);
    };

    const onStripControlClick = (event: MouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        if (autoCloseEnabled || slimStripActive) {
            if (themeConfig.sidebar) {
                setSuppressHoverExpand(true);
                collapseNow();
            } else {
                setSuppressHoverExpand(false);
                expandFromStrip();
            }
            return;
        }
        dispatch(toggleSidebar());
    };
    const toggleMenu = (value: string) => {
        setCurrentMenu((oldValue) => toggleSidebarMenuSection(oldValue, value));
    };

    const openMenuSection = (value: string) => {
        if (slimStripCollapsed) {
            expandFromStrip();
            setCurrentMenu(value);
            return;
        }
        toggleMenu(value);
    };

    const findBestSidebarNavLink = (path: string): HTMLAnchorElement | null => {
        const anchors = document.querySelectorAll<HTMLAnchorElement>('.sidebar ul a[href]');
        let best: HTMLAnchorElement | null = null;
        let bestHrefLength = -1;
        anchors.forEach((anchor) => {
            const href = anchor.getAttribute('href');
            if (!href || href.startsWith('http') || anchor.getAttribute('target') === '_blank') {
                return;
            }
            if (!isSidebarLinkActive(path, href)) {
                return;
            }
            if (href.length > bestHrefLength) {
                best = anchor;
                bestHrefLength = href.length;
            }
        });
        return best;
    };

    const expandMenuForActiveSubLink = (activeLink: HTMLAnchorElement | null) => {
        const menuId = activeLink?.closest('ul.sub-menu')?.closest('li.menu')?.getAttribute('data-menu');
        if (!menuId) {
            return;
        }
        setCurrentMenu(menuId);
    };

    const canSee = (href: string) => Boolean(account && canAccessPath(account.role, href));
    const appLinks = APP_LINKS.filter((item) => canSee(item.href));
    const settingsLinks = SETTINGS_NAV_ITEMS.filter((item) => {
        if ('devOnly' in item && item.devOnly) {
            return devToolsNavVisible && Boolean(account && canUseDevToolsRole(account.role) && canSee(item.href));
        }
        return canSee(item.href);
    });

    useEffect(() => {
        document.querySelectorAll('.sidebar ul a.active').forEach((element) => {
            element.classList.remove('active');
        });
        const activeLink = findBestSidebarNavLink(pathname);
        activeLink?.classList.add('active');
        requestAnimationFrame(() => {
            const container = navScrollRef.current;
            if (container && activeLink) {
                scrollSidebarActiveLinkIntoView(container, activeLink);
            }
        });
        if (initialSidebarMenu(pathname) === 'settings') {
            setCurrentMenu('settings');
        } else if (isLoadsAreaPath(pathname)) {
            setCurrentMenu('loads');
        } else if (isFuelAreaPath(pathname)) {
            setCurrentMenu('fuel');
        } else if (isFreightIntelPath(pathname)) {
            setCurrentMenu('freight-intel');
        } else {
            expandMenuForActiveSubLink(activeLink);
        }
        closeMobileDrawer();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pathname]);

    return (
        <div className={semidark ? 'dark' : ''}>
            <nav
                ref={navRef}
                data-testid="app-sidebar"
                data-hover-suppressed={suppressHoverExpand ? 'true' : undefined}
                className={`sidebar fixed bottom-0 top-0 z-50 h-full shadow-[5px_0_25px_0_rgba(94,92,154,0.1)] transition-all duration-300 ${semidark ? 'text-white-dark' : ''}`}
                onClick={onSidebarShellClick}
                onPointerLeave={() => {
                    if (suppressHoverExpand) setSuppressHoverExpand(false);
                }}
            >
                <div className="flex h-full flex-col bg-white dark:bg-black">
                    {slimStripCollapsed ? (
                        <div className="sidebar-strip-header relative flex shrink-0 items-center justify-center border-b border-[#ebedf2] px-1.5 py-2.5 dark:border-[#1b2e4b]">
                            <Link href="/" prefetch className="main-logo flex items-center justify-center" title={t('dashboard')}>
                                <TevuIcon className="h-7 w-7 flex-none" />
                            </Link>
                            <button
                                type="button"
                                data-sidebar-strip-control
                                data-testid="sidebar-strip-expand"
                                className="sidebar-strip-expand-btn collapse-icon absolute top-1/2 z-10 flex -translate-y-1/2 items-center justify-center border-0 bg-transparent p-0 shadow-none outline-none ltr:right-0.5 rtl:left-0.5 text-black/50 dark:text-white/50"
                                aria-label={t('sidebar_expand')}
                                aria-expanded={false}
                                onClick={onStripControlClick}
                            >
                                <IconCaretsDown className="h-5 w-5 shrink-0 ltr:-rotate-90 rtl:rotate-90" aria-hidden />
                            </button>
                        </div>
                    ) : (
                        <div className="flex shrink-0 items-center justify-between border-b border-[#ebedf2] px-4 py-3 dark:border-[#1b2e4b]">
                            <Link href="/" prefetch className="main-logo flex shrink-0 items-center">
                                <TevuHorizontalLockup className="ml-[5px] h-9 w-auto flex-none" />
                            </Link>

                            <button
                                type="button"
                                data-sidebar-strip-control
                                data-testid="sidebar-collapse-toggle"
                                className="collapse-icon btn-touch-choice flex h-10 w-10 items-center rounded-full transition duration-300 dark:text-white-light"
                                aria-label={themeConfig.sidebar ? t('sidebar_collapse') : t('sidebar_expand')}
                                aria-expanded={themeConfig.sidebar}
                                onClick={onStripControlClick}
                            >
                                <IconCaretsDown
                                    className={`m-auto ${collapsibleShell ? 'ltr:rotate-90 rtl:-rotate-90' : 'rotate-90'}`}
                                    aria-hidden
                                />
                            </button>
                        </div>
                    )}
                    <div
                        ref={navScrollRef}
                        data-sidebar-nav-scroll=""
                        className="sidebar-nav-scroll relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain touch-pan-y"
                    >
                        <ul className="relative space-y-0.5 p-4 pb-6 pt-2 font-semibold">
                            <li className="menu nav-item">
                                <Link href="/" prefetch className={isSidebarLinkActive(pathname, '/') ? 'active group' : 'group'} title={t('dashboard')} data-sidebar-tooltip={t('dashboard')}>
                                    <div className="flex items-center">
                                        <IconMenuDashboard className="shrink-0 group-hover:!text-primary" />
                                        <span className="sidebar-link-text text-black ltr:pl-3 rtl:pr-3 dark:text-[#a0a8c0] dark:group-hover:text-white-dark">{t('dashboard')}</span>
                                    </div>
                                </Link>
                            </li>

                            <SectionHeading label={t('apps')} />

                            {canSee('/loads') ? (
                                <li className="menu nav-item" data-menu="loads">
                                    <button
                                        type="button"
                                        className={`${currentMenu === 'loads' || isLoadsAreaPath(pathname) ? 'active' : ''} nav-link group w-full`}
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            openMenuSection('loads');
                                        }}
                                    >
                                        <div className="flex items-center">
                                            <IconTruck className="shrink-0 group-hover:!text-primary" />
                                            <span className="sidebar-link-text text-black ltr:pl-3 rtl:pr-3 dark:text-[#a0a8c0] dark:group-hover:text-white-dark">{t('loads')}</span>
                                        </div>
                                        <div className={currentMenu !== 'loads' && !isLoadsAreaPath(pathname) ? '-rotate-90 rtl:rotate-90' : ''}>
                                            <IconCaretDown />
                                        </div>
                                    </button>
                                    <AnimateHeight duration={300} height={currentMenu === 'loads' || isLoadsAreaPath(pathname) ? 'auto' : 0}>
                                        <ul className="sub-menu text-gray-500">
                                            {LOADS_SIDEBAR_ITEMS.filter((item) => {
                                                if (item.tab === 'billing') {
                                                    return canSeeLoadsBilling(account?.role);
                                                }
                                                return true;
                                            }).map((item) => (
                                                <li key={item.tab}>
                                                    <Link href={LOADS_SECTION_PATHS[item.tab]} className={isSidebarLinkActive(pathname, LOADS_SECTION_PATHS[item.tab]) ? 'active' : ''}>
                                                        {item.label}
                                                    </Link>
                                                </li>
                                            ))}
                                        </ul>
                                    </AnimateHeight>
                                </li>
                            ) : null}

                            {canSee('/freight-intel/calculator') || canSee('/profit-map') ? (
                                <li className="menu nav-item" data-menu="freight-intel">
                                    <button
                                        type="button"
                                        className={`${currentMenu === 'freight-intel' || isFreightIntelPath(pathname) ? 'active' : ''} nav-link group w-full`}
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            openMenuSection('freight-intel');
                                        }}
                                    >
                                        <div className="flex items-center">
                                            <IconMapPin className="shrink-0 group-hover:!text-primary" />
                                            <span className="sidebar-link-text text-black ltr:pl-3 rtl:pr-3 dark:text-[#a0a8c0] dark:group-hover:text-white-dark">{t('freight_intel')}</span>
                                        </div>
                                        <div className={currentMenu !== 'freight-intel' && !isFreightIntelPath(pathname) ? '-rotate-90 rtl:rotate-90' : ''}>
                                            <IconCaretDown />
                                        </div>
                                    </button>
                                    <AnimateHeight duration={300} height={currentMenu === 'freight-intel' || isFreightIntelPath(pathname) ? 'auto' : 0}>
                                        <ul className="sub-menu text-gray-500">
                                            {FREIGHT_INTEL_SIDEBAR_ITEMS.map((item) => (
                                                <li key={item.href}>
                                                    <Link href={item.href} className={isSidebarLinkActive(pathname, item.href) ? 'active' : ''}>
                                                        {item.label}
                                                    </Link>
                                                </li>
                                            ))}
                                        </ul>
                                    </AnimateHeight>
                                </li>
                            ) : null}

                            {canSee('/fuel') ? (
                                <li className="menu nav-item" data-menu="fuel">
                                    <button
                                        type="button"
                                        className={`${currentMenu === 'fuel' || isFuelAreaPath(pathname) ? 'active' : ''} nav-link group w-full`}
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            openMenuSection('fuel');
                                        }}
                                    >
                                        <div className="flex items-center">
                                            <IconDroplet className="shrink-0 group-hover:!text-primary" />
                                            <span className="sidebar-link-text text-black ltr:pl-3 rtl:pr-3 dark:text-[#a0a8c0] dark:group-hover:text-white-dark">{t('fuel_ifta')}</span>
                                        </div>
                                        <div className={currentMenu !== 'fuel' && !isFuelAreaPath(pathname) ? '-rotate-90 rtl:rotate-90' : ''}>
                                            <IconCaretDown />
                                        </div>
                                    </button>
                                    <AnimateHeight duration={300} height={currentMenu === 'fuel' || isFuelAreaPath(pathname) ? 'auto' : 0}>
                                        <ul className="sub-menu text-gray-500">
                                            <li>
                                                <Link href="/fuel" className={pathname === '/fuel' ? 'active' : ''}>
                                                    {t('fuel_ifta')}
                                                </Link>
                                            </li>
                                            <li>
                                                <Link href="/ifta/map-helper" className={isSidebarLinkActive(pathname, '/ifta/map-helper') ? 'active' : ''}>
                                                    {t('smart_ifta_map')}
                                                </Link>
                                            </li>
                                        </ul>
                                    </AnimateHeight>
                                </li>
                            ) : null}

                            {appLinks.map((item) => (
                                <SidebarLink key={item.href} href={item.href} label={t(item.labelKey)} Icon={item.Icon} active={isSidebarLinkActive(pathname, item.href)} />
                            ))}

                            {canSee('/apps/mailbox') ? (
                                <li className="menu nav-item">
                                    <Link href="/apps/mailbox" prefetch className={isSidebarLinkActive(pathname, '/apps/mailbox') ? 'active group' : 'group'}>
                                        <div className="flex items-center">
                                            <IconMenuMailbox className="shrink-0 group-hover:!text-primary" />
                                            <span className="sidebar-link-text text-black ltr:pl-3 rtl:pr-3 dark:text-[#a0a8c0] dark:group-hover:text-white-dark">{t('mailbox')}</span>
                                        </div>
                                    </Link>
                                </li>
                            ) : null}

                            {canSee('/apps/chat') ? (
                                <li className="menu nav-item">
                                    <Link href="/apps/chat" prefetch className={isSidebarLinkActive(pathname, '/apps/chat') ? 'active group' : 'group'}>
                                        <div className="flex items-center">
                                            <IconMenuChat className="shrink-0 group-hover:!text-primary" />
                                            <span className="sidebar-link-text text-black ltr:pl-3 rtl:pr-3 dark:text-[#a0a8c0] dark:group-hover:text-white-dark">{t('chat')}</span>
                                        </div>
                                    </Link>
                                </li>
                            ) : null}

                            {canSee('/bco-driver-test') ? (
                                <SidebarLink href="/bco-driver-test" label={t('role_test')} Icon={IconNotes} active={isSidebarLinkActive(pathname, '/bco-driver-test')} />
                            ) : null}

                            <SectionHeading label={t('nav_user')} />

                            {canSee('/users/profile') ? <SidebarLink href="/users/profile" label={t('nav_profile')} Icon={IconUser} active={isSidebarLinkActive(pathname, '/users/profile')} /> : null}

                            {settingsLinks.length > 0 ? (
                                <li className="menu nav-item" data-menu="settings">
                                    <button
                                        type="button"
                                        className={`${settingsNavParentActive(currentMenu, pathname) ? 'active' : ''} nav-link group w-full`}
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            openMenuSection('settings');
                                        }}
                                    >
                                        <div className="flex items-center">
                                            <IconSettings className="shrink-0 group-hover:!text-primary" />
                                            <span className="sidebar-link-text text-black ltr:pl-3 rtl:pr-3 dark:text-[#a0a8c0] dark:group-hover:text-white-dark">{t('settings')}</span>
                                        </div>

                                        <div className={settingsChevronCollapsed(currentMenu) ? '-rotate-90 rtl:rotate-90' : ''}>
                                            <IconCaretDown />
                                        </div>
                                    </button>

                                    <AnimateHeight duration={300} height={settingsSubmenuAnimateHeight(currentMenu)}>
                                        <ul className="sub-menu text-gray-500">
                                            {settingsLinks.map((item) => (
                                                <li key={item.href}>
                                                    <Link href={item.href} className={isSidebarLinkActive(pathname, item.href) ? 'active' : ''}>
                                                        {t(item.labelKey)}
                                                    </Link>
                                                </li>
                                            ))}
                                        </ul>
                                    </AnimateHeight>
                                </li>
                            ) : null}

                            {canSee('/contacts') ? <SidebarLink href="/contacts" label={t('contacts')} Icon={IconMenuContacts} active={isSidebarLinkActive(pathname, '/contacts')} /> : null}

                            {canSee('/docs') ? <SidebarLink href="/docs" label={t('api_docs')} Icon={IconOpenBook} active={isSidebarLinkActive(pathname, '/docs')} /> : null}

                            {canSee('/admin/bruno-ai') ? (
                                <SidebarLink href="/admin/bruno-ai" label={t('admin_bruno')} Icon={IconChatDots} active={isSidebarLinkActive(pathname, '/admin/bruno-ai')} />
                            ) : null}
                            {canSee('/admin/api') ? <SidebarLink href="/admin/api" label={t('admin_api')} Icon={IconServer} active={isSidebarLinkActive(pathname, '/admin/api')} /> : null}
                        </ul>
                    </div>
                    <AppVersionLabel className="mt-auto shrink-0 border-t border-[#ebedf2] px-3 py-3 font-medium text-[#0e1726]/70 dark:border-[#1b2e4b] dark:text-white" />
                </div>
            </nav>
        </div>
    );
};

export default Sidebar;
