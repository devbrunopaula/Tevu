'use client';

import IconBarChart from '@/components/icon/icon-bar-chart';
import IconCashBanknotes from '@/components/icon/icon-cash-banknotes';
import IconRestore from '@/components/icon/icon-restore';
import IconTruck from '@/components/icon/icon-truck';
import {
    LOADS_SECTION_LABELS,
    LOADS_SECTION_PATHS,
    LOADS_SECTION_TABS,
    canSeeLoadsBilling,
    canSeeLoadsReports,
    loadsSectionFromPath,
    type LoadsSectionTab,
} from '@/lib/loads/navigation';
import type { AppRole } from '@/lib/auth/access';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ComponentType } from 'react';

const TAB_ICONS: Record<LoadsSectionTab, ComponentType<{ className?: string }>> = {
    loads: IconTruck,
    billing: IconCashBanknotes,
    reports: IconBarChart,
    history: IconRestore,
};

/** Left-aligned compact line tabs; Billing and Reports placeholders keep positions when hidden for drivers. */
export function LoadsLineTabs({ role }: { role: AppRole | null }) {
    const pathname = usePathname() ?? '/loads';
    const active = loadsSectionFromPath(pathname);
    const showBilling = canSeeLoadsBilling(role);
    const showReports = canSeeLoadsReports(role);

    return (
        <div className="flex w-full min-w-0 flex-nowrap items-stretch justify-between gap-1 border-b border-white-light sm:justify-start sm:gap-2 dark:border-[#191e3a]" role="tablist" aria-label="Loads sections">
            {LOADS_SECTION_TABS.map((tab) => {
                const hidden = (tab === 'billing' && !showBilling) || (tab === 'reports' && !showReports);
                const selected = active === tab;
                const Icon = TAB_ICONS[tab];
                return (
                    <Link
                        key={tab}
                        href={LOADS_SECTION_PATHS[tab]}
                        prefetch
                        role="tab"
                        aria-selected={selected}
                        aria-current={selected ? 'page' : undefined}
                        className={`relative -mb-px inline-flex min-w-0 flex-1 items-center justify-center gap-1 border-b-2 px-2 py-2 text-xs font-semibold transition-colors sm:flex-none sm:justify-start sm:gap-1.5 sm:px-3.5 sm:py-2.5 sm:text-sm ${
                            hidden ? 'pointer-events-none invisible' : ''
                        } ${selected ? 'border-primary text-primary' : 'border-transparent text-[#0e1726] hover:text-primary dark:text-white-dark'}`}
                    >
                        <Icon className="h-3.5 w-3.5 shrink-0 opacity-80 sm:h-4 sm:w-4" aria-hidden />
                        {LOADS_SECTION_LABELS[tab]}
                    </Link>
                );
            })}
        </div>
    );
}