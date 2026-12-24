'use client';

import { SETTLEMENTS_TABS, isSettlementsSubpage } from '@/lib/settlements/navigation';
import type { AppRole } from '@/lib/auth/access';
import { canManageSettlements } from '@/lib/settlements/access';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

export function SettlementsShell({ role, children }: { role: AppRole | null; children: ReactNode }) {
    const pathname = usePathname() ?? '/settlements';
    const office = canManageSettlements(role);
    const subpage = isSettlementsSubpage(pathname);

    if (!office) {
        return (
            <div className="settlements-page min-w-0 max-w-full overflow-x-hidden">
                {subpage ? (
                    <Link href="/settlements" className="tevu-page-back">
                        ← Back to Settlements
                    </Link>
                ) : null}
                {children}
            </div>
        );
    }

    return (
        <div className="settlements-page min-w-0 max-w-full overflow-x-hidden">
            <div className="tevu-page-header tevu-page-header-tabs">
                <div className="min-w-0">
                    {subpage ? (
                        <Link href="/settlements" className="tevu-page-back">
                            ← Back to Settlements
                        </Link>
                    ) : (
                        <ul className="tevu-page-breadcrumb">
                            <li>
                                <Link href="/" className="text-primary hover:underline">
                                    Dashboard
                                </Link>
                            </li>
                            <li className="before:content-['/'] ltr:before:mr-2 rtl:before:ml-2">
                                <span className="text-white-dark">Settlements</span>
                            </li>
                        </ul>
                    )}
                </div>
                <div className="settlements-tabs flex w-full min-w-0 flex-nowrap items-stretch justify-between gap-1 overflow-x-auto border-b border-white-light sm:justify-start sm:gap-2 dark:border-[#191e3a]" role="tablist" aria-label="Settlements sections">
                    {SETTLEMENTS_TABS.map((tab) => {
                        const selected = tab.match(pathname);
                        return (
                            <Link
                                key={tab.href}
                                href={tab.href}
                                prefetch
                                role="tab"
                                aria-selected={selected}
                                aria-current={selected ? 'page' : undefined}
                                className={`relative -mb-px inline-flex min-w-0 flex-none items-center justify-center whitespace-nowrap border-b-2 px-2 py-2 text-xs font-semibold transition-colors sm:px-3.5 sm:py-2.5 sm:text-sm ${
                                    selected ? 'border-primary text-primary' : 'border-transparent text-[#0e1726] hover:text-primary dark:text-white-dark'
                                }`}
                            >
                                {tab.label}
                            </Link>
                        );
                    })}
                </div>
            </div>
            {children}
        </div>
    );
}
