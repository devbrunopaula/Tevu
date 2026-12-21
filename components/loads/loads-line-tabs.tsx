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

/** Left-aligned compact line tabs; Billing placeholder keeps positions when hidden for drivers. */
export function LoadsLineTabs({ role }: { role: AppRole | null }) {
    const pathname = usePathname() ?? '/loads';
    const active = loadsSectionFromPath(pathname);
    const showBilling = canSeeLoadsBilling(role);

    return (
        <div
            className="flex min-w-0 flex-nowrap items-center gap-1 overflow-x-auto border-b border-white-light [scrollbar-width:none] dark:border-[#191e3a] [&::-webkit-scrollbar]:hidden"
            role="tablist"
            aria-label="Loads sections"
        >
            {LOADS_SECTION_TABS.map((tab) => {
                const hidden = tab === 'billing' && !showBilling;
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
                        className={`relative -mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors ${
                            hidden ? 'pointer-events-none invisible' : ''
                        } ${selected ? 'border-primary text-primary' : 'border-transparent text-[#0e1726] hover:text-primary dark:text-white-dark'}`}
                    >
                        <Icon className="h-4 w-4 shrink-0 opacity-80" aria-hidden />
                        {LOADS_SECTION_LABELS[tab]}
                    </Link>
                );
            })}
        </div>
    );
}