'use client';

import IconClock from '@/components/icon/icon-clock';
import { useTranslation } from '@/components/i18n/use-translation';
import { getTranslation } from '@/i18n';
import type { TrialBannerModel } from '@/lib/billing/trial-banner';
import type { IRootState } from '@/store';
import { useSelector } from 'react-redux';
import Link from 'next/link';
import React from 'react';

/** Visible banner copy uses Free Trial · {status} on the slim under-header bar. */
export function trialBannerCopy(trial: TrialBannerModel, _placement?: 'pill' | 'bar'): string {
    const { t } = getTranslation();
    const days = trial.daysLeft;

    if (days === null) {
        return t('trial_banner_free');
    }
    if (days === 0) {
        return t('trial_banner_free_status', { status: t('trial_ends_today') });
    }
    const status = days === 1 ? t('trial_day_left') : t('trial_days_left', { count: days });
    return t('trial_banner_free_status', { status });
}

const TONE = {
    default: {
        shellLight: 'border-b border-danger/30 bg-[#f18e94] text-white dark:bg-rose-950 dark:text-white-light',
        shellDark: 'border-b border-danger/30 bg-rose-950 text-white-light',
        button: 'bg-danger hover:bg-[#d63e47] focus-visible:outline-danger',
    },
    endingSoon: {
        shellLight: 'bg-danger text-white dark:border-b dark:border-danger/50 dark:bg-red-950 dark:text-white-light',
        shellDark: 'border-b border-danger/50 bg-red-950 text-white-light',
        button: 'bg-[#b91c1c] hover:bg-[#991b1b] focus-visible:outline-[#b91c1c] dark:bg-danger dark:hover:bg-[#d63e47]',
    },
} as const;

function UpgradeLink({ trial, className }: { trial: TrialBannerModel; className: string }) {
    const { t } = getTranslation();
    return (
        <Link
            href={trial.upgradeHref}
            className={`inline-flex shrink-0 items-center justify-center gap-1 rounded-md px-3 py-1 text-xs font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 sm:text-sm ${className}`}
        >
            {t('upgrade')}
            <span aria-hidden="true">→</span>
        </Link>
    );
}

/** Full-width slim banner directly under the top navigation bar. */
export function TrialStatusBanner({ trial, placement: _placement }: { trial: TrialBannerModel | null; placement?: 'pill' | 'bar' }) {
    useTranslation();
    const isDark = useSelector((state: IRootState) => state.themeConfig.isDarkMode);
    if (!trial) {
        return null;
    }
    const tone = trial.urgent ? TONE.endingSoon : TONE.default;
    const shellClass = isDark ? tone.shellDark : tone.shellLight;
    const state = trial.urgent ? 'ending-soon' : 'default';
    const label = trialBannerCopy(trial);

    return (
        <div
            className={`flex h-9 min-w-0 max-w-full items-center justify-between gap-3 overflow-hidden px-3 sm:h-10 sm:justify-center sm:gap-4 sm:px-4 ${shellClass}`}
            data-trial-banner="bar"
            data-trial-state={state}
            data-days-left={trial.daysLeft ?? ''}
        >
            <div className="flex min-w-0 items-center gap-2 sm:contents">
                <IconClock className="h-4 w-4 shrink-0 text-white" aria-hidden="true" />
                <span className="min-w-0 truncate text-xs font-bold sm:text-sm">{label}</span>
            </div>
            <UpgradeLink trial={trial} className={tone.button} />
        </div>
    );
}