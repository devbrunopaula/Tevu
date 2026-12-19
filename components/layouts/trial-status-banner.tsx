'use client';

import type { TrialBannerModel } from '@/lib/billing/trial-banner';
import Link from 'next/link';
import React from 'react';

const TONE = {
    default: {
        shell: 'border-[#E7515A] bg-[#FFF5F5] text-[#B91C1C] dark:border-[#E7515A] dark:bg-[#3A171B] dark:text-[#FECACA]',
        button: 'bg-[#E7515A] hover:bg-[#d6454e] focus-visible:outline-[#E7515A]',
        clock: '/assets/images/trial-status-clock.svg',
    },
    endingSoon: {
        shell: 'border-[#DC2626] bg-[#FEE2E2] text-[#991B1B] dark:border-[#DC2626] dark:bg-[#451414] dark:text-[#FECACA]',
        button: 'bg-[#DC2626] hover:bg-[#b91c1c] focus-visible:outline-[#DC2626]',
        clock: '/assets/images/trial-status-clock-urgent.svg',
    },
} as const;

function ClockIcon({ src }: { src: string }) {
    return <img src={src} alt="" width={16} height={16} className="shrink-0" aria-hidden="true" />;
}

function UpgradeArrow() {
    return <img src="/assets/images/trial-status-arrow.svg" alt="" width={14} height={14} className="shrink-0" aria-hidden="true" />;
}

function UpgradeLink({ trial, className }: { trial: TrialBannerModel; className: string }) {
    return (
        <Link
            href={trial.upgradeHref}
            className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${className}`}
        >
            Upgrade
            <UpgradeArrow />
        </Link>
    );
}

/**
 * Desktop pill sits in the top bar. The compact bar sits under the top bar
 * below the xl breakpoint, where the pill would overflow the Vristo controls.
 */
export function TrialStatusBanner({ trial, placement }: { trial: TrialBannerModel | null; placement: 'pill' | 'bar' }) {
    if (!trial) {
        return null;
    }
    const tone = trial.urgent ? TONE.endingSoon : TONE.default;
    const state = trial.urgent ? 'ending-soon' : 'default';

    if (placement === 'pill') {
        return (
            <div
                className={`hidden min-w-0 items-center gap-2.5 overflow-hidden rounded-lg border py-1 pl-3 pr-1 xl:flex ${tone.shell}`}
                data-trial-banner="pill"
                data-trial-state={state}
                data-days-left={trial.daysLeft ?? ''}
            >
                <ClockIcon src={tone.clock} />
                <span className="min-w-0 truncate text-sm font-bold">{trial.desktopLabel}</span>
                <UpgradeLink trial={trial} className={`h-[28px] pl-3.5 pr-3 text-[13px] ${tone.button}`} />
            </div>
        );
    }

    return (
        <div
            className={`flex h-[60px] min-w-0 items-center justify-between gap-3 overflow-hidden border-b pl-4 pr-3 xl:hidden ${tone.shell}`}
            data-trial-banner="bar"
            data-trial-state={state}
            data-days-left={trial.daysLeft ?? ''}
        >
            <div className="flex min-w-0 items-center gap-2">
                <ClockIcon src={tone.clock} />
                <span className="min-w-0 truncate text-[13px] font-bold">{trial.mobileLabel}</span>
            </div>
            <UpgradeLink trial={trial} className={`h-[44px] pl-4 pr-3.5 text-sm ${tone.button}`} />
        </div>
    );
}
