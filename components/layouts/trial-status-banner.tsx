'use client';

import { useTranslation } from '@/components/i18n/use-translation';
import { getTranslation, type TranslateVars } from '@/i18n';
import type { TrialBannerModel } from '@/lib/billing/trial-banner';
import Link from 'next/link';
import React from 'react';

type Translate = (key: string, vars?: TranslateVars) => string;

function translatedPlan(t: Translate, planName: string | null): string | null {
    if (planName === 'Solo') {
        return t('plan_name_solo');
    }
    if (planName === 'Fleet') {
        return t('plan_name_fleet');
    }
    if (planName === 'Enterprise') {
        return t('plan_name_enterprise');
    }
    return planName;
}

/** Visible banner copy. English stays identical to the billing labels, except the last day reads "Ends today". */
export function trialBannerCopy(trial: TrialBannerModel, placement: 'pill' | 'bar'): string {
    const { t } = getTranslation();
    const plan = translatedPlan(t, trial.planName);
    const days = trial.daysLeft;
    const mobileUrgent = placement === 'bar' && trial.urgent && days !== null;

    if (days === null) {
        return plan ? t('trial_banner_plan', { plan }) : t('trial_banner_plain');
    }
    if (days === 0) {
        if (mobileUrgent) {
            return plan ? t('trial_banner_ends_today', { plan }) : t('trial_ends_today');
        }
        const status = t('trial_ends_today');
        return plan ? t('trial_banner_plan_status', { plan, status }) : t('trial_banner_status', { status });
    }
    if (mobileUrgent) {
        const time = days === 1 ? t('trial_day') : t('trial_days', { count: days });
        return plan ? t('trial_banner_ends_in', { plan, time }) : t('trial_banner_plain_ends_in', { time });
    }
    const status = days === 1 ? t('trial_day_left') : t('trial_days_left', { count: days });
    return plan ? t('trial_banner_plan_status', { plan, status }) : t('trial_banner_status', { status });
}

const TONE = {
    default: {
        shell: 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#3A171B] dark:text-[#FECACA]',
        button: 'bg-[#E7515A] hover:bg-[#d6454e] focus-visible:outline-[#E7515A]',
        clock: '/assets/images/trial-status-clock.svg',
    },
    endingSoon: {
        shell: 'border-[#DC2626] bg-[#FEE2E2] text-[#991B1B] dark:border-[#DC2626] dark:bg-[#451414] dark:text-[#FECACA]',
        button: 'bg-[#DC2626] hover:bg-[#b91c1c] focus-visible:outline-[#DC2626]',
        clock: '/assets/images/trial-status-clock-urgent.svg',
    },
} as const;

function ClockIcon({ src, compact }: { src: string; compact?: boolean }) {
    return <img src={src} alt="" width={16} height={16} className={`shrink-0 ${compact ? 'h-3.5 w-3.5 lg:h-4 lg:w-4' : ''}`} aria-hidden="true" />;
}

function UpgradeArrow() {
    return <img src="/assets/images/trial-status-arrow.svg" alt="" width={14} height={14} className="shrink-0" aria-hidden="true" />;
}

function UpgradeLink({ trial, className }: { trial: TrialBannerModel; className: string }) {
    const { t } = getTranslation();
    return (
        <Link
            href={trial.upgradeHref}
            className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${className}`}
        >
            {t('upgrade')}
            <UpgradeArrow />
        </Link>
    );
}

/**
 * From the md breakpoint up, the banner is a content-sized pill. The header centers it
 * in the top bar. Below md it is a compact bar under the top bar. The pill never grows
 * to the row width.
 */
export function TrialStatusBanner({ trial, placement }: { trial: TrialBannerModel | null; placement: 'pill' | 'bar' }) {
    useTranslation();
    if (!trial) {
        return null;
    }
    const tone = trial.urgent ? TONE.endingSoon : TONE.default;
    const state = trial.urgent ? 'ending-soon' : 'default';
    const label = trialBannerCopy(trial, placement);

    if (placement === 'pill') {
        return (
            <div
                className={`hidden w-auto max-w-full shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2 py-0.5 lg:gap-2.5 lg:px-3 lg:py-1 md:inline-flex ${tone.shell}`}
                data-trial-banner="pill"
                data-trial-state={state}
                data-days-left={trial.daysLeft ?? ''}
            >
                <ClockIcon src={tone.clock} compact />
                <span className="shrink-0 whitespace-nowrap text-[11px] font-bold lg:text-xs">{label}</span>
                <UpgradeLink trial={trial} className={`h-6 gap-1 px-2 text-[11px] lg:h-[28px] lg:gap-1.5 lg:pl-3.5 lg:pr-3 lg:text-[13px] ${tone.button}`} />
            </div>
        );
    }

    return (
        <div
            className={`flex h-[60px] min-w-0 max-w-full items-center justify-between gap-3 overflow-hidden border-b pl-4 pr-3 md:hidden ${tone.shell}`}
            data-trial-banner="bar"
            data-trial-state={state}
            data-days-left={trial.daysLeft ?? ''}
        >
            <div className="flex min-w-0 items-center gap-2">
                <ClockIcon src={tone.clock} />
                <span className="min-w-0 truncate text-[13px] font-bold">{label}</span>
            </div>
            <UpgradeLink trial={trial} className={`h-[44px] pl-4 pr-3.5 text-sm ${tone.button}`} />
        </div>
    );
}
