'use client';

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

const TAB_SLOT_CLASS = 'min-w-[5.25rem] flex-1 text-center sm:min-w-[6.5rem]';

/** Pixel-locked line tabs; Billing slot stays in the strip (invisible for drivers) so positions do not shift. */
export function LoadsLineTabs({ role }: { role: AppRole | null }) {
    const pathname = usePathname() ?? '/loads';
    const active = loadsSectionFromPath(pathname);
    const showBilling = canSeeLoadsBilling(role);

    return (
        <div className="mb-6 flex border-b border-white-light dark:border-[#191e3a]" role="tablist" aria-label="Loads sections">
            {LOADS_SECTION_TABS.map((tab) => {
                const hidden = tab === 'billing' && !showBilling;
                const selected = active === tab;
                return (
                    <Link
                        key={tab}
                        href={LOADS_SECTION_PATHS[tab]}
                        prefetch
                        role="tab"
                        aria-selected={selected}
                        aria-current={selected ? 'page' : undefined}
                        className={`${TAB_SLOT_CLASS} relative -mb-px border-b-2 py-2.5 text-sm font-semibold transition-colors ${
                            hidden ? 'pointer-events-none invisible' : ''
                        } ${selected ? 'border-secondary text-secondary' : 'border-transparent text-[#0e1726] hover:text-secondary dark:text-white-dark'}`}
                    >
                        {LOADS_SECTION_LABELS[tab]}
                    </Link>
                );
            })}
        </div>
    );
}

export function loadsTabFromPath(pathname: string): LoadsSectionTab {
    return loadsSectionFromPath(pathname);
}