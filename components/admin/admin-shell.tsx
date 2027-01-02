'use client';

import { TevuIcon, TevuLockupOnDark } from '@/components/brand/tevu-mark';
import { AppVersionLabel } from '@/components/brand/app-version-label';
import IconBell from '@/components/icon/icon-bell';
import IconCode from '@/components/icon/icon-code';
import IconCpuBolt from '@/components/icon/icon-cpu-bolt';
import IconCreditCard from '@/components/icon/icon-credit-card';
import IconInfoTriangle from '@/components/icon/icon-info-triangle';
import IconMenu from '@/components/icon/icon-menu';
import IconNotes from '@/components/icon/icon-notes';
import IconSearch from '@/components/icon/icon-search';
import IconServer from '@/components/icon/icon-server';
import IconSettings from '@/components/icon/icon-settings';
import IconUsers from '@/components/icon/icon-users';
import IconX from '@/components/icon/icon-x';
import IconMenuDashboard from '@/components/icon/menu/icon-menu-dashboard';
import IconMenuInvoice from '@/components/icon/menu/icon-menu-invoice';
import { searchAdminAction } from '@/lib/admin/actions';
import { platformHasPermission, staffRoleLabel, type PlatformPermission, type PlatformStaffRole } from '@/lib/admin/permissions';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { FormEvent, useMemo, useState, type ComponentType } from 'react';

type NavItem = { href: string; label: string; permission?: PlatformPermission; icon: ComponentType<{ className?: string }> };

const MAIN: NavItem[] = [
    { href: '/admin', label: 'Dashboard', icon: IconMenuDashboard },
    { href: '/admin/accounts', label: 'Accounts', icon: IconUsers },
];
const REVENUE: NavItem[] = [
    { href: '/admin/plans', label: 'Plans & Pricing', icon: IconMenuInvoice },
    { href: '/admin/billing', label: 'Billing & Revenue', icon: IconCreditCard },
];
const PLATFORM: NavItem[] = [
    { href: '/admin/health', label: 'Platform Health', icon: IconServer },
    { href: '/admin/audit', label: 'Audit Log', icon: IconNotes },
    { href: '/admin/errors', label: 'Error Log', icon: IconInfoTriangle },
    { href: '/admin/team', label: 'Admin Team', icon: IconUsers },
    { href: '/admin/bruno-ai', label: 'Bruno AI Control', icon: IconCpuBolt },
    { href: '/admin/api', label: 'API Controls', icon: IconCode },
    { href: '/admin/settings', label: 'Platform Settings', icon: IconSettings },
];

function isActive(pathname: string, href: string) {
    if (href === '/admin') {
        return pathname === '/admin';
    }
    return pathname === href || pathname.startsWith(`${href}/`);
}

export default function AdminShell({
    children,
    staff,
}: {
    children: React.ReactNode;
    staff: { name: string; email: string; role: PlatformStaffRole };
}) {
    const pathname = usePathname() ?? '/admin';
    const router = useRouter();
    const [collapsed, setCollapsed] = useState(false);
    const [drawer, setDrawer] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [results, setResults] = useState<{ accounts: Array<{ id: string; name: string }>; errors: Array<{ request_id: string; tenant_id: string | null }> } | null>(null);

    const nav = useMemo(() => ({ MAIN, REVENUE, PLATFORM }), []);

    async function onSearch(event: FormEvent) {
        event.preventDefault();
        const data = (await searchAdminAction(query)) as typeof results;
        setResults(data);
        const errorHit = data?.errors?.[0];
        if (errorHit?.request_id && query.trim().length >= 4) {
            router.push(`/admin/errors?requestId=${encodeURIComponent(errorHit.request_id)}`);
        }
    }

    function renderSidebar(forceExpanded: boolean) {
        const rail = collapsed && !forceExpanded;
        return (
            <aside className={`flex h-full flex-col bg-[#001C56] text-white ${rail ? 'w-[78px]' : 'w-[260px]'}`}>
                <div className={`flex flex-col items-start ${rail ? 'px-4 pt-8' : 'px-7 pt-8'}`}>
                    {rail ? <TevuIcon className="h-8 w-8" /> : <TevuLockupOnDark className="h-8 w-auto" />}
                    {!rail ? <span className="mt-[10px] rounded bg-white/10 px-2 py-0.5 text-[10px] font-bold tracking-wide">ADMIN CONSOLE</span> : null}
                </div>
                <nav className="mt-6 flex-1 overflow-y-auto px-3">
                    {(
                        [
                            ['MAIN', nav.MAIN],
                            ['REVENUE', nav.REVENUE],
                            ['PLATFORM', nav.PLATFORM],
                        ] as const
                    ).map(([group, items]) => (
                        <div key={group} className="mb-4">
                            {!rail ? <p className="mb-2 px-3 text-[10px] font-bold tracking-wider text-white/50">{group}</p> : null}
                            <ul className="space-y-1">
                                {items.map((item) => {
                                    const allowed = !item.permission || platformHasPermission(staff.role, item.permission);
                                    if (!allowed) {
                                        return null;
                                    }
                                    const active = isActive(pathname, item.href);
                                    const Icon = item.icon;
                                    return (
                                        <li key={item.href}>
                                            <Link
                                                href={item.href}
                                                onClick={() => setDrawer(false)}
                                                className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm ${active ? 'bg-[#4361ee] font-semibold' : 'hover:bg-white/10'}`}
                                                title={item.label}
                                            >
                                                <Icon className="h-4 w-4 shrink-0" />
                                                {rail ? <span className="sr-only">{item.label}</span> : item.label}
                                            </Link>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    ))}
                </nav>
                <div className="px-4 pb-4">
                    <AppVersionLabel className="text-xs text-white/70" />
                </div>
            </aside>
        );
    }

    return (
        <div className="flex min-h-screen bg-[#f4f6fb] text-[#0e1726] dark:bg-[#060818] dark:text-white-light">
            <div className="hidden lg:block">{renderSidebar(false)}</div>
            {drawer ? (
                <div className="fixed inset-0 z-40 lg:hidden">
                    <button type="button" className="absolute inset-0 bg-black/40" aria-label="Close menu" onClick={() => setDrawer(false)} />
                    <div className="relative z-50 h-full w-[260px]">
                        <button type="button" className="absolute right-3 top-3 z-10 text-white" aria-label="Close admin menu" onClick={() => setDrawer(false)}>
                            <IconX />
                        </button>
                        {renderSidebar(true)}
                    </div>
                </div>
            ) : null}
            <div className="flex min-w-0 flex-1 flex-col">
                <header className="flex h-14 items-center gap-3 border-b border-[#e0e6ed] bg-white px-3 md:px-4 lg:px-6 dark:border-[#191e3a] dark:bg-[#0e1726]">
                    <button type="button" className="lg:hidden" aria-label="Open admin menu" onClick={() => setDrawer(true)}>
                        <IconMenu />
                    </button>
                    <div className="lg:hidden">
                        <TevuIcon className="h-7 w-7" />
                    </div>
                    <form onSubmit={onSearch} className="relative hidden min-w-0 flex-1 md:block">
                        <IconSearch className="absolute left-3 top-2.5 h-4 w-4 text-white-dark" />
                        <input
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder="Search accounts, owners, invoices, Error ID"
                            className="form-input w-full max-w-xl pl-9"
                        />
                        {results ? (
                            <div className="absolute z-20 mt-1 w-full max-w-xl rounded-md border border-[#e0e6ed] bg-white p-2 shadow">
                                {results.accounts.map((account) => (
                                    <Link key={account.id} href={`/admin/accounts/${account.id}`} className="block rounded px-2 py-1 text-sm hover:bg-[#f4f6fb]" onClick={() => setResults(null)}>
                                        {account.name}
                                    </Link>
                                ))}
                                {results.errors.map((error) => (
                                    <Link key={error.request_id} href={`/admin/errors?requestId=${encodeURIComponent(error.request_id)}`} className="block rounded px-2 py-1 text-sm hover:bg-[#f4f6fb]" onClick={() => setResults(null)}>
                                        Error ID {error.request_id}
                                    </Link>
                                ))}
                                {results.accounts.length === 0 && results.errors.length === 0 ? <p className="px-2 py-1 text-sm text-white-dark">No matches</p> : null}
                            </div>
                        ) : null}
                    </form>
                    <button type="button" className="hidden rounded-full p-2 hover:bg-[#f4f6fb] lg:inline-flex" aria-label="Collapse sidebar" onClick={() => setCollapsed((value) => !value)}>
                        {collapsed ? <IconMenu /> : <IconX />}
                    </button>
                    <Link href="/admin/notifications" className="rounded-full p-2 hover:bg-[#f4f6fb]" aria-label="Notifications">
                        <IconBell />
                    </Link>
                    <div className="relative">
                        <button type="button" className="flex items-center gap-2" onClick={() => setMenuOpen((value) => !value)}>
                            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#001C56] text-xs font-bold text-white">{staff.name.slice(0, 2).toUpperCase()}</span>
                            <span className="hidden text-left text-sm md:block">
                                <span className="block font-semibold">{staff.name}</span>
                                <span className="block text-xs text-white-dark">{staffRoleLabel(staff.role)}</span>
                            </span>
                        </button>
                        {menuOpen ? (
                            <div className="absolute right-0 z-20 mt-2 w-48 rounded-md border border-[#e0e6ed] bg-white p-2 shadow">
                                <Link href="/" className="block rounded px-2 py-1 text-sm hover:bg-[#f4f6fb]">
                                    Open Tevu app
                                </Link>
                            </div>
                        ) : null}
                    </div>
                </header>
                <main className="flex-1 px-3 py-[10px] md:px-4 lg:px-6">{children}</main>
            </div>
        </div>
    );
}
