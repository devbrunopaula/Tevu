'use client';
import RoleBadge from '@/components/auth/role-badge';
import SignOutButton from '@/components/auth/sign-out-button';
import { TevuIcon, TevuWordmark } from '@/components/brand/tevu-mark';
import IconCaretsDown from '@/components/icon/icon-carets-down';
import { navItems } from '@/components/layouts/nav-items';
import { activeNavHref, canAccessPath, type AccountSummary } from '@/lib/auth/access';
import { useTranslation } from '@/components/i18n/use-translation';
import { IRootState } from '@/store';
import { toggleSidebar } from '@/store/themeConfigSlice';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import PerfectScrollbar from 'react-perfect-scrollbar';
import { useDispatch, useSelector } from 'react-redux';

const Sidebar = ({ account }: { account: AccountSummary | null }) => {
    const dispatch = useDispatch();
    const { t } = useTranslation();
    const pathname = usePathname();
    const themeConfig = useSelector((state: IRootState) => state.themeConfig);
    const semidark = useSelector((state: IRootState) => state.themeConfig.semidark);

    useEffect(() => {
        const allLinks = document.querySelectorAll('.sidebar ul a.active');
        allLinks.forEach((element) => element.classList.remove('active'));
        const selector = document.querySelector('.sidebar ul a[href="' + activeNavHref(window.location.pathname) + '"]');
        selector?.classList.add('active');
    }, [pathname]);

    useEffect(() => {
        if (window.innerWidth < 1024 && themeConfig.sidebar) {
            dispatch(toggleSidebar());
        }
        // Close the mobile drawer after a navigation. sidebar is read so the
        // effect re-checks, and the guard above stops it from toggling again.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pathname]);

    return (
        <div className={semidark ? 'dark' : ''}>
            <nav
                className={`sidebar fixed bottom-0 top-0 z-50 h-full min-h-screen w-[260px] shadow-[5px_0_25px_0_rgba(94,92,154,0.1)] transition-all duration-300 ${semidark ? 'text-white-dark' : ''}`}
            >
                <div className="flex h-full flex-col bg-white dark:bg-black">
                    <div className="flex items-center justify-between px-4 py-3">
                        <Link href="/" className="main-logo flex shrink-0 items-center">
                            <TevuIcon className="ml-[5px] w-8 flex-none" />
                            <span className="align-middle ltr:ml-1.5 rtl:mr-1.5 lg:inline">
                                <TevuWordmark className="h-9" />
                            </span>
                        </Link>

                        <button
                            type="button"
                            className="collapse-icon flex h-8 w-8 items-center rounded-full transition duration-300 hover:bg-gray-500/10 rtl:rotate-180 dark:text-white-light dark:hover:bg-dark-light/10"
                            onClick={() => dispatch(toggleSidebar())}
                        >
                            <IconCaretsDown className="m-auto rotate-90" />
                        </button>
                    </div>
                    <PerfectScrollbar className="relative min-h-0 flex-1">
                        <ul className="relative space-y-0.5 p-4 py-0 font-semibold">
                            {navItems
                                .filter((item) => account && canAccessPath(account.role, item.href))
                                .map((item) => (
                                    <li key={item.href} className="nav-item">
                                        <Link href={item.href} className="group">
                                            <div className="flex items-center">
                                                <item.Icon className="h-5 w-5 shrink-0 group-hover:!text-primary" />
                                                <span className="text-black ltr:pl-3 rtl:pr-3 dark:text-[#506690] dark:group-hover:text-white-dark">{t(item.key)}</span>
                                            </div>
                                        </Link>
                                    </li>
                                ))}
                        </ul>
                    </PerfectScrollbar>
                    {account ? (
                        <div className="border-t border-white-light p-4 dark:border-white-light/10">
                            <p className="truncate text-sm font-semibold text-black dark:text-white-light">{account.name}</p>
                            <p className="truncate text-xs text-white-dark">{account.email}</p>
                            <div className="mt-2">
                                <RoleBadge label={account.roleLabel} />
                            </div>
                            <SignOutButton className="btn btn-outline-primary mt-3 w-full" />
                        </div>
                    ) : null}
                </div>
            </nav>
        </div>
    );
};

export default Sidebar;
